// Relay for F1's own live-timing feed (livetiming.formula1.com, SignalR Core), unofficial.
//
// Holds the feed's connection for a session, keeps the full timing state up to date from its
// incremental updates, and every 2 s writes a compact snapshot (same shape as /api/live/state)
// to Upstash Redis, where the website reads it. Without Redis settings it writes a local file.
//
//   node webui/f1relay.mjs                 run until the session ends (max --hours, default 3.5)
//   node webui/f1relay.mjs --once          connect, write one snapshot of the current state, exit
//   node webui/f1relay.mjs --check         say whether a race/qualifying/sprint starts soon (GitHub job)
//
// Optional: the website pulls F1's live timing on demand without this relay (webui/f1pull.py).
// Run it on a machine F1 accepts (not GitHub's cloud runners, which F1 refuses) for 2 s updates
// pushed to Redis instead of pulled.
//
// Env: UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (else writes webui/cache/live.json).
// Free, no login: timing, tyres, race control, track status, weather, lap count. Car positions
// and telemetry are not served without an F1 TV login, so the map's cars come from OpenF1.

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://livetiming.formula1.com/signalrcore";
const UA = { "User-Agent": "BestHTTP" };
const RS = "\u001e";
const TOPICS = ["SessionInfo", "DriverList", "TimingData", "TimingAppData", "LapCount", "TrackStatus", "SessionStatus",
  "RaceControlMessages", "WeatherData", "ExtrapolatedClock", "Heartbeat"];
const KEY = "f1w:live";
const args = process.argv.slice(2);
const ONCE = args.includes("--once");
const HOURS = +(args[args.indexOf("--hours") + 1] || 3.5) || 3.5;
const REDIS = process.env.UPSTASH_REDIS_REST_URL, TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const FILE = join(dirname(fileURLToPath(import.meta.url)), "cache", "live.json");
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------------------------------------------------------------- state
const state = {};
// Updates arrive as partial objects; lists are updated as {"<index>": {...}}.
function merge(dst, src) {
  for (const [k, v] of Object.entries(src || {})) {
    if (k === "_kf") continue;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if (Array.isArray(dst[k])) for (const [i, item] of Object.entries(v)) dst[k][+i] = item && typeof item === "object" ? merge(dst[k][+i] || {}, item) : item;
      else dst[k] = merge(dst[k] && typeof dst[k] === "object" ? dst[k] : {}, v);
    } else dst[k] = v;
  }
  return dst;
}

const STATUS = { "1": "GREEN", "2": "YELLOW", "4": "SC", "5": "RED", "6": "VSC", "7": "VSC" };

function snapshot() {
  const si = state.SessionInfo || {}, td = (state.TimingData || {}).Lines || {}, ta = (state.TimingAppData || {}).Lines || {};
  const dl = state.DriverList || {}, lc = state.LapCount || {}, ss = (state.SessionStatus || {}).Status || "";
  const cars = [];
  for (const [n, L] of Object.entries(td)) {
    if (!L || !L.Position) continue;
    const stints = ((ta[n] || {}).Stints || []).filter(Boolean);
    const st = stints[stints.length - 1] || {};
    const gap = L.GapToLeader;
    cars.push({ n: +n, pos: +L.Position, lap: L.NumberOfLaps || 0,
      gap: typeof gap === "string" && gap.startsWith("+") ? parseFloat(gap.slice(1)) : (gap || null),
      int: L.IntervalToPositionAhead ? L.IntervalToPositionAhead.Value : null,
      tyre: st.Compound || null, age: st.TotalLaps ?? null, pits: L.NumberOfPitStops || 0,
      pit: !!L.InPit, out: !!(L.Retired || L.Stopped), best: (L.BestLapTime || {}).Value || null });
  }
  cars.sort((a, b) => a.pos - b.pos);
  const drivers = {};
  for (const [n, d] of Object.entries(dl)) {
    if (!d || !d.Tla) continue;
    drivers[n] = { code: d.Tla, name: (d.FullName || "").replace(/\b(\w)(\w*)/g, (m, a, b) => a + b.toLowerCase()), team: d.TeamName || "",
                   colour: "#" + (d.TeamColour || "888888") };
  }
  const msgs = ((state.RaceControlMessages || {}).Messages || []).filter(Boolean);
  let status = STATUS[(state.TrackStatus || {}).Status] || "GREEN";
  if (/Finished|Finalised|Ends/.test(ss) && si.Type === "Race") status = "CHEQUERED";
  return {
    source: "f1", session_key: "f1", t: new Date().toISOString().slice(0, 23), live: true, updated: Date.now(),
    session: { name: si.Name || "", type: si.Type || "", meeting: (si.Meeting || {}).Name || "", location: (si.Meeting || {}).Location || "",
               circuit: ((si.Meeting || {}).Circuit || {}).ShortName || "", start: si.StartDate || "", gmt: si.GmtOffset || "",
               status: ss, year: (si.StartDate || "").slice(0, 4) },
    lap: lc.CurrentLap || 0, laps: lc.TotalLaps || 0, status, window: 0, cars, loc: {}, drivers,
    weather: state.WeatherData ? { air: +state.WeatherData.AirTemp, track: +state.WeatherData.TrackTemp, rain: state.WeatherData.Rainfall === "1" } : null,
    clock: state.ExtrapolatedClock ? state.ExtrapolatedClock.Remaining : null,
    messages: msgs.slice(-8).reverse().map(m => ({ t: m.Utc, lap: m.Lap || null, msg: m.Message, flag: m.Flag || null, cat: m.Category })),
  };
}

async function publish() {
  const snap = JSON.stringify(snapshot());
  if (REDIS && TOKEN) {
    const r = await fetch(REDIS, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
                                   body: JSON.stringify(["SET", KEY, snap, "EX", "1800"]) });
    if (!r.ok) log("redis write failed", r.status);
  } else {
    mkdirSync(dirname(FILE), { recursive: true });
    writeFileSync(FILE, snap);
  }
  return snap.length;
}

// ---------------------------------------------------------------- connection
function connect() {
  return new Promise(async (resolve) => {
    let nr;
    try { nr = await fetch(`${BASE}/negotiate?negotiateVersion=1`, { method: "POST", headers: UA }); }
    catch (e) { log("negotiate failed", e.message); return resolve("error"); }
    const cookies = (nr.headers.getSetCookie ? nr.headers.getSetCookie() : []).map(c => c.split(";")[0]).join("; ");
    const body = await nr.text();
    let neg;
    try { neg = JSON.parse(body); }
    catch (e) {                                   // e.g. an HTML error page when this network is refused
      const title = (body.match(/<title>([^<]*)/i) || [])[1] || body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
      log(`negotiate refused: HTTP ${nr.status} ${nr.headers.get("server") || ""} - ${title}`);
      return resolve("refused");
    }
    const ws = new WebSocket(`wss://livetiming.formula1.com/signalrcore?id=${neg.connectionToken}`, { headers: { ...UA, Cookie: cookies } });
    let ping;
    ws.onopen = () => {
      ws.send(JSON.stringify({ protocol: "json", version: 1 }) + RS);
      ws.send(JSON.stringify({ type: 1, target: "Subscribe", arguments: [TOPICS], invocationId: "0" }) + RS);
      ping = setInterval(() => { try { ws.send(JSON.stringify({ type: 6 }) + RS); } catch (e) {} }, 10000);
      log("connected");
    };
    ws.onmessage = (m) => {
      for (const part of String(m.data).split(RS).filter(Boolean)) {
        let d; try { d = JSON.parse(part); } catch (e) { continue; }
        if (d.type === 3 && d.invocationId === "0") {           // full state of every topic
          if (d.error) log("subscribe error", d.error);
          for (const [t, v] of Object.entries(d.result || {})) state[t] = merge({}, v);
          if (ONCE) { publish().then(n => { log(`wrote snapshot (${n} bytes)`); ws.close(); }); }
        } else if (d.type === 1 && d.target === "feed") {       // an incremental update
          const [topic, data] = d.arguments || [];
          state[topic] = merge(state[topic] || {}, data);
        } else if (d.type === 7) { log("server closed", d.error || ""); }
      }
    };
    ws.onerror = (e) => log("socket error", e.message || "");
    ws.onclose = () => { clearInterval(ping); resolve("closed"); };
  });
}

// --check (for the scheduled GitHub job): is a race / qualifying / sprint about to start or on?
if (args.includes("--check")) {
  const { appendFileSync } = await import("node:fs");
  let run = false, what = "no session soon";
  try {
    const j = await (await fetch("https://api.jolpi.ca/ergast/f1/current.json", { headers: { "User-Agent": "8bitF1World/1.0" } })).json();
    const now = Date.now();
    for (const r of j.MRData.RaceTable.Races) {
      const sessions = [["Race", r], ["Qualifying", r.Qualifying], ["Sprint", r.Sprint], ["Sprint qualifying", r.SprintQualifying || r.SprintShootout]];
      for (const [name, x] of sessions) {
        if (!x || !x.date || !x.time) continue;
        const t = Date.parse(`${x.date}T${x.time}`);
        if (t - 70 * 60e3 <= now && now <= t + 40 * 60e3) { run = true; what = `${r.raceName} ${name} at ${x.date} ${x.time}`; }
      }
    }
  } catch (e) { what = "schedule unavailable: " + e.message; }
  log(run ? `session soon: ${what}` : what);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `run=${run}\n`);
  process.exit(0);
}

const started = Date.now(), deadline = started + HOURS * 3600e3;
// Before a session starts the feed still shows the previous one, already finished; only stop for
// a session that started after this relay was launched (minus 2 h for a late start of the job).
function sessionStartUtc() {
  const si = state.SessionInfo || {};
  if (!si.StartDate) return 0;
  const [h, m] = (si.GmtOffset || "00:00:00").replace("-", "").split(":").map(Number);
  const sign = (si.GmtOffset || "").startsWith("-") ? -1 : 1;
  return Date.parse(si.StartDate + "Z") - sign * (h * 60 + m) * 60e3;
}
let endedAt = 0, finished = false;
const over = () => {
  const ss = (state.SessionStatus || {}).Status || "";
  if (!/Finalised|Ends/.test(ss) || sessionStartUtc() < started - 2 * 3600e3) { endedAt = 0; return false; }
  endedAt = endedAt || Date.now();
  return Date.now() - endedAt > 10 * 60e3;                    // keep publishing 10 min after the flag
};
let timer = null;
if (!ONCE) timer = setInterval(() => {
  if (state.TimingData) publish().catch(e => log("publish", e.message));
  if (over() || Date.now() > deadline) { finished = true; log(over() ? "session over" : "time limit reached"); process.emit("relay-done"); }
}, 2000);
for (let attempt = 0; ; attempt++) {
  const why = await Promise.race([connect(), new Promise(r => process.once("relay-done", () => r("done")))]);
  if (ONCE || finished || why === "done") break;
  log(`connection ${why}, reconnecting in ${Math.min(30, 2 ** attempt)} s`);
  await new Promise(r => setTimeout(r, Math.min(30, 2 ** attempt) * 1000));
}
if (timer) { clearInterval(timer); await publish().catch(() => {}); }
process.exit(0);
