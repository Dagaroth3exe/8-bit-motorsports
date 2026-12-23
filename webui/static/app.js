// 8-bit F1 World - main UI.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "style") e.style.cssText = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(k));
  return e;
};

const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};

const S = {
  drivers: [], byId: {}, teams: [], meta: {}, standings: null, towerMode: "teams",
  fav: store.get("f1w.fav", null),
  session: store.get("f1w.session", null) || Math.random().toString(36).slice(2),
  filter: "grid", shown: 30,
  sport: store.get("f1w.sport", "f1"), lastF1Tab: store.get("f1w.lastTab", "home"),
};
store.set("f1w.session", S.session);
const params = new URLSearchParams(location.search);
const ASK_ENABLED = false;
const LIVE_ENABLED = false;  // the Live & replays page (OpenF1 / F1 live timing); hidden for now   // the Ask chat (needs the model); the home page is a dashboard without it
const LEARN_ENABLED = false;  // Learn F1 is hidden for now.

const norm = (t) => (t || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const fmt = (v) => (typeof v === "number" && !Number.isInteger(v)) ? v.toFixed(1).replace(/\.0$/, "") : String(v);
const lastSeason = (d) => Math.max(0, ...Object.keys(d.seasons || {}).map(Number));
const favDriver = () => (S.fav && S.byId[S.fav.driver]) || S.byId["lewis-hamilton"] || S.drivers[0];
const favTeam = () => (S.fav ? S.fav.team : (favDriver() || {}).team) || "Ferrari";
const beep = (f, d = 0.05, t = "square", v = 0.05) => { try { EngineAudio.beep(f, d, t, v); } catch (e) {} };
// Haptics: a quiet no-op on devices/browsers without navigator.vibrate (most desktops).
const vibrate = (pattern = 8) => { try { navigator.vibrate && navigator.vibrate(pattern); } catch (e) {} };
const TAP = 8, SELECT = 16, ERR_BUZZ = 35, OK_PULSE = [12, 40, 16];

async function api(path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" },
                                       body: JSON.stringify(body) } : {});
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

// ---------------------------------------------------------------- sprite helpers

function spriteCanvas(driver, scale = 2, cls = "") {
  const [c, g] = makeCanvas(24, 30, scale, cls);
  const pal = driverPalette(driver);
  let hover = false, since = 0;
  c.addEventListener("mouseenter", () => { hover = true; since = Anim.frame; });
  c.addEventListener("mouseleave", () => (hover = false));
  Anim.add(c, (f) => {
    g.clearRect(0, 0, c.width, c.height);
    if (hover) drawCelebrating(g, 2, 2, scale, pal, driver.id, f - since, f);
    else drawDriver(g, 2, 2, scale, pal, "idle", f);
  });
  return c;
}

// Driver portraits for the season-end podium: a free, licensed photo from
// Wikipedia's API (with attribution below), falling back to initials if
// none is found. We don't scrape or host photographer-copyrighted images.
const wikiPhotoCache = new Map();
async function wikiSummary(title) {
  try {
    const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`);
    return r.ok ? r.json() : null;
  } catch (e) { return null; }
}
async function wikiPhoto(name) {
  if (wikiPhotoCache.has(name)) return wikiPhotoCache.get(name);
  const promise = (async () => {
    // a common name (e.g. "George Russell") can be a disambiguation page;
    // the F1 driver's article usually disambiguates as "(racing driver)".
    let j = await wikiSummary(name);
    if (!j || j.type === "disambiguation" || !(j.thumbnail && j.thumbnail.source)) {
      j = await wikiSummary(`${name} (racing driver)`) || j;
    }
    return (j && j.thumbnail && j.thumbnail.source) || null;
  })();
  wikiPhotoCache.set(name, promise);
  return promise;
}

function driverPhoto(driverId, name, teamColor) {
  const initials = name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  const wrap = el("div", { class: "podium-photo-wrap", style: `--c:${teamColor}` },
    el("span", { class: "podium-photo-fallback" }, initials));
  const show = (src) => {
    const img = new Image();
    img.alt = name; img.className = "podium-photo-img"; img.loading = "lazy";
    img.onload = () => wrap.replaceChildren(img);
    img.src = src;
  };
  // your own photo (webui/static/podium/<driver-id>.jpg) wins if present, else a free Wikipedia photo.
  const own = new Image();
  own.onload = () => show(`podium/${driverId}.jpg`);
  own.onerror = () => wikiPhoto(name).then(url => url && show(url));
  own.src = `podium/${driverId}.jpg`;
  return wrap;
}

function portrait(driver, scale = 4) {           // helmet + shoulders, RPG style
  const [c, g] = makeCanvas(20, 16, scale, "portrait");
  const pal = driverPalette(driver);
  Anim.add(c, (f) => {
    drawCleanScene(g, 20, 16, scale, f, { ground: false, decor: false });
    drawDriver(g, 0, 2, scale, pal, "idle", f);
  });
  return c;
}

function seasonSpans(seasons) {
  const ys = Object.keys(seasons || {}).map(Number).sort((a, b) => a - b);
  const spans = [];
  for (const y of ys) {
    const t = seasons[y], last = spans[spans.length - 1];
    if (last && last.team === t && last.to === y - 1) last.to = y;
    else spans.push({ team: t, from: y, to: y });
  }
  return spans;
}

// ---------------------------------------------------------------- header, theme, hero

function applyTheme() {
  const team = favTeam();
  const [c1, c2] = teamColors(team);
  document.documentElement.style.setProperty("--team1", c1);
  document.documentElement.style.setProperty("--team1d", shade(c1, -0.45));
  document.documentElement.style.setProperty("--team2", c2 === "#111111" ? "#ffd200" : c2);
  const d = favDriver();
  const box = $("#favBox"); box.innerHTML = "";
  if (!d) return;
  const av = spriteCanvas(d, 2);
  av.title = "Change your team and driver"; av.onclick = openOnboarding;      // the Change button is hidden on phones
  box.append(av,
    el("div", { class: "who" }, el("span", { class: "fav-name" }, d.name.toUpperCase()),
       el("span", { class: "fav-team" }, team)),
    el("button", { class: "box-btn", onclick: openOnboarding }, "Change"));
  renderShowcase();
}

const fmtK = (n) => n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "K" : String(n);

function renderShowcase() {
  const box = $("#showcase"); if (!box) return;
  box.innerHTML = "";
  const d = favDriver(); if (!d) return;
  const team = favTeam();
  const st = S.latest;
  const standing = st && st.drivers.find(r => r.id === d.id);
  const pal = driverPalette(d);
  const [c, g] = makeCanvas(32, 30, 10, "show-sprite");
  let until = 0, since = 0;
  c.title = "Click to celebrate";
  c.onclick = () => { until = performance.now() + 4000; since = Anim.frame; vibrate(OK_PULSE); [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f), i * 100)); };
  Anim.add(c, (f) => {
    g.clearRect(0, 0, c.width, c.height);
    if (performance.now() < until) drawCelebrating(g, 6, 2, 10, pal, d.id, f - since, f);
    else drawDriver(g, 6, 2, 10, pal, "idle", f);
  });
  box.append(
    el("div", { class: "show-top" },
      el("div", { class: "big-num" }, d.number ? String(d.number) : d.code),
      el("div", { class: "show-team" }, d.team)),
    c,
    el("div", { class: "show-name" }, d.name),
    el("div", { class: "show-stats" },
      el("div", {}, el("b", {}, standing ? `P${standing.pos}` : "–"), el("small", {}, st ? `${st.year} position` : "Position")),
      el("div", {}, el("b", {}, standing ? fmt(standing.points) : "–"), el("small", {}, "Points")),
      el("div", {}, el("b", {}, d.stats["Race wins"]), el("small", {}, "Career wins"))),
    el("div", { class: "show-hint" }, "Click your driver to celebrate"));
}

// ---------------------------------------------------------------- tabs

function closeMenus() {
  $$(".nav-group.open").forEach(g => { g.classList.remove("open"); $(".nav-trigger", g).setAttribute("aria-expanded", "false"); });
}
function closeMobileNav() {
  $("#tabs").classList.remove("open");
  const t = $("#navToggle"); if (t) t.setAttribute("aria-expanded", "false");
}
function setupTabs() {
  $("#tabs [data-tab='learn']").hidden = !LEARN_ENABLED;
  $$("#tabs [data-tab]").forEach(b => b.addEventListener("click", () => { showTab(b.dataset.tab); closeMenus(); closeMobileNav(); }));
  $$(".nav-trigger").forEach(t => t.addEventListener("click", (e) => {     // click/tap opens a menu; hover does too on desktop
    e.stopPropagation();
    const g = t.closest(".nav-group"), was = g.classList.contains("open");
    closeMenus();
    if (!was) { g.classList.add("open"); t.setAttribute("aria-expanded", "true"); }
  }));
  document.addEventListener("click", (e) => { if (!e.target.closest(".nav-group")) closeMenus(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeMenus(); closeMobileNav(); } });
  $("#navToggle").addEventListener("click", (e) => {
    e.stopPropagation();
    const open = !$("#tabs").classList.contains("open");
    $("#tabs").classList.toggle("open", open);
    $("#navToggle").setAttribute("aria-expanded", String(open));
  });
}

// F1 / MotoGP switch. MotoGP has no data yet, so it's just a placeholder page -
// picking it hides the F1 nav (nothing in it applies) and shows that page instead.
function setupSportSwitch() {
  $$("[data-sport]").forEach(b => b.addEventListener("click", () => setSport(b.dataset.sport)));
  $("#brandHome").addEventListener("click", () => {
    S.lastF1Tab = "home";
    if (S.sport !== "f1") setSport("f1"); else showTab("home");
  });
}
// Bottom-of-screen news ticker behind the MotoGP "coming soon" card: the logo and a
// headline, repeated and scrolling right to left, built once and looped with CSS.
function setupMotoGPTicker() {
  const box = $("#motogpTicker");
  const headline = "MARC MÁRQUEZ WINS THE 2026 MOTOGP WORLD CHAMPIONSHIP — HIS 8TH PREMIER-CLASS TITLE, EQUALLING AGOSTINI'S RECORD";
  const item = () => [el("img", { src: "logos/motogp.png", alt: "" }), el("b", {}, headline)];
  const half = el("div", { class: "motogp-ticker-half" }, item(), item(), item(), item());
  const track = el("div", { class: "motogp-ticker-track" }, half, half.cloneNode(true));  // 2nd half is an exact
  box.replaceChildren(track);                                                             // copy, so the loop has no seam
}
function setSport(sport) {
  S.sport = sport;
  store.set("f1w.sport", sport);
  $$("[data-sport]").forEach(b => b.classList.toggle("active", b.dataset.sport === sport));
  document.body.classList.toggle("on-motogp", sport === "motogp");
  if (sport === "motogp") showTab("motogpsoon");
  else showTab(S.lastF1Tab || "home");
  beep(sport === "motogp" ? 440 : 660);
}
function showTab(name) {
  if (name === "learn" && !LEARN_ENABLED) name = "home";
  if (name !== "motogpsoon") { S.lastF1Tab = name; store.set("f1w.lastTab", name); }
  window.scrollTo({ top: 0 });
  $$("#tabs [data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  $$(".nav-group").forEach(g => g.classList.toggle("active", g.dataset.tabs.split(" ").includes(name)));
  const cur = $(`#tabs [data-tab="${name}"]`);
  const tog = $("#navToggle");
  if (tog) tog.firstChild.textContent = (cur ? (cur.querySelector("b") || cur).textContent.trim() : "Menu") + " ";
  $$(".tab").forEach(t => t.classList.toggle("active", t.id === "tab-" + name));
  if (name !== "engines") { EngineAudio.stop(); resetTachs(); }
  if (name !== "highlights") stopOtherVideos(null);
  if (name === "tracks" && !S.trackGridDrawn) { S.trackGridDrawn = true; renderTrackGrid(); }
  if (name === "live" && LIVE_ENABLED) startLive(); else stopLive();
  if (name === "learn") renderLearn();
  if (name === "stories") renderStories();
  if (name === "lights") loadLightsBoard();
  updateAppChrome(name);
  if (name === "teams") openTeamPage();
  beep(660); vibrate(TAP);
}

// ---------------------------------------------------------------- timing tower

async function loadStandings(year) {
  try { S.standings = await api("/api/standings" + (year ? `?year=${year}` : "")); } catch (e) { S.standings = null; }
  if (!year && S.standings) S.latest = S.standings;
  renderTower();
}

function renderTower() {
  const box = $("#tower"); box.innerHTML = "";
  const st = S.standings;
  if (!st || !st.year) { box.append(el("div", { class: "small" }, "Standings unavailable.")); return; }
  const sel = el("select", { onchange: (e) => loadStandings(e.target.value) },
    [...st.years].reverse().map(y => el("option", { value: y, selected: y === st.year ? "" : undefined }, y)));
  const live = st.races_run < st.races_total;
  box.append(
    el("div", { class: "tower-head" },
      el("span", { class: "tower-f1" }, "F1"), sel,
      el("span", { class: "tower-sub" + (live ? " live" : "") }, live ? `● LIVE R${st.races_run}/${st.races_total}` : "FINAL")),
    el("div", { class: "seg tower-seg" },
      el("button", { class: S.towerMode === "drivers" ? "active" : "", onclick: () => { S.towerMode = "drivers"; renderTower(); } }, "DRIVERS"),
      el("button", { class: S.towerMode === "teams" ? "active" : "", onclick: () => { S.towerMode = "teams"; renderTower(); } }, "TEAMS")));
  const rows = S.towerMode === "drivers" ? st.drivers : st.teams;
  const leader = rows.length ? rows[0].points : 0;
  const list = el("div", { class: "tower-list" });
  const shown = S.towerAll ? rows.slice(0, 22) : rows.slice(0, 10);
  shown.forEach((r, i) => {
    const team = S.towerMode === "drivers" ? r.team : r.name;
    const isFav = S.fav && (r.id === S.fav.driver || (S.towerMode === "teams" && r.name === S.fav.team));
    list.append(el("div", { class: "tower-row" + (isFav ? " fav" : ""), style: `--c:${teamColors(team)[0]};animation-delay:${i * 35}ms`,
                            title: r.name, onclick: () => { if (S.byId[r.id]) openDriver(S.byId[r.id]); } },
      el("span", { class: "pos" }, r.pos),
      el("span", { class: "bar" }),
      el("span", { class: "code" }, S.towerMode === "drivers" ? r.code : r.name.toUpperCase().slice(0, 12)),
      r.champion ? el("span", { class: "crown" }, "♛") : null,
      el("span", { class: "pts" }, i === 0 ? fmt(r.points) : `-${fmt(leader - r.points)}`)));
  });
  box.append(list);
  if (rows.length > 10)
    box.append(el("button", { class: "tower-more", type: "button", onclick: () => { S.towerAll = !S.towerAll; renderTower(); } },
      S.towerAll ? "Show top 10" : `Show all ${Math.min(rows.length, 22)}`));
}

// ---------------------------------------------------------------- ASK

function setupAsk() {
  const d = favDriver();
  const sur = d ? d.name.split(" ").slice(-1)[0] : "Hamilton";
  const chips = [`${sur} stats`, "Who won the 2008 Monaco Grand Prix?", "Ferrari vs McLaren"];
  const box = $("#chips"); box.innerHTML = "";
  chips.forEach(q => box.append(el("button", { class: "chip", type: "button", onclick: () => ask(q) }, q)));
  $("#askForm").onsubmit = (e) => { e.preventDefault(); const q = $("#askInput").value.trim(); if (q) ask(q); };
  $("#resetChat").onclick = async () => {
    $("#chatLog").innerHTML = "";
    try { await api("/api/reset", { q: "", session: S.session }); } catch (e) {}
    botSay("Fresh tyres, new stint. What do you want to know?");
  };
}

function dialog() {
  const d = favDriver();
  const body = el("div", { class: "dlg-body" });
  $("#chatLog").append(el("div", { class: "msg bot" },
    el("div", { class: "dlg" },
      el("div", { class: "dlg-face" }, d ? portrait(d) : null, el("div", { class: "nameplate" }, d ? (d.code || d.name) : "F1")),
      body)));
  return body;
}
function botSay(text) { typewrite(dialog(), text); }

function typewrite(node, text, done) {
  const span = el("span"); node.append(span);
  const caret = el("i", { class: "caret" }, "▼");
  let i = 0;
  const step = Math.max(1, Math.round(text.length / 110));
  const t = setInterval(() => {
    i += step; span.textContent = text.slice(0, i);
    if (i % 5 === 0) beep(1000 + (i % 7) * 30, 0.03, "square", 0.03);
    if (i >= text.length) { clearInterval(t); span.textContent = text; node.append(caret); done && done(); }
  }, 16);
}

function loadingCar() {
  const [c, g] = makeCanvas(110, 24, 1, "loader");
  const d = favDriver(), p = driverPalette(d), cols = teamColors(favTeam());
  Anim.add(c, (f) => {
    g.clearRect(0, 0, c.width, c.height);
    rect(g, 0, 23, 110, 1, 1, "#121212");
    drawCar(g, (f * 7) % 200 - CAR_W, 1, 1, cols, [p.H, p.S], f, false, { sparks: true });
  });
  return c;
}

// "A vs B - career totals..." text table -> HTML table with each row's leader highlighted
function tableFromText(text) {
  const lines = text.split("\n");
  const title = lines[0];
  const rows = lines.slice(1).filter(l => l.startsWith("  ")).map(l => l.trim().split(/\s{2,}/));
  const summary = lines.slice(1).filter(l => !l.startsWith("  ")).join(" ");
  const header = rows.shift() || [];
  const t = el("table", { class: "pxtable" },
    el("thead", {}, el("tr", {}, el("th"), header.map(h => {
      const d = S.drivers.find(x => x.name === h);
      return el("th", { style: `--c:${teamColors(d ? d.team : h)[0]}` }, h.toUpperCase());
    }))),
    el("tbody", {}, rows.map(r => {
      const nums = r.slice(1).map(v => parseFloat(v));
      const max = nums.every(n => !isNaN(n)) ? Math.max(...nums) : null;
      const single = max !== null && nums.filter(n => n === max).length === 1 && header.length > 1;
      return el("tr", {}, el("td", { class: "lbl" }, r[0]), r.slice(1).map((v, i) =>
        el("td", { class: single && nums[i] === max ? "lead" : "" }, v)));
    })));
  return el("div", {}, el("div", { class: "tbl-title" }, title), el("div", { class: "tbl-wrap" }, t),
            summary ? el("div", { class: "tbl-sum" }, summary) : null);
}

async function ask(q) {
  if (!ASK_ENABLED || !$("#chatLog")) return;
  showTab("ask");
  $("#askInput").value = "";
  $("#chatLog").append(el("div", { class: "msg user" }, el("div", { class: "bubble" }, q)));
  const body = dialog();
  body.closest(".msg").scrollIntoView({ block: "nearest", behavior: "smooth" });
  const loader = el("div", { class: "loading" }, loadingCar(), el("span", { class: "small" }, "Box box... checking the timing screens"));
  body.append(loader);
  let r;
  try {
    r = await api("/api/ask", { q, session: S.session, mode: $("#verifyMode").checked ? "verify" : "fast" });
  } catch (e) {
    loader.remove();
    body.append(el("span", {}, "Radio check failed: can't reach the model server. Is webui/server.py running?"));
    return;
  }
  loader.remove();
  const tags = el("div", { class: "tags" });
  const status = { VERIFIED: ["ok", "✔ VERIFIED"], CORRECTED: ["fix", "✖ CORRECTED"], TABLE: ["data", "◆ FROM DATA"],
                   UNCERTAIN: ["unk", "? UNVERIFIED"], "FROM FACTS": ["data", "◆ FROM DATA"], RAG: ["data", "◆ FROM DATA"],
                   SCHEDULE: ["ok", "● LIVE CALENDAR"] }[r.status];
  if (status) tags.append(el("span", { class: "tag " + status[0] }, status[1]));
  const meta = el("div", { class: "meta" });
  if (r.understood) meta.append(el("div", {}, `↳ understood as: ${r.understood}`));
  if (r.status === "CORRECTED" && r.memory) meta.append(el("div", {}, `↳ memory said: "${r.memory}"`));
  if ((r.sources || []).length) meta.append(el("div", { class: "srcs" }, r.sources.map(s =>
    el("span", { class: "tag src" }, s.split(":")[0].toUpperCase() + " " + s.split(":")[1].replace(/-/g, " ")))));
  body.append(tags);
  if (r.table) {
    body.append(tableFromText(r.answer), meta);
    [784, 988].forEach((f, i) => setTimeout(() => beep(f), i * 90));
  } else {
    const text = el("div", { class: "answer" });
    body.append(text, meta);
    typewrite(text, r.answer);
  }
  setTimeout(() => body.closest(".msg").scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
}

// ---------------------------------------------------------------- ASK CARD (home page)
// A small self-contained "Ask Anything" panel, separate from the retired full chat tab
// above. Backed by /api/ask: RAG over rag_index/, answered by Groq when no local model
// is loaded (e.g. on Vercel) - see webui/groq_client.py.

const ASK_CARD_SUGGESTIONS = [
  "Who won the 2008 Monaco Grand Prix?", "Who is the 2026 world champion?",
  "Hamilton pole positions", "Ferrari vs McLaren", "What is a slipstream?", "What is DRS?",
];

// Types each suggestion into the input's placeholder, one at a time, pausing while
// the input is focused or has text - stands in for the suggestion chips on mobile,
// where they're hidden to keep just the bar over the carousel (see style.css).
function cycleAskPlaceholder(input) {
  let qi = 0, ci = 0, deleting = false;
  const tick = () => {
    if (document.activeElement === input || input.value) { setTimeout(tick, 400); return; }
    const full = ASK_CARD_SUGGESTIONS[qi];
    ci += deleting ? -1 : 1;
    input.placeholder = full.slice(0, ci);
    if (!deleting && ci >= full.length) { deleting = true; setTimeout(tick, 1900); return; }
    if (deleting && ci <= 0) { deleting = false; qi = (qi + 1) % ASK_CARD_SUGGESTIONS.length; setTimeout(tick, 400); return; }
    setTimeout(tick, deleting ? 16 : 38);
  };
  tick();
}

function setupAskCard() {
  const form = $("#askCardForm");
  if (!form) return;
  form.onsubmit = (e) => {
    e.preventDefault();
    const input = $("#askCardInput");
    const q = input.value.trim();
    if (q) askCard(q);
  };
  $$(".ask-card-chip").forEach(b => b.onclick = () => askCard(b.textContent));
  cycleAskPlaceholder($("#askCardInput"));
}

function askCardSession() {
  return S.askCardSession || (S.askCardSession = "card-" + Math.random().toString(36).slice(2));
}

async function askCard(q) {
  const out = $("#askCardOut"), input = $("#askCardInput");
  if (!out) return;
  input.value = "";
  out.hidden = false;
  // Collapse first (even if already open from a previous question), force the
  // browser to register that as a real state, then re-open on the next frame -
  // that's what makes the grow (and so the carousel's shift below it, on mobile
  // where it's a flow element rather than an overlay) a smooth transition
  // instead of an instant jump.
  out.classList.remove("open");
  void out.offsetHeight;
  requestAnimationFrame(() => out.classList.add("open"));
  out.innerHTML = "";
  await askTurn(out, q, askCard);
}

// One question and its answer, added to the end of `out`. Shared by the desktop card and
// the phone's ask page; `again` is what a tapped follow-up option runs.
async function askTurn(out, q, again) {
  out.append(el("div", { class: "ask-card-q" }, q));
  const loader = el("div", { class: "ask-card-loading loading" }, loadingCar(),
    el("span", { class: "small" }, "Box box... checking the timing screens"));
  out.append(loader);
  out.scrollIntoView({ block: "nearest", behavior: "smooth" });
  let r;
  try {
    r = await api("/api/ask", { q, session: askCardSession(), mode: "fast" });
  } catch (e) {
    loader.remove();
    out.append(el("div", { class: "ask-card-a" }, "Couldn't reach the server. Try again in a moment."));
    return;
  }
  loader.remove();
  if (r.table) {
    out.append(tableFromText(r.answer));
  } else {
    const text = el("div", { class: "ask-card-a" });
    out.append(text);
    typewrite(text, r.answer);
  }
  if ((r.options || []).length) {
    out.append(el("div", { class: "ask-card-chips ask-card-options" },
      r.options.map(opt => el("button", { type: "button", class: "ask-card-chip", onclick: () => again(opt) }, opt))));
  }
  if ((r.sources || []).length) {
    const seen = new Set();
    const names = { standing: "driver standings", cstanding: "team standings", glossary: "F1 glossary" };
    const kinds = r.sources.map(s => s.split(":")[0]).map(k => (names[k] || k).toUpperCase()).filter(k => !seen.has(k) && seen.add(k));
    out.append(el("div", { class: "ask-card-src" }, kinds.map(k => el("span", {}, k))));
  }
}

// ---------------------------------------------------------------- ASK PAGE
// The same Ask as the desktop card, opened from the floating bubble: a full page on phones and
// tablets, a panel in the corner on desktop. Questions stack up until the page reloads.
function setupAskPage() {
  const log = el("div", { class: "ask-log", role: "log", "aria-live": "polite" });
  const input = el("input", { id: "askPageInput", type: "text", maxlength: 200, autocomplete: "off", enterkeyhint: "send",
    placeholder: "Ask about any race, driver or team", "aria-label": "Your question" });
  const send = el("button", { class: "ask-send", type: "submit", "aria-label": "Ask" }, icon("send"));
  const form = el("form", { class: "ask-form" }, input, send);
  const empty = el("div", { class: "ask-empty" },
    el("p", {}, "Every driver, team, race and season since 1950. Try one of these, or type your own."),
    ASK_CARD_SUGGESTIONS.map(q => el("button", { type: "button", class: "ask-try", onclick: () => run(q) }, el("span", {}, q), icon("send"))),
    el("small", {}, "Answers are written by AI from this site's F1 records and can be wrong."));
  log.append(empty);
  const page = el("dialog", { id: "askPage", class: "ask-page", "aria-labelledby": "askPageTitle" },
    el("div", { class: "ask-top" }, el("h2", { id: "askPageTitle" }, "Ask anything"),
      el("button", { class: "ask-close", type: "button", "aria-label": "Close", onclick: () => page.close() }, "✕")),
    log, form);
  document.body.append(page);

  let busy = false;
  const run = async (q) => {
    if (busy) return;
    busy = true; send.disabled = true; input.value = ""; empty.remove();
    const turn = el("section", { class: "ask-turn" }); log.append(turn);
    beep(660); vibrate(TAP);
    await askTurn(turn, q, run);
    busy = false; send.disabled = false;
  };
  form.onsubmit = (e) => { e.preventDefault(); const q = input.value.trim(); if (q) run(q); };

  // keep the page exactly as tall as the space above the on-screen keyboard
  const vv = window.visualViewport;
  const fit = () => { if (vv && page.open && document.body.classList.contains("app")) { page.style.height = vv.height + "px"; page.style.top = vv.offsetTop + "px"; } };
  if (vv) { vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); }
  page.addEventListener("close", () => document.documentElement.classList.remove("menu-open"));

  setupAskBubble((q) => {
    page.style.height = page.style.top = "";
    page.showModal(); document.documentElement.classList.add("menu-open"); fit();
    if (q) run(q); else input.focus();
  }, () => page.open);
}

// The bubble: drag it anywhere, it settles on the nearer side and stays there next time.
// Now and then it speaks up with a question about the page you're on. Tapping that asks it.
// It goes quiet for the rest of the visit once you've used Ask, and for the day if you close a nudge.
const ASK_NUDGES = {
  home: ["Who is the 2026 world champion?", "Hamilton vs Verstappen"], tracks: ["Who won the 2008 Monaco Grand Prix?"],
  drivers: ["Hamilton vs Verstappen"], legends: ["Ayrton Senna vs Alain Prost"], teams: ["Ferrari vs McLaren"], engines: ["What is DRS?"],
  highlights: ["What is a slipstream?"], stories: ["Who won the 2021 Abu Dhabi Grand Prix?"],
};
const NUDGE_FIRST = 25e3, NUDGE_NEXT = 4 * 60e3, NUDGE_STAYS = 9e3, NUDGE_MAX = 4;

function setupAskBubble(openAsk, isOpen) {
  const bub = el("button", { id: "askBubble", class: "ask-bub", type: "button", "aria-label": "Ask the F1 AI. Drag, or use the arrow keys, to move it" }, icon("chat"));
  const say = el("button", { class: "ask-say-q", type: "button" });
  const nudge = el("div", { class: "ask-say", hidden: "" }, say, el("button", { class: "ask-say-x", type: "button", "aria-label": "No more reminders today" }, "✕"));
  document.body.append(nudge, bub);

  // ---- where it sits: a side, and how far down the free space between the bars (0 to 1)
  const SIZE = 56, GAP = 12;
  let at = store.get("f1w.askpos", { right: true, y: 1 }), x = 0, y = 0;
  const room = () => {
    const head = $("#top").getBoundingClientRect(), tabs = $("#appTabs"), bar = tabs && tabs.offsetHeight ? tabs.getBoundingClientRect().top : innerHeight;
    return { top: Math.max(0, head.bottom) + GAP, bottom: Math.max(120, bar - SIZE - 20), left: GAP, right: document.documentElement.clientWidth - SIZE - GAP };
  };
  const put = (nx, ny) => { x = nx; y = ny; bub.style.transform = `translate(${x}px, ${y}px)`; };
  const settle = () => {
    const m = room();
    put(at.right ? m.right : m.left, m.top + (m.bottom - m.top) * Math.min(1, Math.max(0, at.y)));
    nudge.classList.toggle("on-left", !at.right);
    nudge.style.top = y + SIZE / 2 + "px";
    nudge.style[at.right ? "right" : "left"] = SIZE + GAP * 2 + "px"; nudge.style[at.right ? "left" : "right"] = "auto";
  };
  const keep = () => { store.set("f1w.askpos", at); settle(); };
  settle(); addEventListener("resize", settle);

  let grab = null, dragged = false;
  bub.addEventListener("pointerdown", (e) => { if (e.button) return; grab = { dx: e.clientX - x, dy: e.clientY - y, x0: e.clientX, y0: e.clientY }; dragged = false; bub.setPointerCapture(e.pointerId); });
  bub.addEventListener("pointermove", (e) => {
    if (!grab) return;
    if (!dragged && Math.hypot(e.clientX - grab.x0, e.clientY - grab.y0) < 7) return;      // a shaky tap is still a tap
    if (!dragged) { dragged = true; hush(); bub.classList.add("dragging"); }
    const m = room();
    put(Math.min(m.right, Math.max(m.left, e.clientX - grab.dx)), Math.min(m.bottom, Math.max(m.top, e.clientY - grab.dy)));
  });
  const drop = () => {
    if (!grab) return; grab = null; bub.classList.remove("dragging");
    if (!dragged) return;
    const m = room(); at = { right: x > (m.left + m.right) / 2, y: (y - m.top) / Math.max(1, m.bottom - m.top) }; keep(); vibrate(TAP);
  };
  bub.addEventListener("pointerup", drop); bub.addEventListener("pointercancel", drop);
  bub.addEventListener("keydown", (e) => {
    const step = { ArrowUp: -.1, ArrowDown: .1 }[e.key];
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") at = { ...at, right: e.key === "ArrowRight" };
    else if (step) at = { ...at, y: Math.min(1, Math.max(0, at.y + step)) };
    else return;
    e.preventDefault(); keep();
  });
  bub.addEventListener("click", () => { if (dragged) { dragged = false; return; } go(); });

  // ---- the nudges
  const today = new Date().toDateString();
  let used = false, count = 0, waited = 0, due = NUDGE_FIRST, off = 0;
  const hush = () => { nudge.hidden = true; bub.classList.remove("wave"); clearTimeout(off); };
  const go = (q) => { used = true; hush(); beep(520, 0.03); vibrate(TAP); openAsk(q); };
  say.onclick = () => go(say.dataset.q);
  $(".ask-say-x", nudge).onclick = () => { store.set("f1w.asknudge", today); hush(); };
  const badTime = () => document.hidden || isOpen() || S.tab === "lights" || S.sport !== "f1" || document.body.classList.contains("gated") ||
    !$("#modal").classList.contains("hidden") || document.documentElement.classList.contains("menu-open") || (document.activeElement && document.activeElement.matches("input, select"));
  setInterval(() => {
    if (!nudge.hidden && badTime()) hush();
    if (used || count >= NUDGE_MAX || !nudge.hidden || badTime() || store.get("f1w.asknudge", "") === today) return;
    waited += 1000;                                 // only time spent looking at the site counts
    if (waited < due) return;
    waited = 0; due = NUDGE_NEXT;
    const list = ASK_NUDGES[S.tab] || ASK_NUDGES.home, q = list[count++ % list.length];
    say.dataset.q = q; say.replaceChildren(el("small", {}, "Ask the F1 AI"), q);
    settle(); nudge.hidden = false; bub.classList.add("wave");
    off = setTimeout(hush, NUDGE_STAYS);
  }, 1000);
}

// ---------------------------------------------------------------- DRIVERS (trading cards)

function setupDrivers() {
  $$("#driverFilter button").forEach(b => b.onclick = () => {
    $$("#driverFilter button").forEach(x => x.classList.toggle("active", x === b));
    S.filter = b.dataset.f; S.shown = 30; $("#driverSearch").value = ""; renderDrivers(); beep(520); vibrate(TAP);
  });
  $("#driverSearch").oninput = () => { S.shown = 30; renderDrivers(); };
  $("#driverMore").onclick = () => { S.shown += 30; renderDrivers(); };
  renderDrivers();
}

function driverList() {
  const q = norm($("#driverSearch").value.trim());
  const list = S.drivers;
  if (q) return list.filter(d => norm(d.name).includes(q)).sort((a, b) => b.stats["Race wins"] - a.stats["Race wins"]);
  if (S.filter === "grid") {
    const order = S.standings && S.standings.year === 2026 ? Object.fromEntries(S.standings.drivers.map((r, i) => [r.id, i])) : {};
    return list.filter(d => d.current).sort((a, b) => (order[a.id] ?? 99) - (order[b.id] ?? 99) || a.name.localeCompare(b.name));
  }
  if (S.filter === "champions") return list.filter(d => d.stats["World championships"] > 0)
    .sort((a, b) => b.stats["World championships"] - a.stats["World championships"] || b.stats["Race wins"] - a.stats["Race wins"]);
  if (S.filter === "legends") return list.filter(d => d.stats["Race wins"] >= 10).sort((a, b) => b.stats["Race wins"] - a.stats["Race wins"]);
  return [...list].sort((a, b) => b.stats["Race wins"] - a.stats["Race wins"] || b.stats["Race starts"] - a.stats["Race starts"]);
}

function rarity(d) {
  if (d.stats["World championships"] > 0) return ["WORLD CHAMPION", "gold"];
  if (d.stats["Race wins"] >= 10) return ["LEGEND", "silver"];
  if (d.stats["Race wins"] > 0) return ["RACE WINNER", "bronze"];
  if (d.current) return ["2026 GRID", "grid"];
  return ["CLASSIC", "plain"];
}

function cardArt(d) {
  const [c, g] = makeCanvas(40, 34, 3, "art");
  const pal = driverPalette(d);
  const [c1, c2] = teamColors(d.team);
  let hover = false, since = 0;
  c.addEventListener("mouseenter", () => { hover = true; since = Anim.frame; });
  c.addEventListener("mouseleave", () => (hover = false));
  Anim.add(c, (f) => {
    if (hover) drawCleanScene(g, 40, 34, 3, f, { ground: false });
    else for (let y = 0; y < 31; y++) rect(g, 0, y, 40, 1, 3, shade(c1, -0.45 - 0.4 * ((y >> 2) / 8)));   // team-coloured backdrop in pixel bands
    rect(g, 0, 31, 40, 3, 3, hover ? "#ffd6c2" : "#0c0c10");
    if (hover) drawCelebrating(g, 10, 3, 3, pal, d.id, f - since, f);
    else drawDriver(g, 10, 3, 3, pal, "idle", f);
  });
  return c;
}

function driverCard(d) {
  const [c1, c2] = teamColors(d.team);
  const [rar, tier] = rarity(d);
  const card = el("div", { class: `tcg ${tier}`, style: `--c1:${c1};--c2:${c2 === "#111111" ? "#ffd200" : c2}`, onclick: () => openDriver(d) },
    el("div", { class: "tcg-top" },
      el("span", { class: "num", title: d.number_year ? `Race number in ${d.number_year}` : "" }, d.number || "–",
        d.number_year ? el("sup", {}, d.current ? "" : `'${String(d.number_year).slice(2)}`) : null),
      el("span", { class: "code" }, d.code || ""),
      S.fav && S.fav.driver === d.id ? el("span", { class: "star" }, "★") : null,
      el("span", { class: "bar" })),
    cardArt(d),
    el("div", { class: "rar" }, rar),
    el("div", { class: "tcg-name" }, d.name.toUpperCase()),
    el("div", { class: "tcg-team" }, teamBadge(d.team, 18), `${d.team}${d.current ? "" : " · " + lastSeason(d)}`),
    el("div", { class: "tcg-stats" },
      el("span", {}, "★", el("b", {}, d.stats["World championships"])),
      el("span", {}, "▲", el("b", {}, d.stats["Race wins"])),
      el("span", {}, "◆", el("b", {}, d.stats["Pole positions"]))));
  card.title = `${d.name}: ${d.stats["World championships"]} titles, ${d.stats["Race wins"]} wins, ${d.stats["Pole positions"]} poles`;
  card.addEventListener("mousemove", (e) => {
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    card.style.transform = `perspective(700px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg) translate(-3px, -3px)`;
  });
  card.addEventListener("mouseleave", () => (card.style.transform = ""));
  return card;
}

function renderDrivers() {
  const grid = $("#driverGrid"); grid.innerHTML = "";
  const list = driverList();
  list.slice(0, S.shown).forEach(d => grid.append(driverCard(d)));
  if (!list.length) grid.append(el("p", { class: "intro" }, "No driver found."));
  $("#driverMore").classList.toggle("hidden", list.length <= S.shown);
  $("#driverCount").textContent = `${list.length} DRIVER${list.length === 1 ? "" : "S"}`;
}

function openModal(content) {
  const body = $("#modalBody"); body.innerHTML = ""; body.append(content);
  $("#modal").classList.remove("hidden");
  beep(330, 0.06); vibrate(TAP);
}
function closeModal() { $("#modal").classList.add("hidden"); $("#modalBody").innerHTML = ""; }

function openDriver(d) {
  const W = 150, H = 58, s = 4;
  const [scene, g] = makeCanvas(W, H, s, "scene");
  const pal = driverPalette(d);
  const cols = teamColors(d.team);
  const classic = lastSeason(d) && lastSeason(d) < 1968;
  const seq = CELEB_SEQS[d.id];
  const fromCar = !!(seq && seq.steps.some(([, , o = {}]) => o.at === "car")) && !classic;
  const st = { mode: "idle", start: 0 };
  const label = el("div", { class: "celebration-name" });
  const carY = H - 8 - CAR_H + 1, drvY = H - 29, carX = 6, drvX = 102;

  Anim.add(scene, (f) => {
    const t = f - st.start;
    drawCleanScene(g, W, H, s, f, { kerb: true, groundH: 8, scroll: st.mode === "celebrate" && t < 12 });
    if (st.mode === "idle") {
      drawCar(g, carX, carY, s, cols, [pal.H, pal.S], 0, classic, {});
      drawDriver(g, drvX, drvY, s, pal, "idle", f);
      return;
    }
    if (t < 12) {
      const x = -CAR_W + (CAR_W + carX) * (1 - Math.pow(1 - t / 12, 3));
      drawCar(g, x, carY, s, cols, [pal.H, pal.S], f, classic, { sparks: true });
      return;
    }
    drawCar(g, carX, carY, s, cols, [pal.H, pal.S], 0, classic, {});
    const ct = t - (fromCar ? 12 : 16);           // ticks into the driver's own celebration
    if (!fromCar && t < 16) {                     // generic: hop out next to the car
      drawDriver(g, drvX, drvY - [8, 5, 2, 0][t - 12], s, pal, "up", f);
    } else {
      const cs = celebState(d.id, ct, fromCar);
      const onCar = [carX + 30, carY - 17];        // standing on the cockpit sides
      let x = drvX, y = drvY;
      if (cs.at === "car") [x, y] = onCar;
      else if (cs.jump) {                          // arc from the car down to the ground
        const p = cs.p;
        x = onCar[0] + (drvX - onCar[0]) * p;
        y = onCar[1] + (drvY - onCar[1]) * p - Math.sin(Math.PI * p) * 10;
      }
      drawDriver(g, Math.round(x), Math.round(y), s, pal, cs.pose, f,
                 { crouch: cs.crouch, lift: cs.lift, shadow: !cs.at && !cs.jump });
    }
    if (ct >= (fromCar ? 15 : 0) && t >= 16) {
      confetti(g, W, H, s, f, [cols[0], "#ffcc33", "#ffffff", "#121212"]);
      drawTrophy(g, 128, H - 20, s);
      if ((f >> 1) % 2) { g.font = `bold ${9 * s}px Silkscreen`; g.fillStyle = "#ffffff"; g.fillText("P1!", 6 * s, 14 * s); }
    }
    if (t > (fromCar ? 90 : 70)) { st.mode = "idle"; label.textContent = ""; }
  });

  const celebrate = () => {
    st.mode = "celebrate"; st.start = Anim.frame;
    label.textContent = `${celebName(d.id)}!`;
    vibrate(OK_PULSE);
    [392, 523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.08, "square", 0.07), 1300 + i * 110));
  };
  const wins = d.stats["Race wins"];
  const isFav = S.fav && S.fav.driver === d.id;
  const [rar, tier] = rarity(d);
  const stats = [["WORLD TITLES", "World championships"], ["RACE WINS", "Race wins"], ["POLES", "Pole positions"],
                 ["PODIUMS", "Podiums"], ["FASTEST LAPS", "Fastest laps"], ["POINTS", "Career points"], ["STARTS", "Race starts"]];
  const info = d.info || {};
  const moments = MOMENTS.filter(m => m.drivers.includes(d.id));
  const standing = S.standings && S.standings.drivers.find(r => r.id === d.id);

  const content = el("div", { class: "driver-modal", style: `--c1:${cols[0]}` },
    scene, label,
    el("div", { class: "d-head" },
      el("div", { class: "d-num" }, d.number ? `#${d.number}` : (d.code || ""),
        d.number_year ? el("small", {}, d.current ? `${d.number_year} NUMBER` : `NUMBER IN ${d.number_year}`) : null),
      el("div", { class: "d-title" }, el("h2", {}, d.name.toUpperCase()),
        el("div", { class: "sub" }, el("span", { class: `rar-chip ${tier}` }, rar), " ",
          [info.Nationality, info.Born && `born ${info.Born}`].filter(Boolean).join(" · "))),
      el("div", { class: "d-team" }, teamBadge(d.team, 44), el("span", {}, d.team.toUpperCase(),
        el("br"), el("small", {}, info["Current team"] ? "CURRENT TEAM" : `LAST RACED ${lastSeason(d)}`)))),
    standing ? el("div", { class: "now-strip" }, `${S.standings.year} STANDINGS · P${standing.pos} · ${fmt(standing.points)} PTS`) : null,
    el("div", { class: "modal-actions" },
      el("button", { class: "primary", onclick: celebrate, disabled: wins ? undefined : "" },
        wins ? `▶ WIN CELEBRATION · ${wins} WINS` : "NO WINS YET"),
      el("button", { onclick: () => { setFav(S.fav ? S.fav.team : d.team, d.id); closeModal(); } },
        isFav ? "★ FAVOURITE" : "☆ MAKE FAVOURITE"),
      ASK_ENABLED ? el("button", { onclick: () => { closeModal(); ask(`Tell me about ${d.name}`); } }, "ASK ›") : null),
    el("div", { class: "statgrid" }, stats.map(([lbl, k]) =>
      el("div", { class: "stat" }, el("small", {}, lbl), el("b", {}, fmt(d.stats[k] ?? 0))))),
    el("h3", {}, "TEAM HISTORY"),
    el("div", { class: "history" }, seasonSpans(d.seasons).map(sp =>
      el("span", { style: `--c:${teamColors(sp.team)[0]}` }, `${sp.from === sp.to ? sp.from : sp.from + "–" + sp.to} ${sp.team}`))),
    moments.length ? el("h3", {}, "⚠ CONTROVERSIAL MOMENTS") : null,
    moments.map(m => el("div", { class: "mini-moment" },
      el("b", {}, `${m.year} ${m.race.toUpperCase()}: ${m.title.toUpperCase()}`), el("div", {}, m.text))),
    el("p", { class: "small" }, `Stats from F1DB, data through ${S.meta.data_through || "latest"}.`));
  openModal(content);
  return celebrate;
}

function setFav(team, driver) {
  S.fav = { team, driver }; store.set("f1w.fav", S.fav);
  applyTheme(); if (ASK_ENABLED) setupAsk(); renderDrivers(); renderTower(); setupLightsDriver(); renderDashboard();
  if (typeof saveProfile === "function") saveProfile();
}


// ---------------------------------------------------------------- APP MODE (phones, iPads)
// An Apple TV / F1 TV style shell on touch devices and small screens: a tab bar (bottom on
// phones, a floating capsule on iPads), large titles, a segmented control for sub-sections,
// a featured carousel on Home and pop-ups as swipe-to-close sheets. Desktop is unchanged.

const APP_GROUPS = [
  { id: "home", label: "Home", tabs: ["home"], names: ["Home"] },
  LIVE_ENABLED ? { id: "race", label: "Race", tabs: ["tracks", "highlights", "live"], names: ["Calendar", "Highlights", "Live"] }
               : { id: "race", label: "Race", tabs: ["tracks", "highlights"], names: ["Calendar", "Highlights"] },
  { id: "drivers", label: "Drivers", tabs: ["drivers", "legends", "moments"], names: ["The grid", "Legends", "Controversies"] },
  { id: "teams", label: "Teams", tabs: ["teams"], names: ["Teams"] },
  { id: "stories", label: "Stories", tabs: ["stories"], names: ["Stories"] },
  { id: "garage", label: "Garage", tabs: ["liveries", "engines"], names: ["Liveries", "Engines"] },
  { id: "movies", label: "Movies", tabs: ["movies"], names: ["Movies"] },
  ...(LEARN_ENABLED ? [{ id: "learn", label: "Learn F1", tabs: ["learn"], names: ["Learn F1"] }] : []),
  { id: "play", label: "Play", tabs: ["lights"], names: ["Lights out"] },
  { id: "motogpsoon", label: "MotoGP", tabs: ["motogpsoon"], names: ["MotoGP"] },
];
const APP_TABS = [["home", "Home", "home"], ["race", "Race", "calendar"], ["drivers", "Drivers", "wheel"], ["teams", "Teams", "person"]];
const groupOf = (tab) => APP_GROUPS.find(g => g.tabs.includes(tab)) || APP_GROUPS[0];

// menu icons: thin outline glyphs in the style of SF Symbols
const ICONS = {
  home: '<path d="M4 10.4 12 4.2l8 6.2V19a1.2 1.2 0 0 1-1.2 1.2h-4.3v-5.6h-5v5.6H5.2A1.2 1.2 0 0 1 4 19z"/>',
  calendar: '<rect x="3.8" y="5.2" width="16.4" height="15" rx="2.6"/><path d="M3.8 9.6h16.4M8 3.4v3.4M16 3.4v3.4"/>',
  tv: '<rect x="2.8" y="4.4" width="18.4" height="12.8" rx="2.4"/><path d="M8.6 20.4h6.8"/><path d="M10.4 8.4v5.2l4.2-2.6z"/>',
  book: '<path d="M12 6.4C10 5 7.6 4.6 4.2 4.8v13.4c3.4-.2 5.8.2 7.8 1.6 2-1.4 4.4-1.8 7.8-1.6V4.8c-3.4-.2-5.8.2-7.8 1.6z"/><path d="M12 6.4v13.4"/>',
  live: '<circle cx="12" cy="12" r="2.2"/><path d="M8.2 8.2a5.4 5.4 0 0 0 0 7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6M5.3 5.3a9.5 9.5 0 0 0 0 13.4M18.7 5.3a9.5 9.5 0 0 1 0 13.4"/>',
  wheel: '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="1.7"/><path d="M3.8 11.2c2.6-.4 4.6-.6 6.5-.6M20.2 11.2c-2.6-.4-4.6-.6-6.5-.6M12 13.7v6.7"/>',
  star: '<path d="m12 3.7 2.5 5.1 5.7.8-4.1 4 1 5.7L12 16.6l-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  bubble: '<path d="M4 6a2.2 2.2 0 0 1 2.2-2.2h11.6A2.2 2.2 0 0 1 20 6v8.2a2.2 2.2 0 0 1-2.2 2.2H10.2l-4.4 3.6v-3.6h-.4A2.2 2.2 0 0 1 4 14.2z"/><path d="M12 7.2v4.2"/><circle class="dot" cx="12" cy="13.7" r=".7"/>',
  palette: '<path d="M12 3.6a8.4 8.4 0 1 0 0 16.8c1.2 0 1.8-.8 1.8-1.6 0-1.4-1.4-1.6-1.4-2.8 0-1 .8-1.6 1.8-1.6h2.2a3.6 3.6 0 0 0 3.6-3.6C20 6.8 16.4 3.6 12 3.6z"/><circle class="dot" cx="7.6" cy="11.6" r="1"/><circle class="dot" cx="9.6" cy="7.6" r="1"/><circle class="dot" cx="14.4" cy="7.4" r="1"/>',
  gauge: '<path d="M4.3 17.6a8.6 8.6 0 1 1 15.4 0"/><path d="m12 14 4.2-4.6"/><circle cx="12" cy="14.2" r="1.4"/><path d="M6.3 13.2h1.3M16.4 13.2h1.3M12 6.9v1.3"/>',
  play: '<path d="M7.8 7.4h8.4a4.4 4.4 0 0 1 4.3 3.6l.9 5.1a2.4 2.4 0 0 1-4.2 1.9l-1.9-2.5H8.7L6.8 18a2.4 2.4 0 0 1-4.2-1.9l.9-5.1a4.4 4.4 0 0 1 4.3-3.6z"/><path d="M8.2 10.3v3M6.7 11.8h3"/><circle class="dot" cx="15.6" cy="11" r=".6"/><circle class="dot" cx="17.4" cy="12.8" r=".6"/>',
  person: '<circle cx="12" cy="8.4" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/>',
  film: '<rect x="3.4" y="5.6" width="17.2" height="12.8" rx="1.8"/><path d="M3.4 9h17.2M7.6 5.6V9M12.4 5.6V9M17.2 5.6V9"/>',
  chat: '<path d="M5 4.5h14a2.5 2.5 0 0 1 2.5 2.5v7.5a2.5 2.5 0 0 1-2.5 2.5h-8l-4.5 4V17H5a2.5 2.5 0 0 1-2.5-2.5V7A2.5 2.5 0 0 1 5 4.5Z"/><path d="M8 10.8h.01M12 10.8h.01M16 10.8h.01"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.2"/><path d="m15.2 15.2 5 5"/>',
  send: '<path d="M4.5 12h14M12.5 6l6 6-6 6"/>',
  menu: '<path d="M4 7.5h16M4 12h16M4 16.5h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};
function icon(id, cls = "ico") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", cls);
  svg.innerHTML = ICONS[id] || "";
  return svg;
}
const MENU = [["home", "Home", "home"], ["tracks", "Calendar & tracks", "calendar"], ["highlights", "Highlights", "tv"],
  ...(LIVE_ENABLED ? [["live", "Live & replays", "live"]] : []),
  ["drivers", "The grid", "wheel"], ["legends", "Legends", "star"], ["moments", "Controversies", "bubble"], ["teams", "Teams", "person"],
  ["stories", "Stories", "book", [["stories", "Hamilton vs Verstappen 2021"]]],
  ["liveries", "Liveries", "palette"], ["engines", "Engines", "gauge"],
  ["movies", "Movies", "film"],
  ...(LEARN_ENABLED ? [["learn", "Learn F1", "book"]] : []),
  ["lights", "Lights out", "play"]];

function setupAppMode() {
  const mq = matchMedia("(max-width: 1024px), (pointer: coarse)");
  const apply = () => { document.body.classList.toggle("app", mq.matches); if (!mq.matches) closeAppMenu(); };
  apply(); mq.addEventListener("change", apply);
  S.lastSub = {};

  // menu button in the header (app mode only), the brand moves to the centre
  const btn = el("button", { id: "appMenuBtn", class: "app-menu-btn", type: "button", "aria-label": "Open menu",
                             "aria-expanded": "false", "aria-controls": "appMenu", onclick: openAppMenu }, icon("menu"));
  $("#top").prepend(btn);

  // the menu: full screen on phones, a side panel on iPads
  const list = el("nav", { class: "am-list", "aria-label": "Sections" });
  const sportBtn = (sport, logo) => el("button", { type: "button", "data-sport": sport, class: sport === S.sport ? "active" : "",
    onclick: () => { closeAppMenu(); setSport(sport); } }, el("img", { class: "f1mark sport-logo", src: logo, alt: sport }));
  list.append(el("div", { class: "seg sport-switch am-sport-switch" },
    sportBtn("f1", "logos/f1.png"), sportBtn("motogp", "logos/motogp.png")));
  MENU.forEach(([tab, label, ic, children]) => {
    if (children) {
      const sub = el("div", { class: "am-submenu", hidden: "" },
        children.map(([t, l]) => el("button", { type: "button", class: "am-item am-sub-item", "data-tab": t,
          onclick: () => { closeAppMenu(); if (S.tab !== t) showTab(t); } }, el("span", {}, l))));
      const trigger = el("button", { type: "button", class: "am-item am-trigger", "data-tab": tab, "aria-expanded": "false",
        onclick: () => {
          const open = trigger.getAttribute("aria-expanded") === "true";
          trigger.setAttribute("aria-expanded", String(!open));
          sub.hidden = open;
          beep(open ? 460 : 560, 0.03); vibrate(TAP);
        } }, icon(ic), el("span", {}, label), el("span", { class: "chev" }));
      list.append(trigger, sub);
    } else {
      list.append(el("button", { type: "button", class: "am-item", "data-tab": tab,
        onclick: () => { closeAppMenu(); if (S.tab !== tab) showTab(tab); } }, icon(ic), el("span", {}, label)));
    }
  });
  list.append(el("hr", { class: "am-rule" }), el("div", { id: "accountMenu" }),
    el("button", { type: "button", class: "am-item small", onclick: () => { closeAppMenu(); openOnboarding(); } },
      icon("person"), el("span", {}, "Change team & driver")),
    el("a", { class: "am-item small", href: "https://www.youtube.com/@Formula1", target: "_blank", rel: "noopener" },
      icon("tv"), el("span", {}, "F1 on YouTube ↗")));
  const menu = el("div", { id: "appMenu", class: "app-menu", "aria-hidden": "true", onclick: (e) => { if (e.target.id === "appMenu") closeAppMenu(); } },
    el("div", { class: "am-panel", role: "dialog", "aria-modal": "true", "aria-label": "Menu" },
      el("div", { class: "am-head" },
        el("button", { class: "am-close", type: "button", "aria-label": "Close menu", onclick: closeAppMenu }, icon("close")),
        el("div", { class: "am-title" }, "8-bit F1"),
        el("div", { class: "am-avatar", id: "amAvatar" })),
      list));
  document.body.append(menu);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAppMenu(); });

  // bottom bar: the four busiest sections within thumb reach, everything else under More.
  // Each button goes back to the sub-page you last had open in that section.
  document.body.append(el("nav", { id: "appTabs", class: "app-tabs", "aria-label": "Main sections" },
    APP_TABS.map(([id, label, ic]) => el("button", { type: "button", "data-group": id, onclick: () => {
      const g = APP_GROUPS.find(x => x.id === id), tab = S.lastSub[id] || g.tabs[0];
      if (S.tab !== tab) showTab(tab); else scrollTo({ top: 0, behavior: "smooth" });
    } }, icon(ic), el("span", {}, label))),
    el("button", { type: "button", class: "at-more", "aria-haspopup": "dialog", onclick: openAppMenu }, icon("menu"), el("span", {}, "More"))));

  let ticking = false;
  addEventListener("scroll", () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { document.body.classList.toggle("scrolled", scrollY > 24); ticking = false; });
  }, { passive: true });
  setupSheetDrag();
  updateAppChrome("home");
}

function openAppMenu() {
  const m = $("#appMenu"); if (!m) return;
  const d = favDriver(), av = $("#amAvatar");
  av.innerHTML = "";
  if (d) { const c = spriteCanvas(d, 2); c.title = "Change your team and driver"; c.onclick = () => { closeAppMenu(); openOnboarding(); }; av.append(c); }
  $$(".am-item[data-tab]", m).forEach(b => b.classList.toggle("active", b.dataset.tab === S.tab));
  $$(".am-trigger", m).forEach(t => {
    const open = t.classList.contains("active") || [...t.nextElementSibling.children].some(c => c.classList.contains("active"));
    t.setAttribute("aria-expanded", String(open));
    t.nextElementSibling.hidden = !open;
  });
  m.classList.add("open"); m.setAttribute("aria-hidden", "false");
  $("#appMenuBtn").setAttribute("aria-expanded", "true");
  document.documentElement.classList.add("menu-open");
  setTimeout(() => { const a = $(".am-item.active", m) || $(".am-close", m); a && a.focus({ preventScroll: true }); }, 50);
  beep(520, 0.03); vibrate(TAP);
}
function closeAppMenu() {
  const m = $("#appMenu"); if (!m || !m.classList.contains("open")) return;
  m.classList.remove("open"); m.setAttribute("aria-hidden", "true");
  $("#appMenuBtn").setAttribute("aria-expanded", "false");
  document.documentElement.classList.remove("menu-open");
}

function updateAppChrome(name) {
  S.tab = name;
  const g = groupOf(name);
  S.lastSub = S.lastSub || {}; S.lastSub[g.id] = name;
  document.body.classList.toggle("on-home", name === "home");
  document.body.classList.toggle("on-teams", name === "teams");
  const inBar = APP_TABS.some(([id]) => id === g.id);
  $$("#appTabs button").forEach(b => {
    const on = b.dataset.group ? b.dataset.group === g.id : !inBar;
    b.classList.toggle("active", on);
    on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  });
  const sub = g.names[g.tabs.indexOf(name)] || g.label;
  $("#largeTitle").textContent = g.tabs.length > 1 ? g.label : sub;
  $("#appTitle").textContent = g.tabs.length > 1 ? sub : g.label;
  const sn = $("#subnav"); sn.innerHTML = "";
  sn.classList.toggle("hidden", g.tabs.length < 2);
  g.tabs.forEach((t, i) => sn.append(el("button", { type: "button", role: "tab", class: t === name ? "active" : "",
    "aria-selected": String(t === name), onclick: () => t !== name && showTab(t) }, g.names[i])));
}

// pop-ups: drag the sheet down from its top to close it
function setupSheetDrag() {
  const box = $("#modal .modal-box");
  let y0 = null, dy = 0;
  box.addEventListener("touchstart", (e) => {
    if (!document.body.classList.contains("app") || box.scrollTop > 0) return;
    y0 = e.touches[0].clientY; dy = 0; box.style.transition = "none";
  }, { passive: true });
  box.addEventListener("touchmove", (e) => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    if (dy > 0 && box.scrollTop <= 0) box.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  box.addEventListener("touchend", () => {
    if (y0 === null) return;
    box.style.transition = "transform .25s ease"; y0 = null;
    if (dy > 110) { box.style.transform = "translateY(100%)"; setTimeout(() => { closeModal(); box.style.transform = ""; }, 220); }
    else box.style.transform = "";
  });
}

// Home: featured carousel (next race, latest highlights, your driver, the leader)
function raceWatchLinks() {
  return el("div", { class: "race-watch-links", role: "group", "aria-label": "Watch Formula 1" },
    [["FanCode", "https://www.fancode.com/formula1"], ["F1 TV", "https://f1tv.formula1.com/"]].map(([name, href]) =>
      el("a", { href, target: "_blank", rel: "noopener", "aria-label": `Watch on ${name} (opens in a new tab)` },
        name, el("span", { "aria-hidden": "true" }, "↗"))));
}

function renderCarousel(next, last, races) {
  const box = $("#homeCarousel"); if (!box) return;
  box.innerHTML = ""; clearInterval(S.carTimer); clearInterval(S.carCd);
  const slides = [];
  const sch = S.schedule;
  const feat = next || last;
  if (feat) {
    const circ = circuitById(feat.circuit_id);
    const cd = el("div", { class: "car-cd" }, next ? countdownText(next.start) : `Winner: ${feat.winner}`);
    if (next) S.carCd = setInterval(() => { cd.textContent = countdownText(next.start); }, 1000);
    slides.push(el("div", { class: next ? "car-slide with-watch" : "car-slide" },
      el("div", { class: "car-bg" }, trackMapCanvas(feat.circuit_id, 150, 100, 4)),
      el("div", { class: "car-shade" }),
      el("div", { class: "car-copy" },
        el("div", { class: "car-kicker" }, el("span", { class: "pill" + (next ? " live" : "") }, next ? "NEXT RACE" : "LAST RACE"), ` Round ${feat.round} · ${sch.season}`),
        el("h2", { class: "car-title" }, feat.name),
        el("div", { class: "car-sub" }, `${feat.circuit_name} · ${fmtLocal(feat.start, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`),
        cd,
        next ? raceWatchLinks() : null,
        el("div", { class: "car-btns" },
          el("button", { class: "car-btn", type: "button", onclick: () => showTab("tracks") }, "Race weekend"),
          circ ? el("button", { class: "car-btn ghost", type: "button", onclick: () => openCircuit(circ) }, "Circuit") : null))));
  }
  const vids = S.hl ? S.hl.races.filter(r => r.video) : [];
  const lv = vids[vids.length - 1];
  if (lv) {
    // broadcast card: blurred glow of the video, the thumbnail on a pixel TV, the winner celebrating
    const w = lv.winner && S.drivers.find(x => x.name === lv.winner);
    const [wc] = teamColors(w ? w.team : "");
    let winner = null;
    if (w) {
      const pal = driverPalette(w);
      const [c, g] = makeCanvas(24, 30, 4, "hl-win-sprite");
      Anim.add(c, (f) => { g.clearRect(0, 0, c.width, c.height); if (f % 360 < 200) drawCelebrating(g, 2, 2, 4, pal, w.id, f % 360, f); else drawDriver(g, 2, 2, 4, pal, "idle", f); });
      winner = el("div", { class: "hl-win", style: `--c:${wc}` }, c,
        el("div", {}, el("small", {}, "WINNER"), el("b", {}, lv.winner), lv.pole ? el("span", {}, `Pole · ${lv.pole}`) : el("span", {}, w.team)));
    }
    const circ = circuitById(lv.circuit_id);
    slides.push(el("div", { class: "car-slide hl", style: `--c:${wc}` },
      el("div", { class: "car-bg hl-amb" }, wideThumb(lv.video, true)),
      el("div", { class: "hl-tv", role: "button", tabindex: "0", "aria-label": `Watch ${lv.name} highlights`, onclick: () => playHighlight(lv) },
        el("div", { class: "hl-tv-screen" }, wideThumb(lv.video), el("i", { class: "scan" }),
          el("span", { class: "hl-tv-play" }, el("i", { class: "tri" }))),
        el("span", { class: "hl-tv-tag" }, `R${String(lv.round).padStart(2, "0")}`),
        el("span", { class: "hl-tv-yt" }, "YouTube ↗")),
      el("div", { class: "car-shade" }),
      el("div", { class: "car-copy" },
        el("div", { class: "car-kicker" }, el("span", { class: "pill live-red" }, "RACE HIGHLIGHTS"),
          ` ${fmtLocal(lv.start, { day: "numeric", month: "short" })}`),
        el("h2", { class: "car-title" }, lv.name),
        winner || el("div", { class: "car-sub" }, lv.circuit_name),
        el("div", { class: "car-btns" },
          el("button", { class: "car-btn", type: "button", onclick: () => playHighlight(lv) }, el("i", { class: "tri" }), "Watch"),
          circ ? el("button", { class: "car-btn ghost", type: "button", onclick: () => openCircuit(circ) }, "Circuit") : null))));
  }
  const driverSlide = (d, kicker, line) => {
    const pal = driverPalette(d), [c1] = teamColors(d.team);
    const [c, g] = makeCanvas(32, 30, 8, "car-sprite");
    let since = Anim.frame;
    Anim.add(c, (f) => { g.clearRect(0, 0, c.width, c.height); if ((f - since) % 400 < 170) drawCelebrating(g, 6, 2, 8, pal, d.id, (f - since) % 400, f); else drawDriver(g, 6, 2, 8, pal, "idle", f); });
    return el("div", { class: "car-slide driver", style: `--c:${c1}` },
      el("div", { class: "car-bg bands" }, el("span", { class: "car-num" }, d.number ? String(d.number) : (d.code || "")), c),
      el("div", { class: "car-shade" }),
      el("div", { class: "car-copy" },
        el("div", { class: "car-kicker" }, el("span", { class: "pill" }, kicker), ` ${d.team}`),
        el("h2", { class: "car-title" }, d.name),
        el("div", { class: "car-sub" }, line),
        el("div", { class: "car-btns" }, el("button", { class: "car-btn", type: "button", onclick: () => openDriver(d) }, "Driver card"))));
  };
  const st = S.latest;
  const me = favDriver();
  if (me) {
    const r = st && st.drivers.find(x => x.id === me.id);
    slides.push(driverSlide(me, "YOUR DRIVER", r ? `P${r.pos} · ${fmt(r.points)} points in ${st.year}` : `${me.stats["Race wins"]} career wins`));
  }
  const lead = st && st.drivers[0] && S.byId[st.drivers[0].id];
  if (lead && (!me || lead.id !== me.id)) slides.push(driverSlide(lead, "LEADER", `${fmt(st.drivers[0].points)} points after round ${st.races_run}`));
  if (!slides.length) return;

  const track = el("div", { class: "car-track" }, slides);
  const dots = el("div", { class: "car-dots" }, slides.map((_, i) => el("button", { type: "button", "aria-label": `Slide ${i + 1}`,
    onclick: () => go(i) })));
  const go = (i) => track.scrollTo({ left: slides[i].offsetLeft - track.offsetLeft - (track.clientWidth - slides[i].clientWidth) / 2, behavior: "smooth" });
  const current = () => Math.round(track.scrollLeft / Math.max(1, slides[0].clientWidth + 10));
  const mark = () => [...dots.children].forEach((d, i) => d.classList.toggle("on", i === Math.min(slides.length - 1, current())));
  track.addEventListener("scroll", () => requestAnimationFrame(mark), { passive: true });
  let paused = false;
  ["touchstart", "pointerdown"].forEach(ev => track.addEventListener(ev, () => { paused = true; clearTimeout(S.carResume); S.carResume = setTimeout(() => paused = false, 8000); }, { passive: true }));
  S.carTimer = setInterval(() => {
    if (paused || !document.body.classList.contains("app") || S.tab !== "home" || document.hidden) return;
    go((current() + 1) % slides.length);
  }, 6000);
  box.append(track, dots);
  mark();
}

// ---------------------------------------------------------------- HOME (streaming style)

// a horizontal, scrollable row of cards with a title and arrow buttons
function rail(id, title, sub, items, more) {
  const box = $(id); if (!box) return;
  box.innerHTML = "";
  box.classList.toggle("hidden", !items.length);
  if (!items.length) return;
  const track = el("div", { class: "rail-track" }, items);
  const nav = (dir) => el("button", { class: "rail-nav " + (dir < 0 ? "prev" : "next"), type: "button", "aria-label": dir < 0 ? "Scroll left" : "Scroll right",
    onclick: () => track.scrollBy({ left: dir * track.clientWidth * 0.8, behavior: "smooth" }) }, dir < 0 ? "‹" : "›");
  box.append(
    el("div", { class: "rail-head" + (more ? " linked" : ""), onclick: (e) => { if (more && document.body.classList.contains("app") && !e.target.closest(".rail-more")) more[1](); } },
       el("h2", { class: "rail-title" }, title), sub ? el("span", { class: "rail-sub" }, sub) : null,
       more ? el("button", { class: "rail-more", type: "button", onclick: more[1] }, more[0] + " ›") : null),
    el("div", { class: "rail-body" }, nav(-1), track, nav(1)));
}

// F1 (Formula One Management) blocks its highlights from being embedded on other sites,
// so every "watch" opens the video on YouTube in a new tab.
function openVideo(v) { window.open(`https://www.youtube.com/watch?v=${v.id}`, "_blank", "noopener"); }
function playHighlight(r) { if (r.video) { beep(880); vibrate(TAP); openVideo(r.video); } }

const shortGP = (n) => n.replace(" Grand Prix", " GP");
function wideThumb(v, small = false) {
  if (small) return el("img", { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: "", loading: "lazy", decoding: "async" });
  const img = el("img", { src: `https://i.ytimg.com/vi/${v.id}/maxresdefault.jpg`, alt: "", loading: "lazy", decoding: "async" });
  const fallback = () => { img.onerror = img.onload = null; img.src = `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`; img.classList.add("lb"); };
  img.onerror = fallback;
  img.onload = () => { if (img.naturalWidth < 400) fallback(); };     // placeholder for "no maxres"
  return img;
}

// Source credit for a provided podium photo (webui/static/podium/finale-<year>.jpg).
const PODIUM_PHOTO_SOURCE = {
  2026: { label: "The Independent", url: "https://static.independent.co.uk/2026/11/05/09/807daddcf7ff212ac7f1ad1446646d85Y29udGVudHNlYXJjaGFwaSwxNzkzODM4NDgy-2.86364996.jpg" },
};

// A blurred, scaled-up duplicate of a photo behind the sharp one, so the sharp image
// can sit inset from the top (room for the mobile ask bar, see style.css) without the
// gap above it being flat black - it reads as an ambient glow in the photo's own colour.
function ambientBg(src) {
  return el("div", { class: "hero-art-bg", style: `background-image:url("${src}")` });
}

function buildChampionSlide(standings, races, sch) {
  const slide = el("div", { class: "hero-slide" });
  const champD = standings.drivers.find(r => r.champion) || standings.drivers[0];
  const champT = standings.teams && standings.teams.find(r => r.champion);
  const top3 = standings.drivers.slice(0, 3);
  const art = el("div", { class: "hero-art podium-art" });
  const buildStage = () => {
    art.replaceChildren(el("div", { class: "podium-stage" },
      [[top3[1], 2], [top3[0], 1], [top3[2], 3]].map(([r, pos]) => !r ? null : el("div", { class: `podium-stand pos-${pos}` },
        driverPhoto(r.id, r.name, teamColors(r.team)[0]),
        el("div", { class: "podium-stand-label" }, el("b", {}, r.name), el("span", {}, `${fmt(r.points)} pts`)),
        el("div", { class: "podium-block" }, String(pos))))));
    const credit = $(".podium-credit", slide);
    if (credit) credit.textContent = "Driver photos: Wikipedia contributors";
  };
  // a provided season photo (webui/static/podium/finale-<year>.jpg) wins; else the per-driver stage.
  const photo = new Image();
  photo.onload = () => {
    art.replaceChildren(ambientBg(photo.src), photo);
    const source = PODIUM_PHOTO_SOURCE[sch.season];
    // appended to the slide (after hero-fade), not art, so it paints above the fade overlay
    if (source) slide.append(el("a", { class: "podium-photo-credit", href: source.url, target: "_blank", rel: "noopener" }, `Photo: ${source.label}`));
  };
  photo.onerror = buildStage;
  photo.alt = `${sch.season} championship podium`; photo.className = "podium-photo-full";
  photo.src = `podium/finale-${sch.season}.jpg`;
  slide.append(
    art,
    el("div", { class: "hero-fade" }),
    el("div", { class: "hero-copy" },
      el("div", { class: "hero-kicker" }, el("span", { class: "pill" }, "SEASON COMPLETE"), `${races.length} races · ${sch.season}`),
      el("h1", { class: "hero-title" }, champD.name),
      el("p", { class: "hero-meta" }, `${sch.season} World Champion · ${champD.team}`, el("br"),
        champT ? `${champT.name} won the Constructors’ Championship` : null),
      el("p", { class: "small podium-credit" }),
      (() => {
        const surname = champD.name.split(" ").pop().toLowerCase();
        const match = (S.news && S.news.items || []).find(i => i.title.toLowerCase().includes(surname));
        const champDriver = S.byId[champD.id];
        if (!match || !champDriver) return null;
        return el("a", { class: "champ-news", href: match.link, target: "_blank", rel: "noopener" },
          spriteCanvas(champDriver, 2),
          el("div", {}, el("span", { class: "pill" }, match.source), el("p", { class: "champ-news-title" }, match.title)));
      })(),
      el("div", { class: "hero-btns" },
        el("button", { class: "btn-play", type: "button", onclick: () => showTab("drivers") }, "See the full grid"),
        el("button", { class: "btn-sec", type: "button", onclick: () => showTab("tracks") }, "Next season's calendar"))));
  return slide;
}

function buildRaceSlide(feat, next, races, sch) {
  const circ = circuitById(feat.circuit_id);
  const vids = S.hl ? S.hl.races.filter(r => r.video) : [];
  const latestVid = vids[vids.length - 1];
  let status;
  clearInterval(S.dashTimer);
  if (next && !next.time_known) {
    // no session times published yet: a precise H/M/S countdown to a placeholder
    // timestamp would be misleading, so just show the day count like the day it opens.
    const days = daysUntil(next.start);
    status = el("div", { class: "hero-cd" }, el("small", {}, "LIGHTS OUT IN"), el("div", { class: "countdown" }, `${days} DAYS`));
  } else if (next) {
    const cd = el("div", { class: "countdown" }, countdownText(next.start));
    S.dashTimer = setInterval(() => { cd.textContent = countdownText(next.start); }, 1000);
    status = el("div", { class: "hero-cd" }, el("small", {}, "LIGHTS OUT IN"), cd);
  } else status = el("div", { class: "hero-cd" }, el("small", {}, "WINNER"), el("b", {}, feat.winner));
  return el("div", { class: "hero-slide" },
    el("div", { class: "hero-art" }, trackMapCanvas(feat.circuit_id, 150, 100, 4)),
    el("div", { class: "hero-fade" }),
    el("div", { class: "hero-copy" },
      el("div", { class: "hero-kicker" }, el("span", { class: "pill" + (next ? " live" : "") }, next ? "NEXT RACE" : "LAST RACE"),
         `Round ${feat.round} of ${races.length} · ${sch.season}`),
      el("h1", { class: "hero-title" }, feat.name),
      el("p", { class: "hero-meta" }, `${feat.circuit_name} · ${feat.locality}, ${feat.country}`, el("br"),
         fmtLocal(feat.start, feat.time_known
           ? { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }
           : { weekday: "long", day: "numeric", month: "long" })),
      status,
      next ? raceWatchLinks() : null,
      el("div", { class: "hero-btns" },
        latestVid ? el("button", { class: "btn-play", type: "button", onclick: () => playHighlight(latestVid) },
          el("i", { class: "tri" }), `Watch ${shortGP(latestVid.name)} highlights ↗`) : null,
        LIVE_ENABLED ? el("button", { class: "btn-sec" + (sessionOnNow() ? " live" : ""), type: "button", onclick: () => showTab("live") },
          sessionOnNow() ? "● Live timing" : "Replay last race") : null,
        el("button", { class: "btn-sec", type: "button", onclick: () => showTab("tracks") }, "Race weekend"),
        circ ? el("button", { class: "btn-sec", type: "button", onclick: () => openCircuit(circ) }, "Circuit info") : null)));
}

// News slides use the publisher's own RSS enclosure image (meant for downstream
// display like this) or a plain icon when none is given; we never copy article text.
function buildNewsSlide(item) {
  let art;
  if (item.image) {
    const img = new Image();
    img.src = item.image; img.alt = ""; img.loading = "lazy"; img.className = "track-map news-photo";
    art = [ambientBg(item.image), img];
  } else {
    art = el("div", { class: "news-art-fallback" }, icon("book", "ico news-ico"));
  }
  return el("div", { class: "hero-slide" },
    el("div", { class: "hero-art" }, art),
    el("div", { class: "hero-fade" }),
    el("div", { class: "hero-copy" },
      el("div", { class: "hero-kicker" }, el("span", { class: "pill" }, "F1 NEWS"), item.source),
      el("h1", { class: "hero-title news-title" }, item.title),
      el("p", { class: "hero-meta" }, item.summary),
      el("div", { class: "hero-btns" },
        el("a", { class: "btn-play", href: item.link, target: "_blank", rel: "noopener" }, `Read on ${item.source} ↗`))));
}

// 2027's calendar is now official (FIA World Motor Sport Council approval, F1.com):
// round 1 is Bahrain (a Sprint weekend), 14 March. Session times aren't published
// yet, so we only show a day count.
const NEXT_SEASON_OPENER = {
  season: 2027, name: "Bahrain Grand Prix", circuit_id: "bahrain",
  circuit_name: "Bahrain International Circuit", locality: "Sakhir", country: "Bahrain",
  date: "2027-03-14", source: "https://www.formula1.com/en/latest/article/formula-1-reveals-calendar-for-2027-season-with-10-sprint-events.5J8ePLyjRuMyWEIDNUKgY4",
};

function buildNextSeasonSlide() {
  const o = NEXT_SEASON_OPENER;
  const raceDate = new Date(`${o.date}T12:00:00Z`);
  // Calendar-day difference (UTC midnight to UTC midnight), not a fractional/noon-anchored
  // one - otherwise the displayed count flips a day earlier or later depending on what
  // time of day "now" happens to be, instead of changing once at the date boundary.
  const now = new Date();
  const todayUTC = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const raceUTC = Date.UTC(raceDate.getUTCFullYear(), raceDate.getUTCMonth(), raceDate.getUTCDate());
  const days = Math.max(0, Math.round((raceUTC - todayUTC) / 86400000));
  return el("div", { class: "hero-slide" },
    el("div", { class: "hero-art" }, trackMapCanvas(o.circuit_id, 150, 100, 4)),
    el("div", { class: "hero-fade" }),
    el("div", { class: "hero-copy" },
      el("div", { class: "hero-kicker" }, el("span", { class: "pill live" }, "NEXT SEASON"), `Round 1 · ${o.season}`),
      el("h1", { class: "hero-title" }, o.name),
      el("p", { class: "hero-meta" }, `${o.circuit_name} · ${o.locality}, ${o.country}`, el("br"),
        new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(raceDate)),
      el("div", { class: "hero-cd" }, el("small", {}, "LIGHTS OUT IN"), el("div", { class: "countdown" }, `${days} DAYS`)),
      el("p", { class: "small podium-credit" }, el("a", { href: o.source, target: "_blank", rel: "noopener" }, "Official 2027 calendar · Formula1.com ↗")),
      el("div", { class: "hero-btns" },
        el("button", { class: "btn-sec", type: "button", onclick: () => showTab("tracks") }, "Full calendar"))));
}

function renderHero(next, last, races, standings) {
  const box = $("#homeHero"); if (!box) return;
  box.innerHTML = ""; clearInterval(S.heroTimer);
  const sch = S.schedule;
  const feat = next || last;
  const champion = !next && standings && standings.year === sch.season && standings.drivers && standings.drivers.length >= 3;
  // once the live schedule itself has rolled over to the new season, the race slide
  // below already covers it - this hardcoded placeholder is only for the gap before
  // that (an old, now-finished season with no next-season data to show yet).
  const slides = sch.season < NEXT_SEASON_OPENER.season ? [buildNextSeasonSlide()] : [];
  if (champion) slides.push(buildChampionSlide(standings, races, sch));
  if (feat) slides.push(buildRaceSlide(feat, next, races, sch));
  const newsItems = S.news && S.news.items ? S.news.items : [];
  // prefer headlines with a photo (most RaceFans items have none) so the carousel isn't mostly icon slides
  [...newsItems.filter(i => i.image), ...newsItems.filter(i => !i.image)].slice(0, 4).forEach(item => slides.push(buildNewsSlide(item)));
  if (!slides.length) {
    box.append(el("div", { class: "hero-slide" }, el("div", { class: "hero-copy" }, el("h1", { class: "hero-title" }, "8-bit F1 World"),
      el("p", { class: "hero-meta" }, "Standings, circuits, drivers and highlights since 1950."))));
    return;
  }
  const track = el("div", { class: "hero-track" }, slides);
  box.append(track);
  if (slides.length < 2) return;   // no carousel chrome needed for a single slide
  const go = (i) => track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" });
  const current = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  const dots = el("div", { class: "hero-dots" }, slides.map((_, i) => el("button", { type: "button", "aria-label": `Slide ${i + 1}`,
    onclick: () => go(i) })));
  const mark = () => [...dots.children].forEach((d, i) => d.classList.toggle("on", i === Math.min(slides.length - 1, current())));
  track.addEventListener("scroll", () => requestAnimationFrame(mark), { passive: true });
  let paused = false;
  ["touchstart", "pointerdown"].forEach(ev => track.addEventListener(ev, () => { paused = true; clearTimeout(S.heroResume); S.heroResume = setTimeout(() => paused = false, 8000); }, { passive: true }));
  S.heroTimer = setInterval(() => {
    if (paused || S.tab !== "home" || document.hidden) return;
    go((current() + 1) % slides.length);
  }, 7000);
  box.append(
    el("button", { class: "hero-arrow prev", type: "button", "aria-label": "Previous slide", onclick: () => go((current() - 1 + slides.length) % slides.length) }, "‹"),
    el("button", { class: "hero-arrow next", type: "button", "aria-label": "Next slide", onclick: () => go((current() + 1) % slides.length) }, "›"),
    dots);
  mark();
}

function renderDashboard() {
  if (!$("#homeHero")) return;
  const sch = S.schedule, races = (sch && sch.races) || [];
  const next = races.find(r => r.round === (sch && sch.next_round));
  const done = races.filter(r => r.winner);
  const last = done[done.length - 1];
  renderHero(next, last, races, S.standings);
  renderCarousel(next, last, races);

  // last race panel
  const lb = $("#dashLast"); lb.innerHTML = "";
  lb.append(el("h2", { class: "panel-title" }, "Last race"));
  if (last) {
    const w = S.drivers.find(x => x.name === last.winner);
    const vid = S.hl && S.hl.season === sch.season && S.hl.races.find(r => r.round === last.round && r.video);
    lb.append(
      el("div", { class: "dash-last-name" }, shortGP(last.name)),
      el("div", { class: "small" }, `Round ${last.round} · ${last.locality} · ${fmtLocal(last.start, { day: "numeric", month: "short" })}`),
      el("div", { class: "dash-winner", style: `--c:${teamColors(w ? w.team : "")[0]}`, onclick: () => w && openDriver(w) },
        w ? spriteCanvas(w, 3) : null,
        el("div", {}, el("small", {}, "WINNER"), el("b", {}, last.winner), w ? el("span", { class: "small" }, w.team) : null)),
      el("button", { class: "hi-btn", onclick: () => vid ? playHighlight(vid) : showTab("highlights") }, "▶ Watch highlights ↗"));
  } else lb.append(el("p", { class: "small" }, "No races run yet this season."));

  // Top 10 in the championship
  const st = S.latest;
  rail("#railTop10", "Top 10 in the championship", st ? `${st.year} · after round ${st.races_run}` : "",
    ((st && st.drivers) || []).slice(0, 10).map(r => {
      const d = S.byId[r.id];
      return el("button", { class: "top10", type: "button", style: `--c:${teamColors(r.team)[0]}`, onclick: () => d && openDriver(d) },
        el("span", { class: "top10-num" }, r.pos),
        el("div", { class: "top10-card" }, d ? spriteCanvas(d, 5, "top10-sprite") : null,
          el("div", { class: "top10-info" }, el("b", {}, r.name), el("small", {}, `${fmt(r.points)} pts · ${r.team}`))));
    }), ["The grid", () => showTab("drivers")]);

  // highlights
  const vids = S.hl ? S.hl.races.filter(r => r.video).reverse() : [];
  rail("#railHighlights", "Race highlights", S.hl ? `${S.hl.season} season` : "",
    vids.map(r => el("button", { class: "vid-card", type: "button", onclick: () => playHighlight(r) },
      el("div", { class: "vid-thumb" }, wideThumb(r.video, true),
        el("span", { class: "vid-play" }, el("i", { class: "tri" })), el("span", { class: "vid-round" }, `R${r.round}`)),
      el("div", { class: "vid-info" }, el("b", {}, shortGP(r.name)), el("small", {}, r.winner ? `Winner: ${r.winner}` : r.circuit_name)))),
    ["All highlights", () => showTab("highlights")]);

  // the season's circuits as 3D islands, next race first
  const order = next ? [...races.filter(r => r.round >= next.round), ...races.filter(r => r.round < next.round)] : races;
  rail("#railCircuits", "This season's circuits", "Every track as an 8-bit island",
    order.map(r => {
      const c = circuitById(r.circuit_id);
      const shape = S.trackShapes[r.circuit_id];
      return el("button", { class: "trk-card" + (next && r.round === next.round ? " is-next" : "") + (r.winner ? " done" : ""), type: "button",
                            onclick: () => c && openCircuit(c) },
        shape ? trackThumb(r.circuit_id, shape, 90, 60, 3) : el("div", { class: "track-missing" }, el("b", {}, "LAYOUT COMING")),
        el("div", { class: "trk-info" }, el("span", { class: "trk-round" }, String(r.round).padStart(2, "0")),
          el("b", {}, shortGP(r.name)),
          el("small", {}, r.winner ? `🏆 ${r.winner}` : (next && r.round === next.round ? "Next race · " : "") + fmtLocal(r.start, { day: "numeric", month: "short" }))));
    }), ["Calendar", () => showTab("tracks")]);

  // legends
  rail("#railLegends", "Legends", "The greatest of all time",
    (typeof LEGENDS !== "undefined" ? LEGENDS : []).slice(0, 12).map(L => { try { return legendCard(L); } catch (e) { return null; } }).filter(Boolean),
    ["All legends", () => showTab("legends")]);

  // explore tiles
  const tiles = [["drivers", "☺", "The grid", "Every driver since 1950", "#7a1010"], ["liveries", "◆", "Liveries", "Famous paint jobs", "#14507a"],
                 ["engines", "♪", "Engines", "Hear V8s, V10s and turbos", "#5a3a10"], ["moments", "!", "Controversies", "Moments that split the paddock", "#4a145a"],
                 ["lights", "●", "Lights out", "Test your reactions", "#8a0a0a"], ["tracks", "▦", "Circuit library", "Every track since 1950", "#145a2a"]];
  const ex = $("#railExplore"); ex.innerHTML = "";
  ex.append(el("div", { class: "rail-head" }, el("h2", { class: "rail-title" }, "Explore")),
    el("div", { class: "tiles" }, tiles.map(([tab, ico, name, sub, c]) =>
      el("button", { class: "tile", type: "button", style: `--t1:${c}`, onclick: () => showTab(tab) },
        el("i", {}, ico), el("b", {}, name), el("small", {}, sub)))));
}

// ---------------------------------------------------------------- LIVE & REPLAYS (OpenF1)
// A snapshot of the race every few seconds (of race time): order, gaps, tyres, pits, flags and
// each car's recent x/y, which is interpolated so the cars glide around the island.

const LIVE = { info: null, fit: null, t: 0, playing: true, speed: 10, timer: null, samples: {}, snap: null, nextFetch: 0, fetching: false, key: null };
const TYRE = { SOFT: ["S", "#ff3b30"], MEDIUM: ["M", "#ffd60a"], HARD: ["H", "#f2f2f7"], INTERMEDIATE: ["I", "#30d158"], WET: ["W", "#0a84ff"] };
const STATUS = { GREEN: ["Green flag", "#30d158"], SC: ["Safety car", "#ffd60a"], VSC: ["Virtual safety car", "#ffd60a"], RED: ["Red flag", "#ff3b30"], CHEQUERED: ["Chequered flag", "#f2f2f7"] };

function sessionOnNow() {                       // from our calendar: a session in progress right now
  const sch = S.schedule, now = Date.now();
  return !!(sch && sch.races.some(r => [...(r.sessions || []), { start: r.start }].some(x => {
    const a = Date.parse(x.start); return a && now >= a - 5 * 60e3 && now <= a + 2.2 * 3600e3;
  })));
}

function stopLive() { clearInterval(LIVE.timer); LIVE.timer = null; }

async function startLive(sessionKey) {
  const box = $("#liveBody"); if (!box) return;
  stopLive();
  if (!LIVE.info || (sessionKey && LIVE.info.session_key !== sessionKey)) {
    box.innerHTML = ""; box.append(el("div", { class: "live-loading" }, loadingCar(), el("span", {}, "Loading the session...")));
    let info;
    const q = sessionKey ? `?session_key=${sessionKey}` : (params.get("source") === "f1" ? "?source=f1" : "");   // ?source=f1: force F1's feed (testing)
    try { info = await api("/api/live/session" + q); } catch (e) { info = { error: "server unavailable" }; }
    if (info.error) { box.innerHTML = ""; box.append(el("div", { class: "live-empty" }, el("b", {}, "Live data unavailable"), el("span", {}, info.error))); return; }
    LIVE.info = info; LIVE.samples = {}; LIVE.snap = null; LIVE.fit = null; LIVE.nextFetch = 0;
    LIVE.mode = info.live && info.realtime ? "live" : "replay";
    LIVE.t = LIVE.mode === "live" ? Date.now() : Date.parse(info.start + "Z");
    LIVE.every = info.source === "f1" ? 2000 : 5000;            // F1's feed via the relay: every 2 s
    LIVE.playing = true;
    renderLiveShell();
    const shape = info.circuit_id && S.trackShapes[info.circuit_id];
    if (shape && info.source !== "f1") api(`/api/live/trace?session_key=${info.session_key}`).then(tr => {
      const L = islandLayer(info.circuit_id, shape, 300, 200);
      LIVE.fit = fitLocations(tr.points, L);
    }).catch(() => {});
  }
  LIVE.timer = setInterval(liveTick, 250);
  liveTick();
}

function liveTick() {
  const I = LIVE.info; if (!I) return;
  const end = Date.parse(I.finish + "Z");
  if (LIVE.mode === "live") LIVE.t = Date.now();
  else if (LIVE.playing) LIVE.t = Math.min(end, LIVE.t + 250 * LIVE.speed);
  if (LIVE.t >= end && LIVE.mode !== "live") LIVE.playing = false;
  const every = LIVE.mode === "live" ? (LIVE.every || 5000) : Math.max(5000, LIVE.speed * 1000);   // about one request per second
  if (!LIVE.fetching && LIVE.t >= LIVE.nextFetch) fetchSnapshot(every);
  const clock = $("#liveClock");
  if (clock) clock.textContent = new Date(LIVE.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

async function fetchSnapshot(every) {
  const I = LIVE.info;
  LIVE.fetching = true;
  const w = Math.min(15, Math.max(6, Math.round(every / 1000)));
  const at = Math.floor(LIVE.t / 5000) * 5000;
  const q = LIVE.mode === "live" ? "" : `&t=${new Date(at).toISOString().slice(0, 19)}`;
  try {
    const snap = await api(`/api/live/state?session_key=${I.session_key}${q}&w=${w}`);
    if (!snap.error && LIVE.info === I) {
      const t0 = Date.parse(snap.t + "Z") - (snap.window || 0) * 1000;
      for (const [n, arr] of Object.entries(snap.loc || {})) {
        const list = (LIVE.samples[n] = LIVE.samples[n] || []);
        for (const [ms, x, y] of arr) list.push([t0 + ms, x, y]);
        list.sort((a, b) => a[0] - b[0]);
        const cut = LIVE.t - 30000; while (list.length > 2 && list[0][0] < cut) list.shift();
      }
      LIVE.snap = snap; LIVE.lag = (snap.window || 6) * 1000;
      renderLiveData();
    }
  } catch (e) {}
  LIVE.nextFetch = LIVE.t + every; LIVE.fetching = false;
}

function liveCars() {
  const I = LIVE.info, snap = LIVE.snap; if (!I || !snap) return [];
  const rt = LIVE.t - (LIVE.lag || 6000);                  // positions trail the tower by the sample window
  const pos = Object.fromEntries((snap.cars || []).map(c => [String(c.n), c.pos]));
  const fav = S.fav && S.fav.driver;
  const out = [];
  for (const [n, list] of Object.entries(LIVE.samples)) {
    if (!list.length) continue;
    let i = list.findIndex(s => s[0] > rt);
    let x, y;
    if (i <= 0) [, x, y] = list[i === 0 ? 0 : list.length - 1];
    else { const a = list[i - 1], b = list[i], r = (rt - a[0]) / Math.max(1, b[0] - a[0]); x = a[1] + (b[1] - a[1]) * r; y = a[2] + (b[2] - a[2]) * r; }
    const d = I.drivers[n] || {};
    out.push({ x, y, colour: d.colour, code: d.code, tag: pos[n] === 1 || (fav && d.id === fav), pos: pos[n] || 99 });
  }
  return out.sort((a, b) => b.pos - a.pos);                // leader drawn last, on top
}

function renderLiveShell() {
  const I = LIVE.info, box = $("#liveBody");
  box.innerHTML = "";
  const shape = I.circuit_id && S.trackShapes[I.circuit_id];
  let map;
  if (shape) {
    const [c, g] = makeCanvas(150, 100, 4, "track-map live-map");
    Anim.add(c, (f) => drawTrackMap(g, I.circuit_id, shape, 150, 100, 4, f, { car: false, cars: liveCars(), fit: LIVE.fit }));
    map = c;
  } else map = el("div", { class: "track-missing" }, el("b", {}, "NO MAP"));
  const lapMax = Math.max(1, I.laps || 1);
  const scrub = el("input", { type: "range", min: 1, max: lapMax, value: 1, class: "live-scrub", "aria-label": "Jump to lap",
    oninput: (e) => { $("#liveScrubLap").textContent = `Lap ${e.target.value}`; },
    onchange: (e) => {
      const ls = (I.lap_starts || []).find(x => x[0] === +e.target.value);
      if (ls) { LIVE.t = Date.parse(ls[1]); LIVE.samples = {}; LIVE.nextFetch = 0; }
    } });
  const play = el("button", { class: "live-btn", type: "button", onclick: () => { LIVE.playing = !LIVE.playing; play.textContent = LIVE.playing ? "❚❚ Pause" : "▶ Play"; } }, "❚❚ Pause");
  const speeds = el("div", { class: "seg live-speed" }, [1, 10, 30, 60].map(v => el("button", { type: "button", class: v === LIVE.speed ? "active" : "",
    onclick: (e) => { LIVE.speed = v; LIVE.nextFetch = 0; $$(".live-speed button").forEach(b => b.classList.toggle("active", b === e.target)); } }, `${v}×`)));
  const pick = el("select", { class: "live-pick", "aria-label": "Choose a race", onchange: (e) => { LIVE.info = null; startLive(+e.target.value); } },
    (I.recent || []).map(r => el("option", { value: r.session_key, selected: r.session_key === I.session_key ? "" : undefined }, `${r.location} · ${r.date}`)));
  box.append(
    el("div", { class: "live-head" },
      el("span", { class: "pill" + (LIVE.mode === "live" ? " live" : "") }, LIVE.mode === "live" ? "LIVE" : "REPLAY"),
      el("div", { class: "live-title" }, el("b", {}, `${I.location} ${I.year}`), el("span", {}, `${I.name} · ${I.circuit}`)),
      el("div", { class: "live-weather", id: "liveWeather" }),
      el("div", { class: "live-lap", id: "liveLap" }, "Lap –"),
      el("div", { class: "live-status", id: "liveStatus" }),
      el("div", { class: "live-clock", id: "liveClock" })),
    el("div", { class: "live-grid" },
      el("div", { class: "live-map-wrap" }, map,
        I.source === "f1" ? el("p", { class: "small" }, "Live timing from F1. Car positions aren't in F1's free feed; you'll see the cars move in replays.") : null,
        LIVE.mode === "live" ? null : el("div", { class: "live-controls" }, play, speeds,
          el("div", { class: "live-scrub-wrap" }, scrub, el("span", { id: "liveScrubLap" }, "Lap 1")), pick)),
      el("div", { class: "live-tower", id: "liveTower" }, el("p", { class: "small" }, "Waiting for timing..."))),
    el("div", { class: "live-rc" }, el("h3", {}, "Race control"), el("div", { id: "liveRC", class: "live-rc-list" })),
    I.live && !I.realtime && I.source !== "f1" ? el("p", { class: "small live-note" }, "A session is on now. Real-time data needs an OpenF1 subscription (set OPENF1_API_KEY); until then it appears here shortly after the session.") : null);
}

function renderLiveData() {
  const I = LIVE.info, snap = LIVE.snap; if (!I || !snap) return;
  $("#liveLap").textContent = snap.lap ? `Lap ${snap.lap}/${snap.laps || I.laps || "?"}` : (snap.clock ? snap.clock : "Lap –");
  const wx = $("#liveWeather");
  if (wx) wx.textContent = snap.weather ? `Air ${Math.round(snap.weather.air)}° · Track ${Math.round(snap.weather.track)}°${snap.weather.rain ? " · Rain" : ""}` : "";
  const [label, col] = STATUS[snap.status] || STATUS.GREEN;
  const st = $("#liveStatus"); st.textContent = label; st.style.setProperty("--c", col);
  const sc = $(".live-scrub"); if (sc && document.activeElement !== sc) { sc.value = Math.max(1, snap.lap); $("#liveScrubLap").textContent = `Lap ${Math.max(1, snap.lap)}`; }
  const fav = S.fav && S.fav.driver;
  const tower = $("#liveTower"); tower.innerHTML = "";
  tower.append(el("div", { class: "lt-row lt-head" }, el("span", {}, "P"), el("span"), el("span", {}, "Driver"), el("span", {}, "Gap"), el("span", {}, "Tyre"), el("span", {}, "Pit")));
  for (const c of snap.cars) {
    const d = I.drivers[String(c.n)] || {}, me = S.byId[d.id];
    const raceLike = /race/i.test(I.type || "") || /^sprint$/i.test(I.name || "");   // gaps in races, best laps otherwise
    const gap = c.out ? "OUT" : c.pit ? "PIT"
      : c.pos === 1 && (raceLike || !c.best) ? (snap.status === "CHEQUERED" ? "Winner" : "Leader")
      : raceLike ? (typeof c.gap === "number" ? `+${c.gap.toFixed(3)}` : (c.gap || "–")) : (c.best || "–");
    const [ty, tc] = TYRE[c.tyre] || ["–", "#8e8e93"];
    tower.append(el("div", { class: "lt-row" + (fav && d.id === fav ? " fav" : ""), style: `--c:${d.colour || "#888"}`,
                             onclick: () => me && openDriver(me), title: d.name || "" },
      el("span", { class: "lt-pos" }, c.pos), el("span", { class: "lt-bar" }),
      el("span", { class: "lt-name" }, el("b", {}, d.code || c.n), el("small", {}, d.team || "")),
      el("span", { class: "lt-gap" }, gap),
      el("span", { class: "lt-tyre", style: `--t:${tc}` }, el("i", {}, ty), c.age != null ? el("small", {}, c.age) : null),
      el("span", { class: "lt-pit" }, c.pits || "")));
  }
  const rc = $("#liveRC"); rc.innerHTML = "";
  for (const m of snap.messages || []) rc.append(el("div", { class: "rc-row" + (m.flag ? " flag-" + String(m.flag).toLowerCase() : "") },
    el("span", { class: "rc-lap" }, m.lap ? `L${m.lap}` : ""), el("span", {}, m.msg)));
}

// ---------------------------------------------------------------- TRACKS & CALENDAR

const fmtLocal = (iso, opts) => new Date(iso).toLocaleString(undefined, opts);
const yearSpans = (ys) => {
  const out = [];
  for (const y of ys) { const l = out[out.length - 1]; if (l && l[1] === y - 1) l[1] = y; else out.push([y, y]); }
  return out.map(([a, b]) => a === b ? `${a}` : `${a}–${b}`).join(", ");
};
const circuitById = (id) => S.circuits.find(c => c.id === id);

async function loadTracks() {
  // Load each part on its own: one failing (e.g. an older server without these
  // endpoints) must not blank the whole tab.
  const [sch, circ, shapes] = await Promise.allSettled([
    api("/api/schedule"), api("/api/circuits"), fetch("tracks/tracks.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })]);
  S.schedule = sch.status === "fulfilled" ? sch.value : null;
  S.trackShapes = shapes.status === "fulfilled" ? shapes.value : {};
  S.circuits = circ.status === "fulfilled" ? circ.value
    : Object.entries(S.trackShapes).map(([id, t]) => ({            // minimal cards from the outlines alone
        id, name: t.name, full_name: t.name, type: "", direction: "", place: "", country: "", length_km: t.length_m ? (t.length_m / 1000).toFixed(3) : "",
        turns: "", races_held: 0, years: [], last_winner: null, current: false, layout: true }));
  S.tracksError = (sch.status === "rejected" || circ.status === "rejected")
    ? "The server is missing the calendar/circuit data. Restart it (webui/server.py) to load the new Tracks features." : null;
}

function favCar() { const c = teamColors(favTeam()); return [c[0], c[1] === "#111111" ? "#ffd200" : c[1]]; }

function trackMapCanvas(id, W, H, s, cls = "track-map") {
  const shape = S.trackShapes[id];
  if (!shape) return el("div", { class: "track-missing" }, el("b", {}, "LAYOUT COMING"), el("span", {}, "No outline in the dataset yet"));
  const [c, g] = makeCanvas(W, H, s, cls);
  Anim.add(c, (f) => drawTrackMap(g, id, shape, W, H, s, f, { car: favCar() }));
  return c;
}

function daysUntil(iso) {
  // Calendar-day difference (UTC midnight to UTC midnight), not a fractional/noon-anchored
  // one - otherwise the displayed count flips a day earlier or later depending on what
  // time of day "now" happens to be, instead of changing once at the date boundary.
  const now = new Date(), target = new Date(iso);
  const todayUTC = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const targetUTC = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate());
  return Math.max(0, Math.round((targetUTC - todayUTC) / 86400000));
}

function countdownText(iso) {
  let ms = new Date(iso) - Date.now();
  if (ms <= 0) return "RACE DAY";
  const d = Math.floor(ms / 864e5); ms -= d * 864e5;
  const h = Math.floor(ms / 36e5); ms -= h * 36e5;
  const m = Math.floor(ms / 6e4); ms -= m * 6e4;
  const sec = Math.floor(ms / 1e3);
  return `${String(d).padStart(2, "0")}D ${String(h).padStart(2, "0")}H ${String(m).padStart(2, "0")}M ${String(sec).padStart(2, "0")}S`;
}

function renderNextRace() {
  const box = $("#nextRace"); box.innerHTML = "";
  const sch = S.schedule;
  box.classList.toggle("hidden", !sch || !sch.races || !sch.races.length);
  if (!sch || !sch.races || !sch.races.length) return;
  const next = sch.races.find(r => r.round === sch.next_round);
  if (!next) { box.append(el("div", { class: "season-over" }, `The ${sch.season} season is complete. See you next year!`)); return; }
  const circ = circuitById(next.circuit_id) || {};
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // no session times published yet: a precise H/M/S countdown to a placeholder
  // timestamp would be misleading, so just show the day count instead.
  clearInterval(S.cdTimer);
  let cd;
  if (next.time_known) {
    cd = el("div", { class: "countdown" }, countdownText(next.start));
    S.cdTimer = setInterval(() => { cd.textContent = countdownText(next.start); }, 1000);
  } else {
    cd = el("div", { class: "countdown" }, `${daysUntil(next.start)} DAYS`);
  }
  const now = Date.now();
  const sessions = [...next.sessions, { name: "Race", start: next.start }];
  box.append(
    el("div", { class: "nr-left" },
      el("div", { class: "nr-round" }, `ROUND ${next.round} OF ${sch.races.length} · NEXT RACE`),
      el("h2", { class: "nr-name" }, next.name.toUpperCase()),
      el("div", { class: "nr-venue" }, `${next.circuit_name} · ${next.locality}, ${next.country}`),
      el("div", { class: "nr-label" }, "LIGHTS OUT IN"), cd,
      el("div", { class: "sessions" }, sessions.map(ss => {
        const done = new Date(ss.start) < now;
        return el("div", { class: "sess" + (done ? " done" : "") + (ss.name === "Race" ? " race" : "") },
          el("span", {}, ss.name),
          el("b", {}, next.time_known ? fmtLocal(ss.start, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : fmtLocal(ss.start, { weekday: "short", day: "numeric", month: "short" })));
      })),
      el("div", { class: "nr-meta" }, `Times in your time zone (${tz}). Source: ${sch.source}, updated ${fmtLocal(sch.fetched_at * 1000, { hour: "2-digit", minute: "2-digit" })}. `,
        el("button", { class: "link", onclick: async () => { S.schedule = await api("/api/schedule?refresh=true"); renderTracks(); } }, "Refresh"))),
    el("div", { class: "nr-right" },
      trackMapCanvas(next.circuit_id, 150, 100, 4),
      el("div", { class: "nr-facts" },
        circ.length_km ? el("span", {}, el("b", {}, `${circ.length_km} km`), "length") : null,
        circ.turns ? el("span", {}, el("b", {}, circ.turns), "turns") : null,
        circ.races_held ? el("span", {}, el("b", {}, circ.races_held), "races held") : null,
        circ.last_winner ? el("span", {}, el("b", {}, circ.last_winner), `won here in ${circ.last_winner_year}`) : null),
      (TRACK_SCENES[next.circuit_id] || {}).note ? el("div", { class: "small" }, "◆ " + TRACK_SCENES[next.circuit_id].note) : null));
}

function renderCalendar() {
  const box = $("#calendar"); box.innerHTML = "";
  const sch = S.schedule; if (!sch) return;
  $("#calTitle").textContent = `${sch.season} CALENDAR`;
  sch.races.forEach(r => {
    const past = !!r.winner || new Date(r.start) < Date.now();
    const isNext = r.round === sch.next_round;
    box.append(el("button", { class: "cal-row" + (isNext ? " next" : "") + (past ? " past" : ""), type: "button",
                              onclick: () => { const c = circuitById(r.circuit_id); if (c) openCircuit(c); } },
      el("span", { class: "cal-round" }, String(r.round).padStart(2, "0")),
      el("span", { class: "cal-name" }, r.name.replace(" Grand Prix", " GP"), el("small", {}, `${r.locality}, ${r.country}`)),
      el("span", { class: "cal-date" }, fmtLocal(r.start, { day: "numeric", month: "short" })),
      el("span", { class: "cal-status" }, isNext ? "NEXT" : r.winner ? `🏆 ${r.winner}` : past ? "—" : "")));
  });
}

function trackList() {
  const q = norm($("#trackSearch").value.trim());
  let list = S.circuits || [];
  if (q) return list.filter(c => norm(`${c.full_name} ${c.name} ${c.place} ${c.country}`).includes(q));
  if (S.trackFilter === "current" && !S.tracksError) list = list.filter(c => c.current);
  else if (S.trackFilter === "historic") list = list.filter(c => !c.current);
  const order = S.schedule ? Object.fromEntries(S.schedule.races.map(r => [r.circuit_id, r.round])) : {};
  return [...list].sort((a, b) => (order[a.id] ?? 999) - (order[b.id] ?? 999) || (b.layout - a.layout) || b.races_held - a.races_held);
}

function renderTrackGrid() {
  const grid = $("#trackGrid"); grid.innerHTML = "";
  const list = trackList();
  $("#trackCount").textContent = `${list.length} CIRCUIT${list.length === 1 ? "" : "S"}`;
  for (const c of list) {
    const thumb = S.trackShapes[c.id] ? trackThumb(c.id, S.trackShapes[c.id], 90, 60, 3)
                                      : el("div", { class: "track-missing" }, el("b", {}, "LAYOUT COMING"));
    grid.append(el("div", { class: "track-card", onclick: () => openCircuit(c) },
      thumb,
      el("div", { class: "tc-body" },
        el("div", { class: "tc-top" }, el("span", { class: c.current ? "tag-cur" : "tag-hist" }, c.current ? "2026" : "HISTORIC"),
          el("span", { class: "tc-races" }, `${c.races_held} races`)),
        el("h4", {}, c.name.toUpperCase()),
        el("div", { class: "tc-place" }, `${c.place}, ${c.country}`),
        el("div", { class: "tc-years" }, c.years.length ? yearSpans(c.years) : "—"),
        (c.top_winners || []).length ? el("div", { class: "tc-king" }, "👑 ",
          el("b", {}, c.top_winners.length > 2 ? `${c.top_winners.length} drivers` : listNames(c.top_winners.map(w => c.top_winners.length > 1 ? surname(w.name) : w.name))),
          ` · ${c.top_winners[0].count} win${c.top_winners[0].count === 1 ? "" : "s"}${c.top_winners.length > 1 ? " each" : ""}`) : null)));
  }
}

const listNames = (xs) => xs.length <= 1 ? (xs[0] || "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
const surname = (n) => n.split(" ").slice(-1)[0];

// "Ayrton Senna (6 wins)" or "Hamilton and Schumacher (5 wins each)" when tied
function leaderText(board, unit) {
  if (!board || !board.length) return null;
  const top = board.filter(x => x.count === board[0].count);
  const n = board[0].count;
  return top.length > 1 ? `${listNames(top.map(x => x.name))} (${n} ${unit}${n === 1 ? "" : "s"} each)`
                        : `${top[0].name} (${n} ${unit}${n === 1 ? "" : "s"})`;
}

function historySummary(c, h) {
  const run = h.races.filter(r => r.run);
  if (!run.length) return `${c.full_name} has not hosted a championship race yet.`;
  const first = run[0], last = run[run.length - 1];
  const wn = (r) => listNames(r.winners.map(w => w.name));
  const parts = [`${c.full_name} has hosted ${run.length} championship race${run.length === 1 ? "" : "s"}` +
                 ` (${yearSpans([...new Set(run.map(r => r.year))])}).`];
  if (h.grands_prix.length > 1) parts.push(`Grands Prix held here: ${h.grands_prix.map(g => `${g.name} ×${g.years.length}`).join(", ")}.`);
  else parts.push(`It has always hosted the ${h.grands_prix[0].name}.`);
  parts.push(`The first race here, in ${first.year}, was won by ${wn(first)}${first.team ? ` (${first.team})` : ""}.`);
  if (last !== first) parts.push(`The most recent, in ${last.year}, was won by ${wn(last)}${last.team ? ` (${last.team})` : ""}.`);
  const d = leaderText(h.top_drivers, "win"), t = leaderText(h.top_teams, "win"), p = leaderText(h.top_poles, "pole");
  if (d) parts.push(`Most successful driver: ${d}.`);
  if (t) parts.push(`Most successful team: ${t}.`);
  if (p) parts.push(`Most pole positions: ${p}.`);
  const upcoming = h.races.find(r => !r.run);
  if (upcoming) parts.push(`Next race here: ${upcoming.year} ${upcoming.gp}.`);
  return parts.join(" ");
}

function nameLink(person, back) {
  const d = person && S.byId[person.id];
  if (!d) return el("span", {}, person ? person.name : "—");
  return el("button", { class: "name-link", type: "button", onclick: () => { openDriver(d); addBack(back); } }, person.name);
}
function addBack(c) {
  $("#modalBody").prepend(el("button", { class: "link back-link", type: "button", onclick: () => openCircuit(c) }, `‹ Back to ${c.name}`));
}

function hallOfFame(h, c) {
  const col = (title, board, unit) => {
    const max = board.length ? board[0].count : 1;
    return el("div", { class: "hof-col" }, el("h4", {}, title),
      board.length ? board.map((x, i) => el("div", { class: "hof-row" },
        el("span", { class: "hof-pos" }, i + 1),
        unit === "team" ? el("span", {}, x.name) : nameLink(x, c),
        el("span", { class: "hof-bar" }, el("i", { style: `width:${Math.max(8, x.count / max * 100)}%;--c:${teamColors(unit === "team" ? x.name : (S.byId[x.id] || {}).team)[0]}` })),
        el("b", {}, x.count))) : el("p", { class: "small" }, "—"));
  };
  return el("div", { class: "hof" },
    col("MOST WINS", h.top_drivers, "driver"), col("MOST WINS · TEAMS", h.top_teams, "team"), col("MOST POLES", h.top_poles, "driver"));
}

function raceTable(h, c) {
  const multiGP = h.grands_prix.length > 1;
  return el("div", { class: "race-table-wrap" }, el("table", { class: "pxtable race-table" },
    el("thead", {}, el("tr", {}, el("th", {}, "YEAR"), multiGP ? el("th", {}, "GRAND PRIX") : null,
      el("th", {}, "WINNER"), el("th", {}, "TEAM"), el("th", {}, "POLE"))),
    el("tbody", {}, [...h.races].reverse().map(r => el("tr", { class: r.run ? "" : "upcoming" },
      el("td", {}, r.year), multiGP ? el("td", {}, r.gp.replace(" Grand Prix", " GP")) : null,
      el("td", {}, r.run ? r.winners.flatMap((w, i) => i ? [" & ", nameLink(w, c)] : [nameLink(w, c)]) : "scheduled"),
      el("td", {}, r.team ? [el("i", { class: "team-tick", style: `--c:${teamColors(r.team)[0]}` }), r.team] : "—"),
      el("td", {}, r.pole ? nameLink(r.pole, c) : "—"))))));
}

function openCircuit(c) {
  const next = S.schedule && S.schedule.races.find(r => r.circuit_id === c.id && !r.winner && new Date(r.start) > Date.now());
  const note = (TRACK_SCENES[c.id] || {}).note;
  const history = el("div", { class: "circuit-history" }, el("p", { class: "small" }, "Loading the history of this circuit..."));
  openModal(el("div", { class: "circuit-modal" },
    trackMapCanvas(c.id, 150, 100, 4, "track-map big"),
    el("div", { class: "d-head" },
      el("div", { class: "d-num" }, c.current ? "★" : "◆"),
      el("div", { class: "d-title" }, el("h2", {}, (c.full_name || c.name).toUpperCase()),
        el("div", { class: "sub" }, [c.place && `${c.place}, ${c.country}`, c.type && `${c.type} circuit`, c.direction && `runs ${c.direction}`].filter(Boolean).join(" · "))),
      el("div", {}, el("span", { class: c.current ? "tag-cur" : "tag-hist" }, c.current ? "ON THE 2026 CALENDAR" : "HISTORIC"))),
    next ? el("div", { class: "now-strip" }, `NEXT RACE HERE: ${fmtLocal(next.start, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`) : null,
    note ? el("p", {}, "◆ " + note) : null,
    el("div", { class: "statgrid" },
      [["LENGTH", c.length_km ? `${c.length_km} km` : "—"], ["TURNS", c.turns || "—"], ["RACES HELD", c.races_held || "—"],
       ["FIRST", c.years[0] || "—"], ["LATEST", c.years[c.years.length - 1] || "—"],
       ["LAST WINNER", c.last_winner ? `${surname(c.last_winner)} '${String(c.last_winner_year).slice(2)}` : "—"]]
        .map(([k, v]) => el("div", { class: "stat" }, el("small", {}, k), el("b", {}, v)))),
    history,
    el("p", { class: "small" }, S.trackShapes[c.id] ? "Layout: current configuration (bacinger/f1-circuits). Older layouts may differ." : "No outline for this circuit in the dataset yet.")));
  api(`/api/circuit/${c.id}`).then(h => {
    history.innerHTML = "";
    history.append(
      el("h3", {}, "HISTORY"), el("p", { class: "history-text" }, historySummary(c, h)),
      el("h3", {}, "HALL OF FAME"), hallOfFame(h, c),
      el("h3", {}, `EVERY RACE HERE (${h.races.filter(r => r.run).length})`), raceTable(h, c),
      ASK_ENABLED ? el("div", { class: "modal-actions" },
        el("button", { class: "primary", onclick: () => { closeModal(); ask(`Who won the ${c.years[c.years.length - 1]} race at ${c.name}?`); } }, "ASK ABOUT THE LAST RACE ›")) : null);
  }).catch(() => { history.innerHTML = ""; history.append(el("p", { class: "small" }, "History unavailable: restart webui/server.py to load it.")); });
}

function renderTicker() {
  const t = $("#nextTicker"); if (!t) return;
  const sch = S.schedule, next = sch && sch.races.find(r => r.round === sch.next_round);
  if (!next) { t.classList.add("hidden"); return; }
  const upd = () => { t.innerHTML = ""; t.append(el("b", {}, "NEXT RACE"), ` ${next.name} · ${countdownText(next.start).toLowerCase()} `, el("span", {}, "›")); };
  upd(); clearInterval(S.tickTimer); S.tickTimer = setInterval(upd, 1000);
  t.classList.remove("hidden");
  t.onclick = () => showTab("tracks");
}

function renderTracks() {
  renderNextRace(); renderCalendar(); renderTicker();
  if (S.trackGridDrawn) renderTrackGrid();
  const old = $("#tracksError"); if (old) old.remove();
  if (S.tracksError) $("#nextRace").before(el("div", { id: "tracksError", class: "tracks-error" }, "⚠ " + S.tracksError));
}

function setupTracks() {
  S.trackFilter = "current";
  $$("#trackFilter button").forEach(b => b.onclick = () => {
    $$("#trackFilter button").forEach(x => x.classList.toggle("active", x === b));
    S.trackFilter = b.dataset.f; $("#trackSearch").value = ""; renderTrackGrid(); beep(520); vibrate(TAP);
  });
  $("#trackSearch").oninput = renderTrackGrid;
  renderTracks();
}



// ---------------------------------------------------------------- HIGHLIGHTS

async function loadHighlights(season) {
  try { S.hl = await api("/api/highlights" + (season ? `?season=${season}` : "")); }
  catch (e) { S.hl = null; }
  renderHighlights();
}

async function loadNews() {
  try { S.news = await api("/api/news"); } catch (e) { S.news = null; }
  if (S.tab === "home") renderDashboard();
}

function tvStatic(W = 64, H = 36) {
  const [c, g] = makeCanvas(W, H, 2, "tv-static");
  Anim.add(c, (f) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const n = hash2(x + f * 13, y * 7 + f * 31) % 100;
      px(g, x, y, 2, n < 45 ? "#1b1b1f" : n < 80 ? "#55555c" : "#a8a8b0");
    }
    const band = (f * 3) % H;
    rect(g, 0, band, W, 2, 2, "rgba(255,255,255,0.12)");
  });
  return c;
}

function stopOtherVideos(except) {
  $$(".hl-screen.playing").forEach(sc => { if (sc !== except) sc._reset(); });
}

// One framed screen. big: featured layout.
function hlFrame(r, big = false) {
  const v = r.video;
  const done = !!r.winner;
  const screen = el("div", { class: "hl-screen" });
  const showThumb = () => {
    screen.classList.remove("playing"); screen.innerHTML = "";
    if (v) {
      screen.append(el("img", { src: v.thumb, alt: v.title, loading: "lazy" }), el("i", { class: "scan" }),
        el("button", { class: "hl-play", type: "button", "aria-label": `Play ${v.title}` }, el("span")),
        el("span", { class: "hl-badge" }, "WATCH ON YOUTUBE ↗"));
    } else {
      screen.append(tvStatic(), el("div", { class: "hl-wait" },
        el("b", {}, done ? "NOT UPLOADED YET" : "AFTER THE RACE"),
        el("span", {}, done ? "Check back soon" : fmtLocal(r.start, { weekday: "short", day: "numeric", month: "short" }))));
    }
  };
  screen._reset = showThumb;
  showThumb();
  // F1 blocks its highlights from playing inside other websites, so open them on YouTube
  if (v) screen.addEventListener("click", () => { beep(880); vibrate(TAP); openVideo(v); });
  const winnerDriver = r.winner && S.drivers.find(d => d.name === r.winner);
  const [wc] = teamColors(winnerDriver ? winnerDriver.team : "");
  return el("div", { class: "hl-frame" + (big ? " big" : "") + (v ? "" : " empty") },
    el("div", { class: "hl-top" },
      el("span", { class: "hl-round" }, `R${String(r.round).padStart(2, "0")}`),
      el("span", { class: "hl-flag" }),
      el("span", { class: "hl-date" }, fmtLocal(r.start, { day: "numeric", month: "short", year: "numeric" }))),
    el("div", { class: "hl-bezel" }, el("i", { class: "screw tl" }), el("i", { class: "screw tr" }), el("i", { class: "screw bl" }), el("i", { class: "screw br" }), screen),
    el("div", { class: "hl-plate" },
      el("div", { class: "hl-gp" }, r.name.toUpperCase()),
      el("div", { class: "hl-venue" }, `${r.circuit_name} · ${r.locality}, ${r.country}`),
      el("div", { class: "hl-foot" },
        r.winner ? el("span", { class: "hl-winner", style: `--c:${wc}` }, "🏆 ", winnerDriver
          ? el("button", { class: "name-link", type: "button", onclick: (e) => { e.stopPropagation(); openDriver(winnerDriver); } }, r.winner) : r.winner)
          : el("span", { class: "hl-winner upcoming" }, "UPCOMING"),
        v ? el("a", { class: "hl-yt", href: `https://www.youtube.com/watch?v=${v.id}`, target: "_blank", rel: "noopener" }, "Watch on YouTube ↗") : null)));
}

function renderHighlights() {
  const seg = $("#hlSeasons"), feat = $("#hlFeatured"), grid = $("#hlGrid");
  seg.innerHTML = ""; feat.innerHTML = ""; grid.innerHTML = "";
  const H = S.hl;
  if (!H) { grid.append(el("p", { class: "lede" }, "Highlights unavailable. Restart webui/server.py to load them.")); return; }
  H.seasons.forEach(y => seg.append(el("button", { class: y === H.season ? "active" : "", onclick: () => loadHighlights(y) }, String(y))));
  const withVid = H.races.filter(r => r.video);
  $("#hlCount").textContent = `${withVid.length} / ${H.races.length} RACES`;
  const latest = [...withVid].pop();
  if (latest) {
    const circ = circuitById(latest.circuit_id);
    feat.append(el("div", { class: "hl-featured" },
      hlFrame(latest, true),
      el("div", { class: "hl-side" },
        el("div", { class: "nr-round" }, "LATEST HIGHLIGHTS"),
        el("h2", { class: "nr-name" }, latest.name.toUpperCase()),
        el("div", { class: "nr-venue" }, `Round ${latest.round} · ${fmtLocal(latest.start, { day: "numeric", month: "long", year: "numeric" })}`),
        trackMapCanvas(latest.circuit_id, 120, 80, 3),
        el("div", { class: "nr-facts" },
          latest.winner ? el("span", {}, el("b", {}, latest.winner), "winner") : null,
          latest.pole ? el("span", {}, el("b", {}, latest.pole), "pole") : null),
        circ ? el("button", { class: "hi-btn", onclick: () => openCircuit(circ) }, "CIRCUIT HISTORY ›") : null)));
  }
  H.races.filter(r => r !== latest).slice().reverse().forEach(r => grid.append(hlFrame(r)));
  renderDashboard();
}

// ---------------------------------------------------------------- LEGENDS

// palette in the legend's iconic team colours (Senna in McLaren red-and-white, not 1994 Williams blue)
function legendPalette(d) {
  const L = LEGENDS.find(x => x.id === d.id);
  if (!L) return driverPalette(d);
  const pal = driverPalette({ ...d, team: L.team || d.team });
  if (L.suit) { pal.B = L.suit[0]; pal.b = shade(L.suit[0], -0.35); pal.P = L.suit[1]; pal.G = shade(L.suit[0], -0.15); }
  return pal;
}

function legendSprite(d, scale = 6) {
  const [c, g] = makeCanvas(32, 30, scale, "legend-sprite");
  const pal = legendPalette(d);
  let hover = false, since = 0;
  c.addEventListener("mouseenter", () => { hover = true; since = Anim.frame; });
  c.addEventListener("mouseleave", () => (hover = false));
  c._hover = (on) => { hover = on; since = Anim.frame; };
  Anim.add(c, (f) => {
    g.clearRect(0, 0, c.width, c.height);
    if (hover) drawCelebrating(g, 6, 2, scale, pal, d.id, f - since, f);
    else drawDriver(g, 6, 2, scale, pal, "idle", f);
  });
  return c;
}

// Legend photo from Wikimedia Commons (credits in legends/credits.json).
function legendPhoto(d, cls) {
  const cr = (S.legendCredits || {})[d.id];
  if (!cr) return legendSprite(d, cls === "lm-photo" ? 7 : 5);
  const img = el("img", { class: cls, src: cr.src, alt: d.name, loading: "lazy",
                          title: `Photo: ${cr.artist} · ${cr.license} · Wikimedia Commons` });
  if (d.id === "gilles-villeneuve") img.classList.add("wide");   // an in-car photo, not a portrait
  img.onerror = () => img.replaceWith(legendSprite(d, 5));
  return img;
}
function photoCredit(d) {
  const cr = (S.legendCredits || {})[d.id];
  if (!cr) return null;
  return el("div", { class: "photo-credit" }, "Photo: ", cr.artist, " · ",
    el("a", { href: cr.page, target: "_blank", rel: "noopener" }, `${cr.license}, Wikimedia Commons`));
}

function legendCard(L) {
  const d = S.byId[L.id]; if (!d) return null;
  const era = LEGEND_ERAS.find(e => e.id === L.era);
  const ys = Object.keys(d.seasons || {}).map(Number);
  const [c1] = L.suit || teamColors(L.team || d.team);
  const card = el("div", { class: "legend-card", style: `--c1:${c1}`, onclick: () => openLegend(L) },
    el("div", { class: "lg-art" }, legendPhoto(d, "lg-photo"), el("span", { class: "lg-num" }, d.number ? `#${d.number}` : "")),
    el("div", { class: "lg-body" },
      el("div", { class: "lg-era" }, `${era.name.toUpperCase()} · ${ys.length ? `${Math.min(...ys)}–${Math.max(...ys)}` : ""} · ${(L.team || d.team).toUpperCase()}`),
      el("div", { class: "lg-nick" }, `“${L.nickname}”`),
      el("h3", { class: "lg-name" }, d.name.toUpperCase()),
      el("p", { class: "lg-tag" }, L.tagline),
      el("div", { class: "lg-stats" },
        el("span", {}, el("b", {}, d.stats["World championships"]), "titles"),
        el("span", {}, el("b", {}, d.stats["Race wins"]), "wins"),
        el("span", {}, el("b", {}, d.stats["Pole positions"]), "poles"),
        el("span", {}, el("b", {}, d.stats["Podiums"]), "podiums"))));
  return card;
}

function renderLegends() {
  const seg = $("#legendFilter"); seg.innerHTML = "";
  const btn = (id, label) => el("button", { class: S.legendEra === id ? "active" : "", onclick: () => { S.legendEra = id; renderLegends(); beep(520); vibrate(TAP); } }, label);
  seg.append(btn("all", "All eras"), ...LEGEND_ERAS.map(e => btn(e.id, `${e.name} (${e.years})`)));
  const grid = $("#legendGrid"); grid.innerHTML = "";
  for (const era of LEGEND_ERAS) {
    if (S.legendEra !== "all" && S.legendEra !== era.id) continue;
    const cards = LEGENDS.filter(L => L.era === era.id).map(legendCard).filter(Boolean);
    if (!cards.length) continue;
    grid.append(el("div", { class: "era-head" }, el("h2", {}, era.name.toUpperCase()), el("span", {}, era.years)),
                el("div", { class: "legend-row" }, cards));
  }
}

function openLegend(L) {
  const d = S.byId[L.id]; if (!d) return;
  const era = LEGEND_ERAS.find(e => e.id === L.era);
  const [c1] = teamColors(d.team);
  const rivals = L.rivals.map(id => S.byId[id]).filter(Boolean);
  const videos = typeof LEGEND_MOMENT_VIDEOS === "undefined" ? {} : LEGEND_MOMENT_VIDEOS[L.id] || {};
  const stats = [["WORLD TITLES", "World championships"], ["RACE WINS", "Race wins"], ["POLES", "Pole positions"],
                 ["PODIUMS", "Podiums"], ["FASTEST LAPS", "Fastest laps"], ["STARTS", "Race starts"]];
  openModal(el("div", { class: "legend-modal" },
    el("div", { class: "lm-hero", style: `--c1:${c1}` },
      el("div", { class: "lm-left" },
        el("div", { class: "lg-era" }, `${era.name.toUpperCase()} LEGEND`),
        el("div", { class: "lg-nick big" }, `“${L.nickname}”`),
        el("h2", {}, d.name.toUpperCase()),
        el("p", {}, L.tagline),
        el("div", { class: "lm-num" }, d.number ? `#${d.number}` : "")),
      el("div", { class: "lm-photo-wrap" }, legendPhoto(d, "lm-photo"), photoCredit(d))),
    el("h3", {}, "THE STORY"), el("p", { class: "lm-bio" }, L.bio),
    el("h3", {}, "DEFINING MOMENTS"),
    el("div", { class: "lm-moments" }, L.moments.map(([year, text]) => {
      const video = videos[year];
      return el("div", { class: "lm-moment" }, el("b", {}, year),
        el("div", {}, el("span", {}, text), video && el("a", {
          class: "lm-video", href: video[2], target: "_blank", rel: "noopener",
        }, video[0], el("small", {}, video[1]), el("span", { "aria-hidden": "true" }, "↗"))));
    })),
    el("h3", {}, "BY THE NUMBERS"),
    el("div", { class: "statgrid" }, stats.map(([k, f]) => el("div", { class: "stat" }, el("small", {}, k), el("b", {}, fmt(d.stats[f] ?? 0))))),
    el("h3", {}, "TEAMS"),
    el("div", { class: "history" }, seasonSpans(d.seasons).map(sp =>
      el("span", { style: `--c:${teamColors(sp.team)[0]}` }, `${sp.from === sp.to ? sp.from : sp.from + "–" + sp.to} ${sp.team}`))),
    rivals.length ? el("h3", {}, "GREAT RIVALS") : null,
    el("div", { class: "lm-rivals" }, rivals.map(r => {
      const isLegend = LEGENDS.find(x => x.id === r.id);
      return el("button", { class: "pick", style: `--c1:${teamColors(r.team)[0]}`, onclick: () => isLegend ? openLegend(isLegend) : (openDriver(r)) },
        spriteCanvas(r, 2), el("span", {}, r.name.toUpperCase(), el("br"), el("span", { class: "small" }, isLegend ? `“${isLegend.nickname}”` : `${r.stats["Race wins"]} wins`)));
    })),
    el("div", { class: "modal-actions" },
      el("button", { class: "primary", onclick: () => openDriver(d) }, "FULL DRIVER CARD ›"),
      ASK_ENABLED ? el("button", { onclick: () => { closeModal(); ask(`Tell me about ${d.name}`); } }, "ASK ›") : null,
      ASK_ENABLED ? el("button", { onclick: () => { closeModal(); ask(`${d.name} vs ${rivals[0] ? rivals[0].name : "Lewis Hamilton"}`); } },
        rivals[0] ? `COMPARE WITH ${surname(rivals[0].name).toUpperCase()} ›` : "COMPARE ›") : null),
    el("p", { class: "small" }, "Stats from F1DB. Story and moments are a short hand-written summary.")));
}

// ---------------------------------------------------------------- MOMENTS

function renderMoments() {
  const box = $("#moments"); box.innerHTML = "";
  [...MOMENTS].sort((a, b) => a.year - b.year).forEach(m => {
    const who = el("div", { class: "who" }, m.drivers.map(id => S.byId[id]).filter(Boolean).map(d => {
      const c = spriteCanvas(d, 2);
      c.title = d.name;
      c.addEventListener("click", (e) => { e.stopPropagation(); openDriver(d); });
      return el("div", { class: "who-1" }, c, el("small", {}, d.code || ""));
    }));
    const item = el("div", { class: "moment" },
      el("div", { class: "yr" }, el("i", {}, "!"), m.year),
      el("div", { class: "m-body" },
        el("div", { class: "race" }, m.race.toUpperCase()),
        el("h4", {}, m.title.toUpperCase()),
        who,
        el("div", { class: "text" }, m.text,
          m.storyPart ? el("div", { style: "margin-top:10px" }, el("button", { class: "chip", onclick: (e) => {
            e.stopPropagation(); showStoryPart(m.storyPart);
          } }, "📖 Read this part of the story →")) : null,
          ASK_ENABLED ? el("div", { style: "margin-top:10px" }, el("button", { class: "chip", onclick: (e) => {
            e.stopPropagation(); ask(`Who won the ${m.year} ${m.race.replace(/\bGP\b/, "Grand Prix")}?`);
          } }, `› Who won the ${m.year} ${m.race}?`)) : null),
        el("div", { class: "more" }, "▼ READ THE STORY")));
    item.onclick = () => { item.classList.toggle("open"); beep(440); vibrate(TAP); };
    box.append(item);
  });
}

// ---------------------------------------------------------------- LIVERIES

const TEAM_DISPLAY = { mclaren: "McLaren", brm: "BRM", bar: "BAR" };
function teamDisplay(t) { return TEAM_DISPLAY[t] || t.replace(/\b\w/g, x => x.toUpperCase()); }

function renderLiveries() {
  const box = $("#liveries"); box.innerHTML = "";
  LIVERIES.forEach((lv, i) => {
    const W = 110, H = 36, s = 3;
    const [c, g] = makeCanvas(W, H, s, "");
    Anim.add(c, (f) => {
      drawCleanScene(g, W, H, s, f + i * 7, { from: "#efeee9", to: "#dfded6", decor: false, kerb: true, groundH: 8 });
      drawCar(g, 10 + ((f % 10) < 5 ? 0 : 1), H - 8 - CAR_H + 1, s, lv.colors, ["#f0f0f0", lv.colors[1]], f, lv.era === "classic",
              { sparks: lv.year > 2014 });
    });
    const card = el("div", { class: "livery" }, c,
      el("div", { class: "body" },
        el("div", { class: "lv-top" }, el("span", { class: "yr" }, lv.year), el("span", { class: "lv-team" }, teamDisplay(lv.team).toUpperCase())),
        el("h4", {}, lv.name.toUpperCase()),
        el("div", { class: "swatches" }, lv.colors.map(col => el("i", { style: `background:${col}` }))),
        el("div", { class: "story" }, lv.story),
        el("div", { class: "more" }, "▼ THE STORY")));
    card.onclick = () => { card.classList.toggle("open"); beep(520); vibrate(TAP); };
    box.append(card);
  });
}

// ---------------------------------------------------------------- MOVIES

// Search-page link per provider (not a guess at the exact title page, which needs a
// per-platform catalogue ID we don't have) - verified these patterns resolve, India-region
// where the platform has one. A search result is one click from the actual title either way.
const PROVIDER_SEARCH = {
  "Netflix": (q) => `https://www.netflix.com/search?q=${q}`,
  "Prime Video": (q) => `https://www.primevideo.com/search?phrase=${q}`,
  "Apple TV": (q) => `https://tv.apple.com/in/search?term=${q}`,
  "Google Play": (q) => `https://play.google.com/store/search?q=${q}&c=movies`,
  "JioHotstar": (q) => `https://www.hotstar.com/in/search?q=${q}`,
};

// Each platform's own brand colour, used only on hover so the row stays plain until touched.
const PROVIDER_COLORS = {
  "Netflix": "#E50914",
  "Prime Video": "#00A8E1",
  "Apple TV": "#000000",
  "Google Play": "#4285F4",
  "JioHotstar": "#0F3FA3",
};

function watchButtons(m) {
  if (!m.providers.length) return el("p", { class: "movie-unavailable" }, "Not currently streaming in India.");
  const q = encodeURIComponent(m.title);
  return el("div", { class: "watch-btns" },
    m.providers.map(p => el("a", { class: "watch-btn", href: (PROVIDER_SEARCH[p] || PROVIDER_SEARCH["Google Play"])(q),
      style: `--pc:${PROVIDER_COLORS[p] || "var(--accent)"}`, target: "_blank", rel: "noopener" }, p)),
    m.rent ? el("small", {}, "Rent or buy") : null);
}

function setupMovies() {
  const bar = $("#movieFilter");
  [...new Set(MOVIES.map(m => m.sport))].sort().forEach(sport =>
    bar.append(el("button", { "data-f": sport }, sport)));
  $$("button", bar).forEach(b => b.onclick = () => {
    $$("button", bar).forEach(x => x.classList.toggle("active", x === b));
    S.movieFilter = b.dataset.f; renderMovies(); beep(520); vibrate(TAP);
  });
  renderMovies();
}

function renderMovies() {
  const box = $("#movies"); box.innerHTML = "";
  const filter = S.movieFilter || "all";
  const list = [...MOVIES].filter(m => filter === "all" || m.sport === filter).sort((a, b) => b.year - a.year);
  list.forEach(m => {
    const [c1, c2] = MOVIE_SPORT_COLORS[m.sport] || ["#1a1a1f", "#2c2c34"];
    const thumb = el("div", { class: "movie-thumb", style: `background:linear-gradient(135deg,${c1},${c2})` },
      el("span", { class: "movie-thumb-letter" }, m.title[0]),
      el("div", { class: "movie-thumb-shade" }),
      el("div", { class: "movie-thumb-meta" }, icon("film", "ico"), el("span", { class: "yr" }, m.year)));
    if (m.poster) {
      const img = el("img", { class: "movie-thumb-poster", src: m.poster, alt: `${m.title} poster`, loading: "lazy" });
      img.onerror = () => img.remove();                  // falls back to the colour field + letter underneath
      thumb.insertBefore(img, thumb.querySelector(".movie-thumb-shade"));
    }
    const card = el("div", { class: "movie" },
      thumb,
      el("div", { class: "body" },
        el("div", { class: "lv-top" }, el("span", { class: "lv-team" }, m.sport.toUpperCase()), el("span", { class: "movie-type" }, m.type)),
        el("h4", {}, m.title.toUpperCase()),
        el("div", { class: "small" }, `Directed by ${m.director}`),
        el("div", { class: "movie-watch" + (m.providers.length ? "" : " unavailable") },
          el("b", {}, "In India: "), m.providers.length ? m.providers.join(", ") : "Not currently streaming"),
        el("div", { class: "story" },
          el("p", {}, m.basedOn ? [el("b", {}, "Based on: "), m.basedOn] : "A fictional story, not based on real people or events."),
          el("p", {}, m.blurb),
          el("h5", {}, "Watch in India"),
          watchButtons(m)),
        el("div", { class: "more" }, "▼ MORE")));
    card.onclick = (e) => { if (e.target.closest(".watch-btn")) return; card.classList.toggle("open"); beep(520); vibrate(TAP); };
    box.append(card);
  });
  $("#movieCount").textContent = `${list.length} FILM${list.length === 1 ? "" : "S"}`;
}

// ---------------------------------------------------------------- ENGINES (with pistons)

const tachs = [];
function drawTach(g, w, s, rpm, redline) {
  const n = 20, lit = Math.round(Math.min(1, rpm / redline) * n);
  rect(g, 0, 0, w, 8, s, "#ffffff");
  for (let i = 0; i < n; i++) {
    const col = i < 10 ? "#4fcf6b" : i < 15 ? "#e4c800" : i < 18 ? "#e10600" : "#8f7cf7";
    rect(g, 1 + i * 3, 2, 2, 4, s, i < lit ? col : "#e7e7e1");
  }
}
function resetTachs() { tachs.forEach(t => t.reset()); }

function engineArt(en, state) {
  const W = 64, H = 30, s = 4;
  const [c, g] = makeCanvas(W, H, s, "engine-art");
  const banks = en.cyl >= 6 ? 2 : 1;
  const per = Math.ceil(en.cyl / banks);
  let phase = 0;
  Anim.add(c, (f) => {
    rect(g, 0, 0, W, H, s, "#f2f2ee");
    for (let x = 0; x < W; x += 4) for (let y = 0; y < H; y += 4) px(g, x, y, s, "#e2e1da");
    const rpm = state.rpm || 0;
    phase += 0.25 + rpm / 2500;
    const cw = Math.min(6, Math.floor(52 / per)), x0 = Math.floor((W - per * cw) / 2);
    for (let b = 0; b < banks; b++) {
      const by = b === 0 ? 3 : 15, dark = b === 1;
      for (let i = 0; i < per; i++) {
        const x = x0 + i * cw + (b ? 1 : 0);
        rect(g, x, by, cw - 1, 11, s, dark ? "#c9c8c0" : "#dcdbd3");
        rect(g, x, by, cw - 1, 1, s, "#121212");
        const off = Math.round(3 * (1 + Math.sin(phase + (i + b * 0.5) * (Math.PI * 2 / per) * 2)));
        rect(g, x + 1, by + 2 + off, cw - 3, 3, s, "#121212");
        rect(g, x + Math.floor((cw - 1) / 2), by + 5 + off, 1, 6 - off, s, "#6d6d68");
        if (rpm > 0 && off === 0 && (f + i) % 2 === 0) px(g, x + 1, by + 1, s, "#ff6b1a");
      }
    }
    rect(g, x0 - 2, 27, per * cw + 4, 2, s, en.color);
    if (en.turbo) {
      const tx = W - 9;
      rect(g, tx, 6, 6, 6, s, "#8a6a3a");
      const a = phase * 3;
      px(g, tx + 3 + Math.round(Math.cos(a) * 2), 9 + Math.round(Math.sin(a) * 2), s, "#ffd200");
    }
  });
  return c;
}

function renderEngines() {
  const box = $("#engines"); box.innerHTML = "";
  $("#volume").oninput = (e) => EngineAudio.setVolume(+e.target.value);
  ENGINES.forEach(en => {
    const W = 61, s = 5;
    const state = { rpm: 0 };
    const [c, g] = makeCanvas(W, 8, s, "tach");
    const rpmLabel = el("div", { class: "rpm" }, "0 RPM");
    const progress = el("i");
    const bar = el("div", { class: "clip-progress" }, progress);
    const buttons = [];
    const reset = () => {
      state.rpm = 0; drawTach(g, W, s, 0, en.redline); rpmLabel.textContent = "0 RPM";
      progress.style.width = "0%"; buttons.forEach(b => b.classList.remove("playing"));
    };
    tachs.push({ reset });
    reset();
    const showRpm = (rpm) => {
      rpm = Math.min(rpm, en.redline);
      state.rpm = rpm;
      drawTach(g, W, s, rpm, en.redline);
      rpmLabel.textContent = `${(Math.round(rpm / 50) * 50).toLocaleString()} RPM`;
    };
    const playSynth = (prog) => { resetTachs(); EngineAudio.play(en, prog, showRpm, reset); };
    const playClip = (clip, btn) => {
      resetTachs();
      btn.classList.add("playing");
      EngineAudio.playClip(`sounds/${clip.file}.ogg`, (level, t, dur) => {
        // the recording's loudness drives the rev lights (an estimate, not measured rpm)
        showRpm(en.idle + level * (en.redline - en.idle));
        progress.style.width = dur ? `${Math.min(100, (t / dur) * 100)}%` : "0%";
      }, (failed) => { reset(); if (failed) rpmLabel.textContent = "COULDN'T PLAY"; });
    };

    let controls;
    if (en.clips && en.clips.length) {
      controls = el("div", { class: "clip-list" }, en.clips.map(clip => {
        const btn = el("button", { class: "clip-btn" },
          el("span", { class: "play" }, "▶"), el("span", {}, `${clip.car}`), el("small", {}, clip.year));
        btn.onclick = () => (btn.classList.contains("playing") ? (EngineAudio.stop(), reset()) : playClip(clip, btn));
        buttons.push(btn);
        return btn;
      }), bar);
    } else {
      controls = el("div", {},
        el("div", { class: "eng-btns" },
          el("button", { onclick: () => playSynth("idle") }, "IDLE"),
          el("button", { onclick: () => playSynth("rev") }, "REV"),
          el("button", { onclick: () => playSynth("lap") }, "LAP"),
          el("button", { onclick: () => playSynth("flyby") }, "FLY-BY"),
          el("button", { class: "stop", onclick: () => { EngineAudio.stop(); reset(); } }, "■")));
    }
    const source = en.clips && en.clips.length
      ? el("div", { class: "credit" }, "Real recording · Goodwood Festival of Speed · by ",
          el("a", { href: en.clips[0].page, target: "_blank", rel: "noopener" }, "Edvvc"), " / Wikimedia Commons · ",
          el("a", { href: "https://creativecommons.org/licenses/by-sa/3.0/", target: "_blank", rel: "noopener" }, "CC BY-SA 3.0"))
      : el("div", { class: "credit" }, "Synthesized · no freely licensed recording of this engine was available");

    box.append(el("div", { class: "engine" + (en.synth ? " synth" : ""), style: `--c:${en.color}` },
      el("div", { class: "eng-head" }, el("h4", {}, en.name.toUpperCase()),
        el("span", { class: "layout" }, en.layout)),
      el("div", { class: "era" }, en.era, " · ", el("b", { class: en.synth ? "src-synth" : "src-real" }, en.synth ? "SYNTH" : "REAL AUDIO")),
      engineArt(en, state),
      c, rpmLabel,
      controls,
      el("div", { class: "eng-story" }, en.story),
      source));
  });
}

// ---------------------------------------------------------------- LIGHTS OUT

const L = { state: "ready", timers: [], t0: 0, best: store.get("f1w.best", null), hist: store.get("f1w.hist", []), pose: "idle", poseUntil: 0 };

function setupLights() {
  const gantry = $("#gantry"); gantry.innerHTML = "";
  for (let i = 0; i < 5; i++) gantry.append(el("div", { class: "lamp-col" }, el("div", { class: "lamp" }), el("div", { class: "lamp" })));
  $("#lightsGame").addEventListener("click", lightsPress);
  document.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || !$("#tab-lights").classList.contains("active")) return;
    if (document.activeElement && (["INPUT", "SELECT"].includes(document.activeElement.tagName) || document.activeElement.closest("#lightsBoard"))) return;
    e.preventDefault(); lightsPress();
  });
  setupLightsDriver();
  showLightStats();
}

function setupLightsDriver() {
  const old = $("#lightsDriver");
  const d = favDriver(); if (!d || !old) return;
  const [c, g] = makeCanvas(32, 30, 5, "");
  c.id = "lightsDriver";
  old.replaceWith(c);
  const pal = driverPalette(d);
  Anim.add(c, (f) => {
    g.clearRect(0, 0, c.width, c.height);
    if (performance.now() < L.poseUntil) drawCelebrating(g, 6, 2, 5, pal, d.id, f - L.since, f);
    else drawDriver(g, 6, 2, 5, pal, "idle", f);
  });
}

function lamps(n) { $$("#gantry .lamp-col").forEach((col, i) => $$(".lamp", col).forEach(l => l.classList.toggle("on", i < n))); }
function lightsMsg(t, cls = "") { const m = $("#lightsMsg"); m.textContent = t; m.className = "lights-msg " + cls; }

function lightsPress() {
  if (L.state === "ready") {
    L.state = "arming"; lamps(0); lightsMsg("WAIT FOR LIGHTS OUT...");
    $("#lightsGame").classList.add("armed");
    for (let i = 1; i <= 5; i++) L.timers.push(setTimeout(() => { lamps(i); beep(440, 0.12, "square", 0.08); vibrate(14); }, i * 1000));
    const hold = 5000 + 200 + Math.random() * 2800;
    L.timers.push(setTimeout(() => { lamps(0); L.state = "go"; L.t0 = performance.now(); }, hold));
  } else if (L.state === "arming") {
    L.timers.forEach(clearTimeout); L.timers = [];
    L.state = "ready"; lamps(0); $("#lightsGame").classList.remove("armed");
    lightsMsg("JUMP START! DRIVE-THROUGH PENALTY. TAP TO TRY AGAIN", "bad");
    beep(140, 0.35, "sawtooth", 0.08); vibrate(ERR_BUZZ);
  } else if (L.state === "go") {
    const rt = (performance.now() - L.t0) / 1000;
    L.state = "ready"; $("#lightsGame").classList.remove("armed");
    L.hist = [rt, ...L.hist].slice(0, 5); store.set("f1w.hist", L.hist);
    let msg, cls = "good";
    if (rt < 0.1) { msg = "UNDER 0.1 S: THE FIA WOULD CALL THAT A JUMP START!"; cls = "bad"; }
    else if (rt < 0.2) msg = "F1 DRIVER REFLEXES!";
    else if (rt < 0.25) msg = "POLE-SITTER START!";
    else if (rt < 0.35) msg = "SOLID GETAWAY.";
    else { msg = "BOGGED DOWN. TRY AGAIN!"; cls = "bad"; }
    if (rt >= 0.1 && (L.best === null || rt < L.best)) { L.best = rt; store.set("f1w.best", rt); msg += " NEW BEST!"; }
    lightsMsg(`${rt.toFixed(3)} S · ${msg}`, cls);
    if (cls === "good") {
      L.since = Anim.frame; L.poseUntil = performance.now() + 3500;
      vibrate(OK_PULSE);
      [784, 988, 1175].forEach((f, i) => setTimeout(() => beep(f), i * 110));
    } else vibrate(ERR_BUZZ);
    showLightStats(rt);
    if (typeof saveLightsScore === "function") saveLightsScore(rt).then(loadLightsBoard);
  }
}

function showLightStats(last) {
  if (last !== undefined) $("#rtLast").textContent = last.toFixed(3) + " s";
  $("#rtBest").textContent = L.best ? L.best.toFixed(3) + " s" : "-";
  const ol = $("#rtHistory"); ol.innerHTML = "";
  L.hist.forEach(t => ol.append(el("li", {}, `${t.toFixed(3)} s`)));
}

// ---- leaderboard: each account's best time, by racing name (never by email)

const LB = { rows: null, all: false, editing: false, failed: false };

async function loadLightsBoard() {
  if (!sb) return;                                  // no accounts, no board
  if (!LB.rows) renderLightsBoard();
  try { LB.rows = await fetchLightsBoard(); LB.failed = false; }
  catch (e) { console.error("leaderboard failed:", e.message || e); LB.failed = true; }
  if (!LB.editing) renderLightsBoard();             // don't pull the name box away mid-typing
}

function renderLightsBoard() {
  const box = $("#lightsBoard"); box.innerHTML = "";
  const rows = LB.rows || [], me = rows.find(r => r.is_me);
  box.append(el("h2", {}, "Leaderboard"));
  if (LB.failed && !LB.rows) { box.append(el("p", { class: "lb-note" }, "The leaderboard isn't available right now. Your times are still being saved.")); return; }
  if (!LB.rows) { box.append(el("p", { class: "lb-note" }, "Loading times...")); return; }

  if (me) box.append(LB.editing ? nameForm(me) : el("div", { class: "lb-me" },
    el("span", {}, "You race as ", el("b", {}, me.name)),
    el("button", { type: "button", class: "btn", onclick: () => { LB.editing = true; renderLightsBoard(); $("#playerName").focus(); } },
      /^Rookie \d{4}$/.test(me.name) ? "Pick a name" : "Change")));
  else box.append(el("p", { class: "lb-note" }, rows.length ? "Set a time to join the board." : "No times yet. Set the first one."));

  const row = (r) => el("li", { class: "lb-row" + (r.is_me ? " me" : ""), style: `--c:${r.team ? teamColors(r.team)[0] : "#6d6d78"}` },
    el("span", { class: "lb-pos" }, r.place), el("i", { class: "lb-bar" }),
    el("span", { class: "lb-name" }, r.name, r.is_me ? el("small", {}, "You") : null),
    el("span", { class: "lb-time" }, (r.best_ms / 1000).toFixed(3)));
  const shown = LB.all ? rows : rows.slice(0, 10);
  box.append(el("ol", { class: "lb-list" }, shown.map(row),
    me && !shown.includes(me) ? [el("li", { class: "lb-gap", "aria-hidden": "true" }, "···"), row(me)] : null));
  if (rows.length > 10) box.append(el("button", { type: "button", class: "btn lb-more", onclick: () => { LB.all = !LB.all; renderLightsBoard(); } },
    LB.all ? "Show top 10" : `Show all ${rows.length}`));
}

function nameForm(me) {
  const input = el("input", { id: "playerName", type: "text", maxlength: 16, autocomplete: "off", spellcheck: "false", "aria-describedby": "playerNameMsg" });
  input.value = /^Rookie \d{4}$/.test(me.name) ? "" : me.name;
  const msg = el("p", { id: "playerNameMsg", class: "lb-note", role: "status" }, "3 to 16 letters, numbers or spaces. Everyone can see it.");
  const save = el("button", { type: "submit", class: "btn lb-save" }, "Save");
  const done = () => { LB.editing = false; renderLightsBoard(); };
  const form = el("form", { class: "lb-form", novalidate: "" }, el("label", { for: "playerName" }, "Your racing name"),
    el("div", {}, input, save, el("button", { type: "button", class: "btn", onclick: done }, "Cancel")), msg);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = input.value.trim().replace(/\s+/g, " ");
    if (!/^[A-Za-z0-9][A-Za-z0-9 _.-]{1,14}[A-Za-z0-9]$/.test(name)) { msg.textContent = "Use 3 to 16 letters, numbers or spaces."; msg.classList.add("bad"); input.focus(); return; }
    save.disabled = true; msg.classList.remove("bad"); msg.textContent = "Saving...";
    const problem = await savePlayerName(name);
    if (problem) { save.disabled = false; msg.textContent = problem; msg.classList.add("bad"); input.focus(); return; }
    me.name = name; vibrate(OK_PULSE); beep(988); done(); loadLightsBoard();
  };
  return form;
}

// ---------------------------------------------------------------- ONBOARDING

function openOnboarding() {
  const current = [...new Set(S.drivers.filter(d => d.current).flatMap(d => d.teams))].sort();
  const classic = S.teams.filter(t => t.stats["Race wins"] > 0 && !current.includes(t.name))
    .sort((a, b) => b.stats["Race wins"] - a.stats["Race wins"]).map(t => t.name);
  const teamBtn = (name) => el("button", { class: "pick team-pick", style: `--c1:${teamColors(name)[0]}`, onclick: () => { beep(660); vibrate(SELECT); pickDriver(name); } },
    teamBadge(name, 36), el("span", { class: "team-pick-name" }, name.toUpperCase()));
  openModal(el("div", { class: "onboard" },
    el("div", { class: "step" }, "PLAYER 1 · STEP 1 / 2"),
    el("h2", {}, "WELCOME TO THE PADDOCK!"),
    el("p", { class: "small" }, "Pick the team you support. It sets the colours of your whole garage."),
    el("div", { class: "pick-grid" }, current.map(teamBtn)),
    el("details", {}, el("summary", {}, "CLASSIC TEAMS"), el("div", { class: "pick-grid" }, classic.map(teamBtn)))));
}

function pickDriver(team) {
  const nowDrivers = S.drivers.filter(d => d.current && d.teams.includes(team));
  const legends = S.drivers.filter(d => !nowDrivers.includes(d) && Object.values(d.seasons || {}).some(t => t.split(" / ").includes(team)))
    .sort((a, b) => b.stats["Race wins"] - a.stats["Race wins"] || b.stats["Race starts"] - a.stats["Race starts"]).slice(0, 12);
  const btn = (d) => el("button", { class: "pick", style: `--c1:${teamColors(d.team)[0]}`, onclick: () => { setFav(team, d.id); closeModal(); beep(988); vibrate(SELECT); } },
    spriteCanvas(d, 2), el("span", {}, d.name.toUpperCase(), el("br"), el("span", { class: "small" }, `${d.stats["Race wins"]} wins`)));
  const results = el("div", { class: "pick-grid" });
  const search = el("input", { class: "search", placeholder: "...or search any driver since 1950" });
  search.oninput = () => {
    results.innerHTML = "";
    const q = norm(search.value.trim());
    if (q.length < 2) return;
    S.drivers.filter(d => norm(d.name).includes(q)).sort((a, b) => b.stats["Race wins"] - a.stats["Race wins"]).slice(0, 12)
      .forEach(d => results.append(btn(d)));
  };
  openModal(el("div", { class: "onboard" },
    el("div", { class: "step" }, "PLAYER 1 · STEP 2 / 2"),
    el("h2", {}, `${team.toUpperCase()}: PICK YOUR DRIVER`),
    nowDrivers.length ? el("h3", {}, "2026 DRIVERS") : null,
    el("div", { class: "pick-grid" }, nowDrivers.map(btn)),
    legends.length ? el("h3", {}, "TEAM LEGENDS") : null,
    el("div", { class: "pick-grid" }, legends.map(btn)),
    search, results,
    el("button", { class: "btn", style: "margin-top:12px", onclick: openOnboarding }, "‹ BACK TO TEAMS")));
}

// ---------------------------------------------------------------- init

async function init() {
  initGate();                 // sign-in page or straight in, while the app loads underneath
  try { await document.fonts.load('10px "Press Start 2P"'); } catch (e) {}
  Anim.start();
  $("#modal .close").onclick = closeModal;
  $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
  // Fire every first-paint request at once instead of waterfalling: standings/tracks don't
  // depend on meta/drivers/teams, so there's no reason to wait for one group before the other.
  const standingsP = loadStandings();
  const tracksP = loadTracks();
  try {
    [S.meta, S.drivers, S.teams] = await Promise.all([api("/api/meta"), api("/api/drivers"), api("/api/teams")]);
  } catch (e) {
    document.body.prepend(el("div", { class: "fatal" }, "Can't reach the server. Start it with: .venv/bin/python webui/server.py"));
    return;
  }
  S.drivers.forEach(d => {
    S.byId[d.id] = d;
    d.teams = d.team.split(" / ");          // e.g. "Racing Bulls / Red Bull" after a mid-season swap
    d.team = d.teams[0];
  });
  if (params.get("fav")) {
    const [team, driver] = params.get("fav").split(",");
    if (S.byId[driver]) { S.fav = { team, driver }; store.set("f1w.fav", S.fav); }
  }
  if (S.fav && !S.byId[S.fav.driver]) S.fav = null;
  $("#dataNote").textContent = `Data through ${S.meta.data_through || "?"} · ${S.drivers.length} drivers`;

  await Promise.all([standingsP, tracksP]);

  S.legendEra = "all";
  try { S.legendCredits = await fetch("legends/credits.json").then(r => r.json()); } catch (e) { S.legendCredits = {}; }
  setupTabs(); setupSportSwitch(); setupMotoGPTicker(); setupAppMode(); applyTheme(); if (ASK_ENABLED) setupAsk(); setupAskCard(); setupAskPage(); setupTracks(); renderDashboard(); renderLegends(); loadHighlights(); loadNews(); setupDrivers(); renderMoments(); renderLiveries(); renderEngines(); setupMovies(); setupLights();
  if (typeof initAuth === "function") initAuth();
  if (S.sport === "motogp") setSport("motogp");
  else if (S.lastF1Tab !== "home") showTab(S.lastF1Tab);        // land back where you left off on refresh
  if (ASK_ENABLED) botSay(S.fav ? `Radio check, ${favDriver().name.split(" ")[0]} here. Ask me anything about F1, from 1950 to today.` :
                 "Welcome to 8-bit F1 World! Pick your team and driver to get started.");
  if (params.get("tab") && (LIVE_ENABLED || params.get("tab") !== "live")) showTab(params.get("tab"));
  if (params.get("driver") && S.byId[params.get("driver")]) {
    const celebrate = openDriver(S.byId[params.get("driver")]);
    if (params.get("celebrate")) setTimeout(celebrate, 300);
  }
  if (ASK_ENABLED && params.get("q")) ask(params.get("q"));
}
init();
