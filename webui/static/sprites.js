// 8-bit sprites and scenes drawn from pixel maps on <canvas>. No image files needed.

const OUTLINE = "#0b0b12";

// ---------------------------------------------------------------- colour helpers

function shade(hex, amt) {            // amt -1..1: darker / lighter
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

function hashNum(str) { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }

function toHex(color) {
  const c = document.createElement("canvas").getContext("2d");
  c.fillStyle = color;
  return c.fillStyle;
}

function teamColors(team) {
  const t = (team || "").toLowerCase();
  if (TEAM_COLORS[t]) return TEAM_COLORS[t];
  const key = Object.keys(TEAM_COLORS).find(k => t.includes(k));
  if (key) return TEAM_COLORS[key];
  return [toHex(`hsl(${hashNum(t || "f1") % 360} 60% 48%)`), "#F0F0F0", "#111111"];
}

function suitColors(team) {
  const t = (team || "").toLowerCase();
  const key = Object.keys(SUIT_COLORS).find(k => t.includes(k));
  return key ? SUIT_COLORS[key] : teamColors(team);
}

function driverPalette(driver) {
  const suit = suitColors(driver.team);
  const nat = (driver.info && driver.info.Nationality) || "";
  const helmet = HELMETS[driver.id] || FLAGS[nat] || [toHex(`hsl(${hashNum(driver.id) % 360} 65% 50%)`), "#F0F0F0", "#111111"];
  const look = driverLook(driver);
  const [Q, q] = SKIN[look.skin] || SKIN.light;
  const R = HAIR[look.hair] || look.hair;
  const accent = suit[2] === suit[0] ? suit[1] : suit[2];
  return {
    id: driver.id, look,
    H: helmet[0], I: shade(helmet[0], 0.45), h: shade(helmet[0], -0.32),
    S: helmet[1], A: helmet[2],
    V: "#141c2e", v: "#8fd0ff",
    Q, q, R, r: shade(R, R === HAIR.black ? 0.18 : -0.25), E: "#1a1220", e: ["brown", "dark", "tan"].includes(look.skin) ? "#f4f4f4" : Q,
    m: shade(q, -0.2), n: shade(R, -0.1), z: mix(q, R, 0.45),
    B: suit[0], b: shade(suit[0], -0.3), P: suit[1], T: accent, W: "#f4f4f4",
    G: shade(suit[0], -0.15), g: shade(suit[1], -0.05),
    F: "#1c1c24", K: OUTLINE,
    flag: FLAGS[nat] || helmet,
  };
}

// ---------------------------------------------------------------- primitives

function px(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x * s), Math.round(y * s), Math.ceil(s), Math.ceil(s));
}
function rect(ctx, x, y, w, h, s, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x * s), Math.round(y * s), Math.ceil(w * s), Math.ceil(h * s));
}
function drawMap(ctx, map, ox, oy, s, pal) {
  for (let y = 0; y < map.length; y++) {
    const row = map[y];
    for (let x = 0; x < row.length; x++) {
      const col = pal[row[x]];
      if (col) px(ctx, ox + x, oy + y, s, col);
    }
  }
}

// ---------------------------------------------------------------- driver (front view, 20x26)
// Chibi style: a big bare head (hair, eyes, brows) over a team-livery race suit.
// Roles: K outline, R/r hair + shade, Q/q skin + shade, E eyes, m mouth, n beard,
// B/b suit + shade, P suit stripes, T chest logo (team accent), W sponsor patch, F boots/belt.

const SUIT_BODY = [
  "......KBBqqBBK......",   // 12 collar
  "....KBBBBBBBBBBK....",   // 13 shoulders
  "....KBPBBTTBBPbK....",
  "....KBPBWTTBBPbK....",
  "....KBPBBTTBBPbK....",
  "....KBPBBBBBBPbK....",
  "....KFFFFWWFFFFK....",   // 18 belt
  "....KPBBBBBBBBPK....",
  "....KPBBbKKBBbPK....",
  "....KPBBbKKBBbPK....",
  "....KPBBbKKBBbPK....",
  "....KPBBbKKBBbPK....",
  "...KFFFFFKKFFFFFK...",   // 24 boots
  "...KKKKKKKKKKKKKK...",
];

// Base face (rows 0-11); hair styles paint over it.
const FACE = [
  "......KKKKKKKK......",
  "....KKRRRRRRRRKK....",
  "...KRRRRRRRRRRRRK...",
  "...KRRRRRRRRRRRRK...",
  "...KRRRrRRRRrRRRK...",
  "...KRQQQQQQQQQQRK...",
  "..KqQRRQQQQQQRRQqK..",
  "..KqQQeEQQQQEeQQqK..",
  "..KqQQQEQQQQEQQQqK..",
  "...KQQQQQQQQQQQQK...",
  "...KQQQQQmmQQQQQK...",
  "....KqQQQQQQQQqK....",
];

// Per-style edits: [row, string] replacements (whole rows) applied over FACE.
const HAIR_STYLES = {
  short: {},
  swept: { 4: "...KRRRRRRRRRrrRK...", 5: "...KRRRQQQQQQQQRK..." },          // side-swept fringe
  fringe: { 5: "...KRrRRrRRrRRrRK...", 6: "..KqRRRRQQQQRRRRqK.." },        // full fringe over the brows
  curly: { 0: ".....KKKKKKKKKK.....", 1: "...KKRrRRrRRrRRKK...", 2: "..KRrRRrRRrRRrRRK...",
           3: "..KRRrRRrRRrRRrRRK..", 4: "..KRrRRrRRrRRrRRrK..", 5: "..KRRQrQQrQQrQRRK..." },
  buzz: { 1: "....KKrrrrrrrrKK....", 2: "...KrrrrrrrrrrrrK...", 3: "...KrrrrrrrrrrrrK...",
          4: "...KQQQQQQQQQQQQK...", 5: "...KQQQQQQQQQQQQK..." },
  long: { 5: "..KRRQQQQQQQQQQRRK..", 6: "..KRQRRQQQQQQRRQRK..", 7: "..KRQQeEQQQQEeQQRK..",
          8: "..KRQQQEQQQQEQQQRK..", 9: "..KRQQQQQQQQQQQQRK..", 10: "..KRQQQQQmmQQQQQRK..",
          11: "..KRRKqQQQQQQqKRRK.." },
  locs: { 0: "....K.KKKKKKKK.K....", 1: "...KRKRRRRRRRRKRK...", 2: "..KRRRRrRRRRrRRRRK..",
          3: "..KRrRRRRrRRRRRrRK..", 4: "..KRRRrRRRRRRrRRRK..", 5: "..KRrRQQQQQQQQRrRK..",
          6: "..KRRRRQQQQQQRRRRK..", 7: "..KRreQEQQQQEQerRK..", 8: "..KRRQQEQQQQEQQRRK..",
          9: "..KRrQQQQQQQQQQrRK..", 10: "..KRRQQQQmmQQQQRRK..", 11: "..KRrKqQQQQQQqKrRK.." },
  bald: { 1: "....KKQQQQQQQQKK....", 2: "...KQQQQQQQQQQQQK...", 3: "...KQQQQQQQQQQQQK...",
          4: "...KQQQQQQQQQQQQK...", 5: "...KQQQQQQQQQQQQK...", 6: "..KqQRRQQQQQQRRQqK.." },
};
// Facial hair painted over the lower face (only skin pixels change).
const BEARDS = {
  beard: { 9: "....n..........n....", 10: "....nnnnnnnnnnnn....", 11: "......nnnnnnnn......" },
  stubble: { 9: "....z..........z....", 10: "....zzzzzzzzzzzz....", 11: "......zzzzzzzz......" },
  moustache: { 9: "........nnnn........" },
};
const SKIN = { light: ["#f6cfaa", "#dba47e"], fair: ["#ffd9bd", "#e8ac8c"], olive: ["#e4b386", "#c08b5c"],
               tan: ["#c98e5f", "#a46d43"], brown: ["#9a633d", "#7a4a2b"], dark: ["#6e4329", "#52301d"] };
const HAIR = { black: "#1a1412", darkbrown: "#3d2516", brown: "#64401f", lightbrown: "#8f6136",
               blond: "#d9b25e", ginger: "#b4592a", grey: "#9c9c9c", white: "#e6e6e6" };

const _mapCache = {};
function driverMap(look, crouch) {
  const key = `${look.style}|${look.beard || ""}|${crouch ? 1 : 0}`;
  if (_mapCache[key]) return _mapCache[key];
  const face = FACE.slice();
  const style = HAIR_STYLES[look.style] || HAIR_STYLES.short;
  for (const [r, row] of Object.entries(style)) face[r] = row;
  const beard = BEARDS[look.beard];
  if (beard) for (const [r, row] of Object.entries(beard))
    face[r] = [...face[r]].map((c, i) => (row[i] !== "." && "Qqme".includes(c)) ? (c === "m" && row[i] === "z" ? "m" : row[i]) : c).join("");
  let map = face.concat(SUIT_BODY);
  if (crouch) map = map.filter((_, i) => i !== 21 && i !== 22);    // shorter legs
  return (_mapCache[key] = map);
}

// Default look for drivers without one in DRIVER_LOOKS: a stable mix of hair colours/styles.
function driverLook(driver) {
  const L = (typeof DRIVER_LOOKS !== "undefined" && DRIVER_LOOKS[driver.id]) || {};
  const h = hashNum(driver.id || "x");
  return {
    skin: L.skin || "light",
    hair: L.hair || ["darkbrown", "brown", "black", "lightbrown", "blond", "darkbrown"][h % 6],
    style: L.style || ["short", "swept", "short", "fringe", "curly", "buzz"][(h >> 4) % 6],
    beard: L.beard || null,
  };
}

// Arm paths per pose: each point is the left pixel of a 2-px-wide arm segment.
// The last two points are the glove.
function armPose(pose, f) {
  const downL = [[2, 13], [2, 14], [2, 15], [2, 16], [2, 17], [2, 18], [2, 19], [2, 20]];
  const downR = [[16, 13], [16, 14], [16, 15], [16, 16], [16, 17], [16, 18], [16, 19], [16, 20]];
  const upL = [[3, 13], [3, 12], [2, 11], [2, 10], [1, 9], [1, 8], [1, 7], [1, 6]];
  const upR = [[15, 13], [15, 12], [16, 11], [16, 10], [17, 9], [17, 8], [17, 7], [17, 6]];
  const straightR = [[16, 13], [16, 12], [16, 11], [16, 10], [16, 9], [16, 8], [16, 7], [16, 6], [16, 5], [16, 4]];
  const bentR = [[16, 13], [17, 12], [17, 11], [17, 10], [16, 9], [16, 8]];
  const mir = (pts) => pts.map(([x, y]) => [18 - x, y]);
  const wingsL = [[2, 13], [1, 13], [0, 12], [-1, 12], [-2, 12], [-3, 11], [-4, 11], [-5, 11]];
  const wingsHighL = [[2, 13], [1, 12], [0, 11], [-1, 11], [-2, 10], [-3, 9], [-4, 9], [-5, 8]];
  const halfL = [[2, 13], [1, 14], [0, 15], [-1, 15], [-2, 16], [-3, 16]];          // arms opening out
  const elbowL = [[2, 13], [1, 13], [0, 12], [0, 11], [1, 10], [1, 9]];               // fist up by the helmet
  const fingerL = [[3, 13], [2, 12], [1, 11], [0, 10], [0, 9], [0, 8], [0, 7], [0, 6], [0, 5], [0, 4]];
  const flexL = [[2, 13], [1, 13], [0, 13], [-1, 13], [-1, 12], [-1, 11], [-1, 10], [-1, 9]];
  const flexLowL = [[2, 13], [1, 13], [0, 14], [-1, 14], [-1, 13], [-1, 12], [-1, 11], [-1, 10]];
  const crossL = [[3, 13], [4, 14], [5, 15], [6, 15], [7, 15], [8, 15]];
  const crossR = [[15, 13], [14, 14], [13, 14], [12, 14], [11, 14], [10, 14]];
  switch (pose) {
    // ---- poses traced from the user's win-celebration clips
    case "wings": return { l: wingsL, r: mir(wingsL) };                       // Russell: arms out flat
    case "wingsHigh": return { l: wingsHighL, r: mir(wingsHighL) };
    case "armsHalf": return { l: halfL, r: mir(halfL) };
    case "elbowL": return { l: elbowL, r: downR };                              // Leclerc: fist to the helmet
    case "fingerL": return { l: fingerL, r: downR, finger: [0, 3 - (f % 2)] };  // Leclerc: finger to the sky
    case "flex": return { l: flexL, r: mir(flexL) };                            // Verstappen: double fist pump
    case "flexLow": return { l: flexLowL, r: mir(flexLowL) };
    case "cross": return { l: crossL, r: crossR };                              // Hamilton: arms across
    case "fistUpR": return { l: downL, r: straightR };
    case "stand": return { l: downL, r: downR };
    case "up": case "jump": case "leap": return { l: upL, r: upR };
    case "fist": return { l: downL, r: f % 2 ? straightR : bentR };
    case "wave": return { l: downL, r: f % 2 ? upR : [[15, 13], [15, 12], [15, 11], [15, 10], [14, 9], [14, 8], [14, 7], [14, 6]] };
    case "finger": return { l: downL, r: straightR, finger: [16, 3 - (f % 2)] };
    case "thumbs": return { l: downL, r: [[16, 14], [17, 14], [18, 14], [19, 14], [20, 14], [21, 14]], thumb: [21, 13 - (f % 2)] };
    case "flag": return { l: [[3, 13], [3, 12], [4, 11], [4, 10], [5, 9], [5, 8]], r: [[15, 13], [15, 12], [14, 11], [14, 10], [13, 9], [13, 8]], flag: f % 2 };
    case "shoey": return { l: downL, r: [[16, 13], [16, 12], [15, 11], [14, 10], [13, 9], [13, 8]], shoe: f % 2 };
    default: return { l: downL, r: downR };
  }
}

// Draw a driver with top-left at (ox, oy) in sprite pixels; s = pixel size.

// ---------------------------------------------------------------- hand-made driver sprites
// Pixel sprites cut from the user's reference artwork (webui/static/sprites/drivers/*.png).
// rig.json says where the arms are, so the arms can swing at the shoulder for celebrations.
const RIGGED = {};

// A rigged sprite from an image or canvas: the body without arms, and each arm cut out so it
// can rotate about the shoulder.
function rigEntry(R, img) {
  const part = (x0, x1, y0, y1, cutArms) => {
    const c = document.createElement("canvas"); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
    const g = c.getContext("2d"); g.drawImage(img, -x0, -y0);
    if (cutArms) {                                  // body without the arms
      g.clearRect(R.armL[0], R.torso[0], R.armL[1] - R.armL[0] + 1, R.torso[1] - R.torso[0] + 1);
      g.clearRect(R.armR[0], R.torso[0], R.armR[1] - R.armR[0] + 1, R.torso[1] - R.torso[0] + 1);
    }
    return c;
  };
  return { ...R, img,
    body: part(0, R.w - 1, 0, R.h - 1, true),
    armLImg: part(R.armL[0], R.armL[1], R.torso[0], R.torso[1]),
    armRImg: part(R.armR[0], R.armR[1], R.torso[0], R.torso[1]) };
}

(function loadRigged() {
  fetch("sprites/drivers/rig.json").then(r => r.ok ? r.json() : {}).then(rig => {
    for (const [id, R] of Object.entries(rig)) {
      const img = new Image();
      img.onload = () => { RIGGED[id] = rigEntry(R, img); };
      img.src = `sprites/drivers/${id}.png`;
    }
  }).catch(() => {});
})();

// ---------------------------------------------------------------- card-style sprites for everyone else
// Drivers without card art get one built from the card sprites: a head with a similar hairstyle,
// recoloured to their hair / skin / eyes, on the McLaren body recoloured to their team's suit.
const CARD = {
  skin: { fair: [240, 176, 146], light: [234, 170, 136], olive: [208, 148, 110], tan: [188, 130, 94], brown: [150, 98, 66], dark: [108, 68, 46] },
  hair: { black: [30, 26, 26], darkbrown: [66, 44, 32], brown: [96, 64, 42], lightbrown: [132, 94, 60], darkblond: [158, 122, 78],
          blond: [206, 172, 112], ginger: [176, 92, 48], grey: [150, 150, 152], white: [222, 222, 222] },
  eyes: { brown: [86, 54, 34], dark: [42, 30, 26], blue: [78, 124, 176], grey: [104, 116, 120], green: [84, 120, 84] },
  heads: { short: ["max-verstappen", "george-russell", "alexander-albon"], swept: ["carlos-sainz-jr", "charles-leclerc"],
           fringe: ["isack-hadjar", "oscar-piastri"], curly: ["lando-norris", "kimi-antonelli"], buzz: ["lance-stroll", "george-russell"],
           long: ["charles-leclerc"], locs: ["lewis-hamilton"], bald: ["lance-stroll"] },
  body: "lando-norris",            // papaya suit with dark trim: one main colour, easy to recolour
};
const _cardCache = new Map(), _donorCache = new Map();
const lum3 = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const hexRgb = (h) => { const n = parseInt(String(h).replace("#", ""), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)));
const scaleTo = (target, l, ref) => target.map(v => clamp255(v * l / ref));
// shade a colour by a relative brightness t (1 = as is): towards white above 1, towards black below
const shadeTo = (c, t) => t >= 1 ? c.map(v => clamp255(v + (255 - v) * Math.min(1, (t - 1) * 0.6)))
                                 : c.map(v => clamp255(v * (1 - (1 - t) * 0.85)));
const isSkinPx = (r, g, b) => r > 120 && r - b > 30 && g > b - 5 && r > g;
function hsvOf(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [((h * 60 + 360) % 360) / 360, mx ? d / mx : 0, mx / 255];
}
const median = (a) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

// a donor card sprite as pixels, mirrored to face the wanted way (wide 3/4-view arm on that side)
function donor(id, wantLeft) {
  const key = id + (wantLeft ? "L" : "R");
  if (_donorCache.has(key)) return _donorCache.get(key);
  const D = RIGGED[id]; if (!D) return null;
  const facesLeft = (D.armL[1] - D.armL[0]) >= (D.armR[1] - D.armR[0]);
  const flip = facesLeft !== wantLeft;
  const c = document.createElement("canvas"); c.width = D.w; c.height = D.h;
  const g = c.getContext("2d");
  if (flip) { g.translate(D.w, 0); g.scale(-1, 1); }
  g.drawImage(D.img, 0, 0);
  const px = g.getImageData(0, 0, D.w, D.h).data;
  const m = (r) => [D.w - 1 - r[1], D.w - 1 - r[0]];
  const rig = flip ? { w: D.w, h: D.h, torso: D.torso, armL: m(D.armR), armR: m(D.armL), legs: m(D.legs) }
                   : { w: D.w, h: D.h, torso: D.torso, armL: D.armL, armR: D.armR, legs: D.legs };
  const out = { px, rig, w: D.w, h: D.h };
  _donorCache.set(key, out);
  return out;
}

// recolour a donor head (rows < rows) in place: skin, hair (incl. brows) and irises
function recolorHead(px, w, rows, skin, hair, eyes) {
  const cols = [], white = new Set();
  for (let y = 0; y < rows; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; if (!px[i + 3]) continue;
    const c = [px[i], px[i + 1], px[i + 2]];
    if (Math.min(...c) > 185 && Math.max(...c) - Math.min(...c) < 45) white.add(y * w + x);
    else cols.push([y * w + x, c, lum3(c)]);
  }
  // Otsu split of brightness: the bright side is skin, the dark side hair / brows / beard
  let best = -1, thr = 120;
  for (let t = 60; t < 200; t += 2) {
    const lo = cols.filter(p => p[2] < t), hi = cols.filter(p => p[2] >= t);
    if (lo.length < 5 || hi.length < 5) continue;
    const ml = lo.reduce((a, p) => a + p[2], 0) / lo.length, mh = hi.reduce((a, p) => a + p[2], 0) / hi.length;
    const v = lo.length * hi.length * (ml - mh) ** 2;
    if (v > best) { best = v; thr = t; }
  }
  const skinSet = new Set(cols.filter(p => p[2] >= thr && isSkinPx(...p[1])).map(p => p[0]));
  const iris = new Set();
  for (const k of white) for (const dx of [-1, 1, -2, 2]) {
    const q = k + dx;
    if (Math.floor(q / w) === Math.floor(k / w) && !white.has(q) && !skinSet.has(q) && px[q * 4 + 3]) iris.add(q);
  }
  const sref = median(cols.filter(p => skinSet.has(p[0])).map(p => p[2])) || 180;
  const hairPx = cols.filter(p => !skinSet.has(p[0]) && !iris.has(p[0]));
  const href = Math.max(20, median(hairPx.map(p => p[2])));
  const put = (k, c) => { px[k * 4] = c[0]; px[k * 4 + 1] = c[1]; px[k * 4 + 2] = c[2]; };
  for (const p of cols) {
    if (skinSet.has(p[0])) put(p[0], scaleTo(skin, p[2], sref));
    else if (iris.has(p[0])) put(p[0], eyes);
    else put(p[0], scaleTo(hair, p[2], href));
  }
  return { white, skinSet };
}

function addFacialHair(px, w, rows, white, skinSet, kind, hair, skin) {
  if (!white.size) return;
  const ys = [...white].map(k => Math.floor(k / w)), xs = [...white].map(k => k % w);
  const eyeY = Math.max(...ys), cx = Math.round((Math.min(...xs) + Math.max(...xs)) / 2);
  const dark = scaleTo(hair, 1, 1.15);
  const put = (x, y, c) => { const k = y * w + x; if (y < rows && px[k * 4 + 3]) { px[k * 4] = c[0]; px[k * 4 + 1] = c[1]; px[k * 4 + 2] = c[2]; } };
  if (kind === "moustache" || kind === "beard") {
    for (let x = cx - 4; x <= cx + 4; x++) put(x, eyeY + 4, dark);
    put(cx - 4, eyeY + 5, dark); put(cx + 4, eyeY + 5, dark);
  }
  if (kind === "beard" || kind === "stubble") {                       // the jaw: skin pixels below the mouth line
    const mix = kind === "beard" ? 0.8 : 0.4;
    for (let y = eyeY + 5; y < rows; y++) for (let x = 0; x < w; x++) {
      if (!skinSet.has(y * w + x)) continue;
      if (kind === "beard" && y === eyeY + 5 && Math.abs(x - cx) < 2) continue;    // keep the mouth
      put(x, y, skin.map((v, i) => clamp255(v * (1 - mix) + hair[i] * mix * 0.9)));
    }
  }
}

// The card sprite for a palette (driverPalette / legendPalette), or null while the donors load.
function cardSprite(pal) {
  if (!pal || !pal.id || !pal.look) return null;
  const key = `${pal.id}|${pal.B}|${pal.P}`;
  if (_cardCache.has(key)) return _cardCache.get(key);
  const look = pal.look, h = hashNum(pal.id);
  const heads = (CARD.heads[look.style] || CARD.heads.short).filter(id => RIGGED[id]);
  if (!heads.length || !RIGGED[CARD.body]) return null;
  const wantLeft = ((h >> 3) & 1) === 0;
  const H = donor(heads[h % heads.length], wantLeft), B = donor(CARD.body, wantLeft);
  const th = H.rig.torso[0], tb = B.rig.torso[0];
  const skin = CARD.skin[look.skin] || CARD.skin.light;
  const hair = CARD.hair[look.hair] || (String(look.hair || "").startsWith("#") ? hexRgb(look.hair) : CARD.hair.darkbrown);
  const eyes = CARD.eyes[look.eyes] || (["blond", "ginger", "lightbrown"].includes(look.hair) && look.skin === "fair" ? CARD.eyes.blue : CARD.eyes.brown);

  // head
  const hp = new Uint8ClampedArray(H.px);
  const { white, skinSet } = recolorHead(hp, H.w, th, skin, hair, eyes);
  if (look.beard) addFacialHair(hp, H.w, th, white, skinSet, look.beard, hair, skin);

  // body: papaya -> suit colour, dark trim -> second colour, hands -> the driver's skin
  const bp = new Uint8ClampedArray(B.px);
  const c1 = hexRgb(pal.B), c2raw = hexRgb(pal.P || pal.B);
  const c2 = lum3(c2raw) > 225 && lum3(c1) > 200 ? shadeTo(c1, 0.55) : c2raw;     // white-on-white: use a darker trim
  const main = [], trim = [], faceSkin = [];
  for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
    const i = (y * B.w + x) * 4; if (!bp[i + 3]) continue;
    const r = bp[i], g = bp[i + 1], b = bp[i + 2], l = lum3([r, g, b]), [hu, sa] = hsvOf(r, g, b);
    if (y < tb) { if (isSkinPx(r, g, b) && l > 120) faceSkin.push(l); continue; }
    if (sa > 0.45 && hu > 0.02 && hu < 0.14 && l > 60 && !(isSkinPx(r, g, b) && sa < 0.6)) main.push([i, l]);
    else if (sa < 0.3 && l >= 34 && l < 95) trim.push([i, l]);
    else if (isSkinPx(r, g, b) && l > 110) {
      const c = scaleTo(skin, l, 0); bp[i] = c[0];                              // placeholder, set below
      trim.push([i, -l]);
    }
  }
  const refMain = median(main.map(p => p[1])) || 139, refFace = median(faceSkin) || 180;
  for (const [i, l] of main) { const c = shadeTo(c1, l / refMain); bp[i] = c[0]; bp[i + 1] = c[1]; bp[i + 2] = c[2]; }
  for (const [i, l] of trim) {
    const c = l < 0 ? scaleTo(skin, -l, refFace) : shadeTo(c2, l / 52);
    bp[i] = c[0]; bp[i + 1] = c[1]; bp[i + 2] = c[2];
  }

  // compose: head rows from the head donor, the rest from the body donor
  const w = Math.max(H.w, B.w), hx = (w - H.w) >> 1, bx = (w - B.w) >> 1, hgt = th + (B.h - tb);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = hgt;
  const g = cv.getContext("2d"), img = g.createImageData(w, hgt), o = img.data;
  for (let y = 0; y < th; y++) for (let x = 0; x < H.w; x++) {
    const si = (y * H.w + x) * 4, di = (y * w + x + hx) * 4;
    for (let k = 0; k < 4; k++) o[di + k] = hp[si + k];
  }
  for (let y = tb; y < B.h; y++) for (let x = 0; x < B.w; x++) {
    const si = (y * B.w + x) * 4, di = ((th + y - tb) * w + x + bx) * 4;
    for (let k = 0; k < 4; k++) o[di + k] = bp[si + k];
  }
  g.putImageData(img, 0, 0);
  const sh = (r) => [r[0] + bx, r[1] + bx];
  const R = { w, h: hgt, torso: [th, th + B.rig.torso[1] - tb], armL: sh(B.rig.armL), armR: sh(B.rig.armR), legs: sh(B.rig.legs) };
  const entry = rigEntry(R, cv);
  _cardCache.set(key, entry);
  return entry;
}

// Arm angles per pose in degrees, [left, right]: 0 = hanging down, 90 = straight out
// sideways, 180 = straight up; negative = swung in across the body.
function rigAngles(pose, f) {
  switch (pose) {
    case "wings": return [90, 90];
    case "wingsHigh": return [118, 118];
    case "armsHalf": return [40, 40];
    case "elbowL": return [145, 0];
    case "fingerL": return [178, 0];
    case "flex": return [150, 150];
    case "flexLow": return [125, 125];
    case "cross": return [-38, -38];
    case "fistUpR": case "finger": return [0, 178];
    case "up": case "jump": case "leap": case "flag": return [165, 165];
    case "fist": return [0, f % 2 ? 178 : 140];
    case "wave": return [0, f % 2 ? 150 : 175];
    case "thumbs": return [0, 95];
    case "shoey": return [0, 160];
    default: return [0, 0];
  }
}

// Draw a rigged sprite in the same 20x26 footprint as the drawn drivers (feet on row 26).
function drawRigged(ctx, R, ox, oy, s, pose, f, opts) {
  const lift = opts.lift !== undefined ? opts.lift : ((pose === "jump" || pose === "leap") ? [0, 3, 5, 3][f % 4] : 0);
  const u = s * 26 / R.h;                               // canvas px per sprite pixel
  const squash = opts.crouch ? 0.92 : 1;
  const breathe = pose === "idle" && f % 6 === 5 ? u : 0;
  const bottom = (oy + 26 - lift) * s;
  const W = R.w * u, H = R.h * u * squash;
  const left = Math.round((ox + 10) * s - W / 2), top = Math.round(bottom - H + breathe);
  if (opts.shadow !== false) {
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    const sw = Math.max(6, 14 - lift) * s;
    ctx.fillRect(Math.round((ox + 10) * s - sw / 2), Math.round((oy + 26) * s), Math.round(sw), Math.ceil(s));
  }
  ctx.save();
  ctx.imageSmoothingEnabled = u < 2.5;                  // small sizes: smooth like the reference render
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(R.body, left, top, W, H);
  const [aL, aR] = rigAngles(pose, f);
  const sy = squash;
  const arm = (canvas, x0, x1, deg, isLeft) => {
    const aw = (x1 - x0 + 1) * u, ah = (R.torso[1] - R.torso[0] + 1) * u * sy;
    const px_ = left + ((x0 + x1 + 1) / 2) * u, py_ = top + (R.torso[0] + 2) * u * sy;   // shoulder pivot
    ctx.save();
    ctx.translate(Math.round(px_), Math.round(py_));
    ctx.rotate((isLeft ? deg : -deg) * Math.PI / 180);
    ctx.drawImage(canvas, -aw / 2, -2 * u * sy, aw, ah);
    ctx.restore();
  };
  arm(R.armLImg, R.armL[0], R.armL[1], aL, true);
  arm(R.armRImg, R.armR[0], R.armR[1], aR, false);
  ctx.restore();
}

// opts: { lift: px off the ground, crouch: bool, shadow: bool }
function drawDriver(ctx, ox, oy, s, pal, pose = "idle", f = 0, opts = {}) {
  if (pal.id) {
    const R = RIGGED[pal.id] || cardSprite(pal);       // exact card art, or one built in the card style
    if (R) return drawRigged(ctx, R, ox, oy, s, pose, f, opts);
  }
  const lift = opts.lift !== undefined ? opts.lift : ((pose === "jump" || pose === "leap") ? [0, 3, 5, 3][f % 4] : 0);
  const breathe = pose === "idle" && f % 6 === 5 ? 1 : 0;
  const crouch = opts.crouch ? 2 : 0;
  const y0 = oy - lift + breathe + crouch;
  if (opts.shadow !== false) {
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(Math.round((ox + 3) * s), Math.round((oy + 26) * s), Math.round(Math.max(6, 14 - lift) * s), Math.ceil(s));
  }
  drawMap(ctx, driverMap(pal.look || { style: "short" }, opts.crouch), ox, y0, s, pal);
  if (pose === "idle" && f % 23 === 7) { px(ctx, ox + 7, y0 + 7, s, pal.Q); px(ctx, ox + 12, y0 + 7, s, pal.Q); }  // blink
  const a = armPose(pose, f);
  for (const side of ["l", "r"]) {                 // arm outline
    const pts = a[side];
    pts.forEach(([x, y], i) => {
      px(ctx, ox + x - 1, y0 + y, s, OUTLINE); px(ctx, ox + x + 2, y0 + y, s, OUTLINE);
      if (i === pts.length - 1) { px(ctx, ox + x, y0 + y - 1, s, OUTLINE); px(ctx, ox + x + 1, y0 + y - 1, s, OUTLINE);
                                  px(ctx, ox + x, y0 + y + 1, s, OUTLINE); px(ctx, ox + x + 1, y0 + y + 1, s, OUTLINE); }
    });
  }
  for (const side of ["l", "r"]) {
    const pts = a[side];
    pts.forEach(([x, y], i) => {
      const glove = i >= pts.length - 2;
      px(ctx, ox + x, y0 + y, s, glove ? pal.g : pal.B);
      px(ctx, ox + x + 1, y0 + y, s, glove ? shade(pal.g, -0.25) : pal.b);
    });
  }
  if (a.finger) {
    const [fx, fy] = a.finger;
    px(ctx, ox + fx - 1, y0 + fy, s, OUTLINE); px(ctx, ox + fx + 1, y0 + fy, s, OUTLINE);
    px(ctx, ox + fx - 1, y0 + fy - 1, s, OUTLINE); px(ctx, ox + fx + 1, y0 + fy - 1, s, OUTLINE); px(ctx, ox + fx, y0 + fy - 2, s, OUTLINE);
    px(ctx, ox + fx, y0 + fy, s, pal.g); px(ctx, ox + fx, y0 + fy - 1, s, pal.g);
  }
  if (a.thumb) px(ctx, ox + a.thumb[0], y0 + a.thumb[1], s, pal.g);
  if (a.flag !== undefined) {
    const [c1, c2, c3] = pal.flag;
    for (let x = 0; x < 13; x++) for (let y = 0; y < 7; y++) {
      const c = y < 2 ? c1 : y < 5 ? c2 : c3;
      px(ctx, ox + 4 + x, y0 - 9 + y + ((x + a.flag) % 4 < 2 ? 0 : 1), s, c);
    }
    for (let y = -9; y < 9; y++) px(ctx, ox + 17, y0 + y, s, "#c8a27a");
  }
  if (a.shoe !== undefined) {
    const sy = y0 + 5 + a.shoe;
    for (let x = 9; x < 14; x++) px(ctx, ox + x, sy + 1, s, "#4a2c14");
    for (let x = 10; x < 13; x++) px(ctx, ox + x, sy, s, "#6b4220");
    px(ctx, ox + 9, sy - 1, s, "#ffe066"); px(ctx, ox + 8, sy - 2 - a.shoe, s, "#ffe066"); px(ctx, ox + 9, sy - 3, s, "#fff3b0");
  }
}

// ---------------------------------------------------------------- win celebrations (sequences)
// Traced from the user's clips in webui/win_actions/. Each step: [pose, frames, opts]
// (one frame = one animation tick, ~110 ms). opts: crouch, hop (jump height),
// at: "car" (standing on the car), jump: true (arc from the car to the ground),
// loop: true (the sequence repeats from here).
const CELEB_SEQS = {
  "charles-leclerc": { name: "Finger to the sky", steps: [
    ["stand", 2], ["elbowL", 4], ["fingerL", 10, { loop: true }], ["elbowL", 2], ["fingerL", 6]] },
  "george-russell": { name: "Wings out", steps: [
    ["stand", 2], ["armsHalf", 2], ["wings", 3], ["wingsHigh", 5, { loop: true }], ["wings", 4]] },
  "max-verstappen": { name: "Jump off the car", steps: [
    ["stand", 4, { at: "car" }], ["stand", 3, { at: "car", crouch: true }], ["up", 6, { jump: true }],
    ["stand", 2, { crouch: true }], ["flex", 3, { loop: true }], ["flexLow", 3]] },
  "lewis-hamilton": { name: "Jump & fist pump", steps: [
    ["cross", 3, { loop: true }], ["cross", 2, { crouch: true }], ["up", 5, { hop: 6 }], ["fistUpR", 3], ["up", 2, { hop: 3 }]] },
};

// Where a celebration is at tick t. withCar: the scene has a car to stand on / jump from.
function celebState(id, t, withCar) {
  const seq = CELEB_SEQS[id];
  if (!seq) {
    const pose = CELEBRATIONS[id] || "wave";
    return { pose, lift: (pose === "jump" || pose === "leap") ? [0, 3, 5, 3][t % 4] : 0 };
  }
  const steps = seq.steps.filter(([, , o = {}]) => withCar || (!o.at && !o.jump));
  let loopIdx = steps.findIndex(([, , o = {}]) => o.loop); if (loopIdx < 0) loopIdx = 0;
  const total = steps.reduce((n, st) => n + st[1], 0);
  const loopStart = steps.slice(0, loopIdx).reduce((n, st) => n + st[1], 0);
  if (t >= total) t = loopStart + (t - total) % Math.max(1, total - loopStart);
  let acc = 0;
  for (const [pose, n, o = {}] of steps) {
    if (t < acc + n) {
      const p = (t - acc) / n;
      return { pose, crouch: !!o.crouch, at: o.at, jump: !!o.jump, p,
               lift: o.hop ? Math.round(Math.sin(Math.PI * p) * o.hop) : 0 };
    }
    acc += n;
  }
  return { pose: "stand", lift: 0 };
}
function celebName(id) {
  if (CELEB_SEQS[id]) return CELEB_SEQS[id].name;
  return CELEBRATION_NAMES[CELEBRATIONS[id] || "wave"] || "Celebration";
}
// Draw a driver celebrating, t ticks into the celebration (no car interaction).
function drawCelebrating(ctx, ox, oy, s, pal, id, t, f) {
  const st = celebState(id, t, false);
  drawDriver(ctx, ox, oy, s, pal, st.pose, f, { crouch: st.crouch, lift: st.lift });
}

// ---------------------------------------------------------------- cars (side view facing right, 48x14)

// Modern car: traced from the user's pixel-art template (89x22). Letters are colour
// roles, not colours: P/p = team primary + shade, S/s = team secondary + shade,
// A = team accent (sponsor patch), K = outline, W/w = tyre, y = tyre marking,
// G/g = greys (airbox, floor). The helmet is drawn on top in the cockpit.
const CAR_W = 89, CAR_H = 22;
const CAR_MODERN = [
  "...............................KKKKKK....................................................",
  "...KKKKKKKK...KKKKKKK........KKppKggK....................................................",
  "...KSSSSSSKKKKKgggggK......KKPPPKggggK...................................................",
  "...KSKSSKSKPKPKpGGKGK....KKPPPPPKggggK...................................................",
  "...KSPPSSKPpPppppGGK...KKPPPPPPPKgppgK...................................................",
  "...KSSPSSKKKKKKKKKGK.KKPPPgPgPgPKgppgK...KKKK....KK......................................",
  "...KSSSSKssSSSSsssKKKPPPPPPPPPPPKggggK...KPPPK..KpKKKKKKKKKKKKKK.........................",
  "...KSSSSKKKKKKKWGKKPPPPgPggPgggPKggggK...KKKPK.KpKSSSSSSSSPPPPpPKK.......................",
  "...KSSSKppppppKKKsPPPPggPggPgPgPpKggggK....KKPKKKSSSSSSSSSSPPPPPPPKK.....................",
  "...KKKKKKKKppKKsSSPPPPPPPPPPPPPPPpKKKKKKKKKKKKKKSSSsKKKKKKKsPPPPPPPPKKKKKKKK.............",
  "...KwwwwwKKKKsSSSSSPPPPPPPPPPPPPPPPPPPPPPPPPgPgPgSsKwwwwwKKKsPPPPPPPPPKKKKKKK............",
  "..KwWWWyywKKKKKKKKKKKKKKKKKKKKKKKKKKKKGGPPPPPPPPPgKwWWWyywKKKKKPKPPPPPSAKKKKKK...........",
  ".KwWWWWWWygKKKSSSSSSPPPPPPPPPPPPPPPPpppppppggggggKwWWWwWWywKKKpppPPPPPSAAAKKKKK..........",
  "KWWWWKKKWWywKKKSSSSSPPPPPPSSSSSPPPPPpKKKKKKKggggKWWWWKKKWWywKKKpKKpPPPPSgASPKKKKK........",
  "KWWWKKKKKWywKKKsssssspppppSAAASPPPPPpKGGGGggggggKWWWKKKKKWywKKKpKPKKpPPPSSPPPPKKWKK......",
  "KWWWKKWKKWWwKKKSSSSSSPPPPPSAAASPPPPPpKGWGgggggggKWWWKKWKKWWwKKKpKPPPKKpPPPPPPPPPKGGKK....",
  "KWyWKKKKKWWwKKKSSSSSSSPPPPSsAsSPPPPPpKGGggggggggKWyWKKKKKWWwKKKpKpPPPPKKpPPPPPPPPKGGGKK..",
  "KWyWWKKKWWWwKKKssssssspppppsssppppppgKGgggggggggKWyWWKKKWWWwKKKpKppPPPPPKKKKKKKKKKKKKGGKK",
  ".KWyWWwWWWwKKKKsssssssspppppppppppppgKKKKKKKGGGGKKWyWWWwWWWKKKppKpKKPKPPPKPPPPPPPPPPPGGGK",
  "..KWyyWWWwKKKKKKKGWWGGGWGGWGGGGGGGGGGKKKKKKKWGGGKKKWyyWWWWKKKKKKKppppPPPPKKKKKKKWWGGGGGGK",
  "...KWWwWwKKK...KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKWWWwWKKK....KKKKKKKKKKKKK..KKKKKKKKKK",
  "....KKKKKKK..........KKKKKKK........................KKKKKKK..........KKKKKKK.............",
];
const CAR_CLASSIC = [
  "................................................",
  "................................................",
  "................................................",
  "......................KKKK......................",
  ".....................KHHHhK.....................",
  "........KKKKKKKKKKKKKKHHHHKKKKKKKKKKKKK.........",
  "......KKPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPKK......",
  ".....KPPSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSPPKK....",
  "....KPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPK...",
  "....KppppppppppppppppppppppppppppppppppppppK....",
  ".....KKWWWWWWKKKKKKKKKKKKKKKKKKKKWWWWWWKKK......",
  ".......WWwwWW....................WWwwWW.........",
  ".......WWWWWW....................WWWWWW.........",
  "........WWWW......................WWWW..........",
];

const HELMET_IN_CAR = [["..KKK..", 4], [".KHHhK.", 5], [".KVVHK.", 6]];

// Draw a car with its top-left at (ox, oy); it is CAR_W x CAR_H sprite pixels at scale s.
function drawCar(ctx, ox, oy, s, colors, helmet, f = 0, classic = false, opts = {}) {
  const P = colors[0], S = colors[1];
  const A = colors[2] === "#111111" ? "#2a2a33" : colors[2];
  if (classic) {                                   // 1950s-60s cigar, scaled to the modern car's length
    const k = CAR_W / 48, cs = s * k;
    const pal = { K: OUTLINE, P, p: shade(P, -0.35), S, A, W: "#16161c", w: f % 2 ? "#5a5a66" : "#2e2e38",
                  H: helmet[0], h: helmet[1] || helmet[0] };
    drawMap(ctx, CAR_CLASSIC, ox / k, (oy + CAR_H) / k - 14, cs, pal);
    return;
  }
  const spin = f % 2;
  const pal = { K: OUTLINE, P, p: shade(P, -0.18), S, s: shade(S, -0.3), A,
                W: spin ? "#3a3e54" : "#34384c", w: spin ? "#34384c" : "#60647c", y: "#e8be3c",
                G: "#484848", g: "#8c8c8c" };
  drawMap(ctx, CAR_MODERN, ox, oy, s, pal);
  const hp = { K: OUTLINE, H: helmet[0], h: helmet[1] || shade(helmet[0], -0.3), V: "#141c2e" };
  for (const [line, y] of HELMET_IN_CAR)
    for (let i = 0; i < line.length; i++) { const c = hp[line[i]]; if (c) px(ctx, ox + 38 + i, oy + y, s, c); }
  if (opts.sparks && f % 2 === 0) {                // floor sparks under the rear
    for (let i = 0; i < 5; i++) px(ctx, ox - 1 - ((f * 3 + i * 5) % 9), oy + CAR_H - 2 + (i % 2), s, i % 2 ? "#ffd200" : "#ff7a1a");
  }
}

// ---------------------------------------------------------------- scenery

const SKY = ["#0f1030", "#1a1747", "#2c1f5e", "#4a2368", "#7a2f6b", "#b8476a", "#e8705a"];
const CROWD = ["#e10600", "#ffd200", "#f4f4f4", "#00d2be", "#ff8000", "#3a7bff", "#7b2cbf", "#3ddc5a"];

// Layered race-track scene. scroll: animate parallax. opts.sun / opts.stand
function drawScene(ctx, w, h, s, f, scroll = true, opts = {}) {
  const sp = scroll ? f : 0;
  const tarmac = h - 10;                                       // top of the tarmac
  const standTop = tarmac - 14;
  // sky bands
  const skyH = standTop;
  SKY.forEach((c, i) => rect(ctx, 0, Math.floor(i * skyH / SKY.length), w, Math.ceil(skyH / SKY.length) + 1, s, c));
  // stars
  for (let i = 0; i < 14; i++) {
    const x = (i * 37 + 11) % w, y = (i * 11) % Math.max(4, Math.floor(skyH / 3));
    if ((i + (f >> 2)) % 5) px(ctx, x, y, s, i % 3 ? "#9aa3c7" : "#f4f4f4");
  }
  // sun
  if (opts.sun !== false) {
    const cx = Math.floor(w * 0.72), cy = standTop - 3, r = Math.max(6, Math.floor(h / 6));
    for (let y = -r; y <= 0; y++) for (let x = -r; x <= r; x++) {
      if (x * x + y * y <= r * r && !((y + r) % 3 === 2 && y > -r / 2)) px(ctx, cx + x, cy + y, s, y < -r / 2 ? "#ffd27a" : "#ff8a5c");
    }
  }
  // mountains (slow parallax)
  for (let x = 0; x < w; x++) {
    const wx = x + Math.floor(sp * 0.25);
    const m = Math.floor(4 + 3 * Math.sin(wx * 0.11) + 2 * Math.sin(wx * 0.037 + 1) + (hashNum(String(wx % 97)) % 2));
    rect(ctx, x, standTop - m, 1, m, s, "#241a4a");
  }
  // grandstand with crowd
  if (opts.stand !== false) {
    rect(ctx, 0, standTop, w, 11, s, "#2b2f45");
    rect(ctx, 0, standTop, w, 1, s, "#4a5070");
    const off = Math.floor(sp * 0.6);
    for (let y = 1; y < 9; y += 2) for (let x = 0; x < w; x += 2) {
      const wx = x + off;
      const k = hashNum(`${wx},${y}`) % CROWD.length;
      const jump = ((wx + y + (f >> 1)) % 11 === 0) ? -1 : 0;   // a few fans jumping
      px(ctx, x, standTop + y + jump, s, CROWD[k]);
      px(ctx, x, standTop + y + 1 + jump, s, "#c89070");
    }
    for (let x = 0; x < w; x += 16) rect(ctx, x - (off % 16), standTop - 2, 1, 13, s, "#1a1d2e");   // pillars
  }
  // sponsor boards
  const boardOff = Math.floor(sp * 1.2) % 24;
  for (let x = -24; x < w + 24; x += 24) {
    const cols = [["#e10600", "#f4f4f4"], ["#ffd200", "#111"], ["#00d2be", "#111"], ["#1e2a5a", "#ffd200"]][((x + 240) / 24 | 0) % 4];
    rect(ctx, x - boardOff, tarmac - 3, 22, 3, s, cols[0]);
    for (let i = 2; i < 20; i += 2) if (hashNum(String(i + x)) % 3) px(ctx, x - boardOff + i, tarmac - 2, s, cols[1]);
  }
  // tarmac
  rect(ctx, 0, tarmac, w, h - tarmac, s, "#33333f");
  for (let i = 0; i < w; i += 3) px(ctx, (i * 7 + (sp * 2)) % w, tarmac + 2 + (i % 6), s, "#3d3d4b");
  // kerbs
  const k = (sp * 2) % 8;
  for (let x = -8; x < w + 8; x += 8) {
    rect(ctx, x - k, tarmac, 4, 2, s, "#e10600");
    rect(ctx, x - k + 4, tarmac, 4, 2, s, "#f4f4f4");
  }
  // racing line dashes
  for (let x = -14; x < w + 14; x += 14) rect(ctx, x - ((sp * 3) % 14), h - 2, 6, 1, s, "#8c8ca0");
}
// Clean scene: stepped vertical gradient, a few floating pixel squares, a flat track.
// The style of the app: lots of empty space, one gradient, thin black lines.
const GRAD_A = "#e10600", GRAD_B = "#ff8a2a";
function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return "#" + ((1 << 24) + (ch(16) << 16) + (ch(8) << 8) + ch(0)).toString(16).slice(1);
}
function drawCleanScene(ctx, w, h, s, f, opts = {}) {
  const from = opts.from || GRAD_A, to = opts.to || GRAD_B;
  const bands = 10, ground = opts.ground === false ? h : h - (opts.groundH || 6);
  for (let i = 0; i < bands; i++) rect(ctx, 0, Math.floor(i * ground / bands), w, Math.ceil(ground / bands) + 1, s, mix(from, to, i / (bands - 1)));
  if (opts.decor !== false) {                                  // floating pixel squares
    for (let i = 0; i < 7; i++) {
      const x = (hashNum("d" + i) % (w - 4)), y = (hashNum("y" + i) % Math.max(4, ground - 10)) + 2;
      const bob = ((f >> 2) + i) % 4 === 0 ? 1 : 0;
      rect(ctx, x, y - bob, i % 3 ? 1 : 2, i % 3 ? 1 : 2, s, "rgba(255,255,255,0.55)");
    }
  }
  if (opts.ground !== false) {
    rect(ctx, 0, ground, w, h - ground, s, "#ececE8".toLowerCase());
    rect(ctx, 0, ground, w, 1, s, "#111111");
    if (opts.kerb) {
      const k = opts.scroll === false ? 0 : (f * 2) % 8;
      for (let x = -8; x < w + 8; x += 8) { rect(ctx, x - k, ground + 1, 4, 1, s, "#e10600"); rect(ctx, x - k + 4, ground + 1, 4, 1, s, "#ffffff"); }
    }
    if (opts.dashes !== false) {
      const d = opts.scroll === false ? 0 : (f * 3) % 14;
      for (let x = -14; x < w + 14; x += 14) rect(ctx, x - d, h - 2, 5, 1, s, "#c9c9c2");
    }
  }
}

// backwards-compatible name
const drawTrack = (ctx, w, h, s, f, scroll = true) => drawScene(ctx, w, h, s, f, scroll, { sun: true });

function confetti(ctx, w, h, s, f, colors) {
  for (let i = 0; i < 40; i++) {
    const x = (i * 37 + f * (1 + i % 3)) % w;
    const y = (i * 13 + f * (2 + i % 2)) % (h - 10);
    px(ctx, x, y, s, colors[i % colors.length]);
    if (i % 3 === 0) px(ctx, x + 1, y, s, colors[(i + 1) % colors.length]);
  }
}

function drawTrophy(ctx, x, y, s) {
  const T = ["KKKKKKKKK", "KYYYYYYYK", "YKYYYYYKY", "YKYYyYYKY", ".KYYYYYK.", "..KYYYK..", "...KYK...", "...KYK...", "..KKKKK..", "..KyyyK..", ".KKKKKKK."];
  drawMap(ctx, T, x, y, s, { K: OUTLINE, Y: "#ffd200", y: "#c99a00" });
}

// ---------------------------------------------------------------- team badge (logo fallback)

function teamSlug(name) {
  return (name || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// The user's logo (static/logos/<slug>.png) if present, else an 8-bit shield.
function teamBadge(team, size = 28) {
  const wrap = document.createElement("span");
  wrap.className = "badge";
  wrap.style.setProperty("--badge-size", size + "px");
  const slug = teamSlug(team);
  wrap.dataset.team = slug;
  const [c1, c2] = teamColors(team);
  const fallback = () => {
    wrap.innerHTML = "";
    const c = document.createElement("canvas");
    c.width = c.height = 14;
    const g = c.getContext("2d");
    const shield = ["KKKKKKKKKKKKKK", "KLLLLLLLLLLLLK", "KL1111111111dK", "K111111111111K", "K222222222222K",
                    "K111111111111K", "K111111111111K", "K222222222222K", "K11111111111dK", ".K1111111111K.",
                    "..K11111111K..", "...K111111K...", "....K1111K....", ".....KKKK....."];
    drawMap(g, shield, 0, 0, 1, { K: OUTLINE, 1: c1, 2: c2, L: shade(c1, 0.35), d: shade(c1, -0.3) });
    wrap.appendChild(c);
    const t = document.createElement("b");
    t.textContent = (team || "?").replace(/[^A-Za-z ]/g, "").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
    t.style.color = c2 === "#111111" ? "#f4f4f4" : c2;
    wrap.appendChild(t);
  };
  if (team) {
    const img = new Image();
    img.alt = team;
    img.onload = () => {
      wrap.innerHTML = ""; wrap.appendChild(img); wrap.classList.add("logo");
    };
    img.onerror = fallback;
    fallback();
    img.src = `logos/${slug}.png?v=smooth`;
  } else fallback();
  return wrap;
}

// ---------------------------------------------------------------- animation loop

const Anim = {
  items: new Map(),
  visible: new Set(),
  frame: 0,
  observer: null,
  add(canvas, draw) {
    this.items.set(canvas, draw);
    if (!this.observer) {
      this.observer = new IntersectionObserver(entries => {
        for (const e of entries) e.isIntersecting ? this.visible.add(e.target) : this.visible.delete(e.target);
      });
    }
    this.observer.observe(canvas);
    draw(this.frame);
  },
  remove(canvas) { this.items.delete(canvas); this.visible.delete(canvas); this.observer && this.observer.unobserve(canvas); },
  start() {
    let last = 0;
    const tick = (t) => {
      if (t - last > 110) {            // ~9 fps: 8-bit choppy on purpose
        last = t; this.frame++;
        for (const c of this.visible) {
          if (!c.isConnected) { this.remove(c); continue; }
          const d = this.items.get(c); if (d) d(this.frame);
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },
};

function makeCanvas(w, h, s, cls) {
  const c = document.createElement("canvas");
  c.width = w * s; c.height = h * s;
  if (cls) c.className = cls;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  return [c, g];
}
