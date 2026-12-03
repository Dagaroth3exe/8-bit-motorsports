// 8-bit 3D track maps: real circuit outlines (bacinger/f1-circuits, MIT) on a floating
// pixel-art island seen from a tilted camera: cliffs, hills, pine forests, lakes, city blocks,
// sea foam and clouds, a pixel-art landmark per venue and a car lapping the circuit.

// ---------------------------------------------------------------- venue scenes
// ground: grass | desert | city | night | park.  water: ellipses {lat, lon, rx, ry} in metres.
// sea: {side: n|s|e|w, lat|lon: boundary}.  island: water beyond `island` cells from the track.
// landmarks: {kind, lat, lon} at real coordinates, or {kind, at: "start", dx, dy} near the start line,
// or {kind, frac: [x, y]} as a fraction of the map.
const TRACK_SCENES = {
  "las-vegas": { ground: "night", landmarks: [{ kind: "sphere", lat: 36.1209, lon: -115.1617 }],
                 note: "The Sphere, the 112 m LED globe the circuit wraps around" },
  "marina-bay": { ground: "night", water: [{ lat: 1.2845, lon: 103.8585, rx: 380, ry: 260 }],
                  landmarks: [{ kind: "mbs", lat: 1.2834, lon: 103.8607 }, { kind: "ferris", lat: 1.2893, lon: 103.8631 }],
                  note: "Marina Bay Sands and the Singapore Flyer over the bay" },
  "suzuka": { ground: "grass", trees: 0.6, landmarks: [{ kind: "ferris", frac: [0.12, 0.3] }],
              note: "The Ferris wheel of the circuit's amusement park" },
  "montreal": { ground: "park", island: 6, landmarks: [{ kind: "biosphere", frac: [0.88, 0.18] }],
                note: "Island circuit on the St Lawrence, next to the Biosphere dome" },
  "monaco": { ground: "city", water: [{ lat: 43.7348, lon: 7.4258, rx: 230, ry: 170 }],
              sea: { side: "e", lon: 7.4305 },
              landmarks: [{ kind: "casino", lat: 43.7394, lon: 7.4279 }, { kind: "yachts", lat: 43.7349, lon: 7.4258 }],
              note: "The harbour, the yachts and the Casino" },
  "yas-marina": { ground: "night", water: [{ lat: 24.4694, lon: 54.6068, rx: 230, ry: 150 }],
                  landmarks: [{ kind: "yashotel", lat: 24.4672, lon: 54.6034 }],
                  note: "The W Yas Island hotel and its LED gridshell over the track" },
  "austin": { ground: "grass", trees: 0.3, landmarks: [{ kind: "cotatower", at: "start", dx: 10, dy: -14 }],
              note: "The red Observation Tower" },
  "baku": { ground: "city", sea: { side: "s", lat: 40.3555 },
            landmarks: [{ kind: "flametowers", lat: 40.3594, lon: 49.8265 }],
            note: "Old-city walls, the Caspian Sea and the Flame Towers" },
  "miami": { ground: "grass", landmarks: [{ kind: "stadium", lat: 25.958, lon: -80.2389 }],
             note: "Wrapped around the Hard Rock Stadium" },
  "mexico-city": { ground: "park", landmarks: [{ kind: "stadium", lat: 19.4048, lon: -99.0905 }],
                   note: "The stadium section through the Foro Sol" },
  "melbourne": { ground: "park", water: [{ lat: -37.8465, lon: 144.9705, rx: 260, ry: 600 }],
                 landmarks: [{ kind: "skyline", frac: [0.5, 0.06] }], note: "Albert Park lake, city skyline behind" },
  "silverstone": { ground: "grass", trees: 0.2, landmarks: [{ kind: "wing", at: "start", dx: 0, dy: -8 }],
                   note: "The Silverstone Wing pit complex" },
  "spa-francorchamps": { ground: "grass", trees: 1.4, landmarks: [], note: "The Ardennes forest" },
  "monza": { ground: "park", trees: 1.2, landmarks: [{ kind: "grandstand", at: "start", dx: 0, dy: -7 }],
             note: "The royal park and the main grandstand" },
  "zandvoort": { ground: "grass", sea: { side: "w", lon: 4.5365 }, dunes: true, landmarks: [],
                 note: "Dunes beside the North Sea" },
  "spielberg": { ground: "grass", trees: 0.5, landmarks: [{ kind: "bull", frac: [0.18, 0.2] }],
                 note: "Styrian hills and the giant bull statue" },
  "hungaroring": { ground: "grass", trees: 0.6, landmarks: [{ kind: "grandstand", at: "start", dx: 0, dy: -7 }],
                   note: "A natural amphitheatre" },
  "jeddah": { ground: "night", sea: { side: "w", lon: 39.0985 }, landmarks: [{ kind: "fountain", frac: [0.06, 0.4] }],
              note: "The Red Sea corniche and King Fahd's Fountain" },
  "lusail": { ground: "desert", landmarks: [{ kind: "floodlights", frac: [0.5, 0.5] }], night: true,
              note: "Floodlit desert circuit" },
  "bahrain": { ground: "desert", landmarks: [{ kind: "sakhir", frac: [0.72, 0.62] }], night: true,
               note: "Sakhir tower in the desert" },
  "shanghai": { ground: "grass", landmarks: [{ kind: "shanghaiwings", at: "start", dx: 0, dy: -6 }],
                note: "The wing-shaped grandstand bridges" },
  "catalunya": { ground: "grass", trees: 0.4, landmarks: [{ kind: "grandstand", at: "start", dx: 0, dy: -7 }],
                 note: "Montmeló, outside Barcelona" },
  "madring": { ground: "city", landmarks: [{ kind: "skyline", frac: [0.82, 0.08] }],
               note: "Around the IFEMA exhibition centre in Madrid" },
  "interlagos": { ground: "city", landmarks: [{ kind: "skyline", frac: [0.5, 0.06] }],
                  note: "In the middle of São Paulo" },
  "sepang": { ground: "grass", palms: true, landmarks: [{ kind: "grandstand", at: "start", dx: 0, dy: -7 }],
              note: "Palm-lined Malaysian circuit" },
  "imola": { ground: "park", trees: 1.0, landmarks: [], note: "Along the Santerno river" },
  "indianapolis": { ground: "grass", landmarks: [{ kind: "grandstand", at: "start", dx: 0, dy: -7 }],
                    note: "The Brickyard's oval and infield" },
};

// ---------------------------------------------------------------- geometry

function projectTrack(coords, W, H, margin) {
  const lat0 = coords.reduce((a, c) => a + c[1], 0) / coords.length;
  const k = Math.cos(lat0 * Math.PI / 180);
  const m = coords.map(([lon, lat]) => [lon * 111320 * k, -lat * 110540]);
  const xs = m.map(p => p[0]), ys = m.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min((W - 2 * margin) / (maxX - minX || 1), (H - 2 * margin) / (maxY - minY || 1));
  const offX = (W - (maxX - minX) * scale) / 2, offY = (H - (maxY - minY) * scale) / 2;
  const toCell = (lon, lat) => [(lon * 111320 * k - minX) * scale + offX, (-lat * 110540 - minY) * scale + offY];
  return { pts: coords.map(([lon, lat]) => toCell(lon, lat)), toCell, metresPerCell: 1 / scale };
}

function rasterLine(a, b, cb) {
  let [x0, y0] = a.map(Math.round), [x1, y1] = b.map(Math.round);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) { cb(x0, y0); if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
}

// distance (in cells) from every cell to the track centre line, via BFS
function distanceField(W, H, pts) {
  const d = new Float32Array(W * H).fill(1e9);
  const q = [];
  for (let i = 0; i < pts.length - 1; i++) rasterLine(pts[i], pts[i + 1], (x, y) => {
    if (x >= 0 && y >= 0 && x < W && y < H && d[y * W + x] > 0) { d[y * W + x] = 0; q.push(y * W + x); }
  });
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % W, y = (i / W) | 0, v = d[i] + 1;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx; if (d[j] > v) { d[j] = v; q.push(j); }
    }
  }
  return d;
}

const hash2 = (x, y) => { let h = (x * 374761393 + y * 668265263) >>> 0; h = (h ^ (h >>> 13)) * 1274126177 >>> 0; return (h ^ (h >>> 16)) >>> 0; };

// ---------------------------------------------------------------- landmark sprites (bottom-centre at x, y)

const LM = {
  sphere(g, x, y, s, f) {
    const r = 7, cx = x, cy = y - r - 1, mode = ((f / 24) | 0) % 3;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const d2 = dx * dx + dy * dy; if (d2 > r * r) continue;
      let c;
      if (d2 > (r - 1) * (r - 1)) c = "#111";
      else if (mode === 0) {                                   // the eyeball
        const ix = dx - Math.round(2 * Math.sin(f / 9)), iy = dy;
        c = ix * ix + iy * iy <= 4 ? (ix * ix + iy * iy <= 1 ? "#111" : "#2a7fff") : (dy < -3 && (dx + dy + 20) % 3 === 0 ? "#ff6a6a" : "#f4f4f4");
      } else if (mode === 1) {                                 // emoji
        c = "#ffd23a";
        if ((dy === -2 && (dx === -2 || dx === 2)) || (dy === 2 && Math.abs(dx) <= 2) || (dy === 1 && Math.abs(dx) === 3)) c = "#111";
      } else {                                                 // globe
        const land = Math.sin((dx + f * 0.3) * 0.9) + Math.cos(dy * 0.8) > 0.6;
        c = land ? "#3ec46d" : "#2266cc";
      }
      if ((dx + dy) % 2 === 0 && d2 <= (r - 1) * (r - 1)) c = shade(c === "#111" ? "#222222" : c, 0.12);
      px(g, cx + dx, cy + dy, s, c);
    }
    rect(g, cx - 3, y - 1, 7, 1, s, "#333");
  },
  mbs(g, x, y, s, f) {
    for (let t = 0; t < 3; t++) {
      const tx = x - 8 + t * 6;
      rect(g, tx, y - 15, 4, 15, s, "#d9d4c4"); rect(g, tx + 3, y - 15, 1, 15, s, "#b8b2a0");
      for (let wy = y - 13; wy < y - 1; wy += 2) for (let wx = tx; wx < tx + 3; wx++)
        if (hash2(wx, wy + ((f >> 3) % 2)) % 3) px(g, wx, wy, s, "#ffe58a");
    }
    rect(g, x - 11, y - 17, 21, 2, s, "#c9c4b4"); rect(g, x - 11, y - 17, 21, 1, s, "#111");
    for (let i = 0; i < 4; i++) px(g, x - 9 + i * 5, y - 18, s, "#3ec46d");
  },
  ferris(g, x, y, s, f) {
    const r = 8, cx = x, cy = y - r - 3;
    for (let a = 0; a < 64; a++) { const t = a / 64 * Math.PI * 2; px(g, cx + Math.round(Math.cos(t) * r), cy + Math.round(Math.sin(t) * r), s, "#e8e8ee"); }
    for (let k = 0; k < 8; k++) {
      const t = k / 8 * Math.PI * 2 + f * 0.06;
      for (let i = 1; i < r; i += 2) px(g, cx + Math.round(Math.cos(t) * i), cy + Math.round(Math.sin(t) * i), s, "#9aa0b0");
      px(g, cx + Math.round(Math.cos(t) * r), cy + Math.round(Math.sin(t) * r) + 1, s, ["#ff4d4d", "#ffd23a", "#3ec46d", "#2a7fff"][k % 4]);
    }
    for (let i = 0; i < r + 3; i++) { px(g, cx - Math.round(i / 2), cy + i, s, "#777"); px(g, cx + Math.round(i / 2), cy + i, s, "#777"); }
  },
  biosphere(g, x, y, s) {
    const r = 8;
    for (let dy = -r; dy <= 0; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r) continue;
      const edge = dx * dx + dy * dy > (r - 1) * (r - 1);
      px(g, x + dx, y + dy - 1, s, edge || (dx + dy) % 3 === 0 || (dx - dy) % 3 === 0 ? "#cfd6e0" : "#8ab4d8");
    }
  },
  casino(g, x, y, s) {
    rect(g, x - 7, y - 6, 15, 6, s, "#e6d4b0"); rect(g, x - 7, y - 7, 15, 1, s, "#b89a64");
    for (let i = -5; i <= 5; i += 2) rect(g, x + i, y - 5, 1, 3, s, "#8a6a3a");
    for (const dx of [-6, 6]) { rect(g, x + dx - 1, y - 10, 3, 3, s, "#6aa88a"); px(g, x + dx, y - 11, s, "#6aa88a"); }
  },
  yachts(g, x, y, s, f) {
    for (let i = 0; i < 4; i++) {
      const bx = x - 6 + i * 4, by = y - 2 + (i % 2) * 2, bob = ((f >> 2) + i) % 2;
      rect(g, bx, by + bob, 3, 1, s, "#f4f4f4"); px(g, bx + 1, by - 1 + bob, s, "#f4f4f4"); px(g, bx + 1, by - 2 + bob, s, "#999");
    }
  },
  yashotel(g, x, y, s, f) {
    rect(g, x - 10, y - 4, 21, 4, s, "#2b2f3d");
    for (let dx = -10; dx <= 10; dx++) for (let dy = -7; dy <= -4; dy++) {
      if ((dx + dy) % 2 === 0) px(g, x + dx, y + dy, s, `hsl(${(f * 12 + dx * 15) % 360} 90% 62%)`);
    }
  },
  cotatower(g, x, y, s) {
    rect(g, x - 1, y - 19, 3, 19, s, "#111");
    rect(g, x, y - 18, 1, 18, s, "#cc2222");
    for (let i = 0; i < 6; i++) { px(g, x - 1 - (i >> 1), y - 17 + i * 2, s, "#e04444"); px(g, x + 1 + (i >> 1), y - 17 + i * 2, s, "#e04444"); }
    rect(g, x - 2, y - 19, 5, 1, s, "#f4f4f4");
  },
  flametowers(g, x, y, s, f) {
    [[-6, 14], [0, 17], [6, 12]].forEach(([dx, h], k) => {
      for (let i = 0; i < h; i++) {
        const w = Math.max(1, Math.round(3 * Math.sin(Math.PI * (i + 1) / (h + 1))));
        rect(g, x + dx - (w >> 1), y - i - 1, w, 1, s, ((i + (f >> 1) + k) % 4 < 2) ? "#ff6a1a" : "#ffb21a");
      }
    });
  },
  stadium(g, x, y, s) {
    for (let dy = -5; dy <= 5; dy++) for (let dx = -9; dx <= 9; dx++) {
      const e = (dx * dx) / 81 + (dy * dy) / 25;
      if (e > 1) continue;
      px(g, x + dx, y + dy - 6, s, e > 0.55 ? ((dx + dy) % 2 ? "#c8c8cc" : "#a8a8b0") : "#4caf50");
    }
  },
  skyline(g, x, y, s, f) {
    [[-14, 7], [-11, 11], [-8, 6], [-5, 14], [-2, 9], [1, 16], [4, 8], [7, 12], [10, 6], [13, 10]].forEach(([dx, h], i) => {
      rect(g, x + dx, y - h, 3, h, s, i % 2 ? "#5c6070" : "#6e7386");
      for (let wy = y - h + 1; wy < y - 1; wy += 2) if (hash2(dx, wy) % 2) px(g, x + dx + 1, wy, s, "#ffe58a");
    });
  },
  wing(g, x, y, s) {
    rect(g, x - 13, y - 4, 27, 5, s, "#111");
    rect(g, x - 12, y - 3, 25, 3, s, "#c8ccd6");
    for (let i = -12; i <= 12; i++) px(g, x + i, y - 4 - Math.round(2 * Math.sin((i + 12) / 24 * Math.PI)), s, "#e8ecf4");
  },
  grandstand(g, x, y, s) {
    for (let i = 0; i < 4; i++) rect(g, x - 9 + i, y - 1 - i, 19 - 2 * i, 1, s, ["#e10600", "#f4f4f4", "#2a7fff", "#ffd23a"][i]);
    rect(g, x - 10, y - 6, 21, 1, s, "#555");
  },
  bull(g, x, y, s) {
    const B = ["....KK........", "...KbbK.......", "KKKbbbbKKKKK..", "KbbbbbbbbbbbKK", ".KbbbbbbbbbbbK", "..KbbKKKbbKbK.", "..Kb...Kb..Kb.", "..K....K...K.."];
    drawMap(g, B, x - 7, y - B.length, s, { K: "#1a1a1a", b: "#7a3b1e" });
  },
  fountain(g, x, y, s, f) {
    const h = 14 + (f % 4);
    for (let i = 0; i < h; i++) px(g, x, y - i, s, "#e8f6ff");
    for (let i = 0; i < 5; i++) px(g, x + ((i + f) % 5) - 2, y - h - (i % 2), s, "#cfeaff");
  },
  floodlights(g, x, y, s, f) {},
  sakhir(g, x, y, s) {
    rect(g, x - 2, y - 17, 5, 17, s, "#111"); rect(g, x - 4, y - 21, 9, 5, s, "#111");
    rect(g, x - 1, y - 16, 3, 16, s, "#b9a274"); rect(g, x - 3, y - 20, 7, 3, s, "#f0e2c0"); rect(g, x - 2, y - 21, 5, 1, s, "#c9b68e");
  },
  shanghaiwings(g, x, y, s) {
    for (let i = 0; i < 11; i++) {
      for (const sgn of [-1, 1]) {
        const wx = x + sgn * (10 - i), wy = y - 2 - Math.round(i / 2);
        px(g, wx, wy - 1, s, "#111"); px(g, wx, wy, s, "#e2e8f2"); px(g, wx, wy + 1, s, "#111");
      }
    }
    rect(g, x - 11, y - 1, 23, 2, s, "#111"); rect(g, x - 10, y - 1, 21, 1, s, "#9aa0b0");
  },
};

// ---------------------------------------------------------------- 3D floating-island renderer
// The circuit sits on a floating island seen from a tilted, 3/4 camera: the ground plane is
// squashed vertically (ISO_K), every cell has a height, and south-facing edges are drawn as
// cliff / wall faces. Pine forests, hills, city blocks, lakes, sea foam and clouds around it.

const ISO_K = 0.6;          // vertical foreshortening of the ground plane
const ART_PX = 2;           // output pixels per art pixel

const _rgbCache = new Map();
function rgb32(hex) {                     // "#rrggbb" -> little-endian ABGR for ImageData
  let v = _rgbCache.get(hex);
  if (v === undefined) {
    const n = parseInt(hex.slice(1), 16);
    v = ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
    _rgbCache.set(hex, v);
  }
  return v;
}

function vnoise(x, y, cell, seed) {      // smooth value noise, 0..1
  const gx = x / cell, gy = y / cell, x0 = Math.floor(gx), y0 = Math.floor(gy);
  const h = (a, b) => (hash2(a + seed * 131 + 1000, b + seed * 71 + 1000) % 1000) / 1000;
  let tx = gx - x0, ty = gy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = h(x0, y0) + (h(x0 + 1, y0) - h(x0, y0)) * tx;
  const b = h(x0, y0 + 1) + (h(x0 + 1, y0 + 1) - h(x0, y0 + 1)) * tx;
  return a + (b - a) * ty;
}

function bfsFrom(W, H, isSeed) {          // 4-neighbour distance to the nearest seed cell
  const d = new Float32Array(W * H).fill(1e9), q = [];
  for (let i = 0; i < W * H; i++) if (isSeed(i)) { d[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % W, v = d[i] + 1;
    if (x > 0 && d[i - 1] > v) { d[i - 1] = v; q.push(i - 1); }
    if (x < W - 1 && d[i + 1] > v) { d[i + 1] = v; q.push(i + 1); }
    if (i >= W && d[i - W] > v) { d[i - W] = v; q.push(i - W); }
    if (i < W * (H - 1) && d[i + W] > v) { d[i + W] = v; q.push(i + W); }
  }
  return d;
}

const PALETTES = {
  day: {
    sea: "#4f93ea", sea2: "#63a6f2", foam: "#f4f9ff", foam2: "#a9d3fb", foam3: "#7fbaf6",
    grass: ["#6cc04a", "#62b543", "#7ccd55"], park: ["#5fae43", "#56a23d", "#6dbb4c"],
    desert: ["#e6c88a", "#dcbb79", "#eed49b"], pave: ["#b9b5aa", "#b0aca1", "#c2beb3"],
    lip: "#3f8a2e", earth: ["#d98f58", "#c27443", "#a35a33", "#7c4126"],
    sandEarth: ["#e6b273", "#cf9558", "#b07a42", "#8a5c30"],
    lake: "#3c86dc", lake2: "#5a9ff0", beach: "#ecdcaa",
    asphalt: "#50505c", edge: "#2a2a33", kerbR: "#e10600", kerbW: "#f4f4f4",
    pine: ["#58bd4d", "#2f8f3d", "#1f6531", "#6b4226"],
    roofs: ["#d6cfc0", "#c4bfb3", "#c97a5a", "#aeb4bf", "#e0d6bd"], wall: "#a8a397", win: "#6f8fb4", winLit: "#6f8fb4",
    cloud: ["#ffffff", "#eef4fc", "#d4e3f7", "#b5cbea"],
  },
  night: {
    sea: "#10264f", sea2: "#173467", foam: "#7f9fd0", foam2: "#3b5d97", foam3: "#284a82",
    grass: ["#2d5a2a", "#284f25", "#346a30"], park: ["#2a5428", "#244a22", "#306030"],
    desert: ["#7a6a4c", "#706246", "#857556"], pave: ["#3a3c4c", "#363848", "#40425a"],
    lip: "#1d3d1b", earth: ["#7a5236", "#674430", "#523626", "#3a261c"],
    sandEarth: ["#7f6444", "#6c543a", "#584430", "#423224"],
    lake: "#14305a", lake2: "#1f4278", beach: "#6e6650",
    asphalt: "#6c6f8c", edge: "#d8dae8", kerbR: "#e01010", kerbW: "#f0f0f6",
    pine: ["#2f6a2c", "#1f4d22", "#14361a", "#3a2618"],
    roofs: ["#2a2d3e", "#24283a", "#30344a", "#1d2030"], wall: "#1c1f2e", win: "#2a2f44", winLit: "#ffd970",
    cloud: ["#9fb0cc", "#8798b8", "#6f80a2", "#5a6a8c"],
  },
};

const PINE_BIG = ["..a..", ".aab.", ".abb.", "aabbc", ".abc.", "aabbc", "abbcc", "..t.."];
const PINE_SMALL = [".a.", "aab", ".ab", "abc", ".t."];
const PALM = ["a.a.a", ".aba.", "..t..", "..t..", "..t.."];

const _trackLayerCache = new Map();

function islandLayer(id, track, AW, AH, night) {
  const key = `${id}|${AW}|${AH}|${night ? 1 : 0}`;
  if (_trackLayerCache.has(key)) return _trackLayerCache.get(key);
  const spec = TRACK_SCENES[id] || { ground: "grass", trees: 0.7 };
  const ground = spec.ground || "grass";
  const dark = !!(night || spec.night || ground === "night");
  const pal = dark ? PALETTES.night : PALETTES.day;
  const C = (hex) => rgb32(hex);
  const u = AW / 300;                                  // feature scale
  const CLIFF = Math.max(5, Math.round(AH * 0.075));
  const TW = AW, TH = Math.floor((AH - CLIFF - 8) / ISO_K), N = TW * TH;
  const margin = Math.round(Math.min(TW, TH) * 0.17);
  const P = projectTrack(track.coords, TW, TH, margin);
  const pts = P.pts;
  const dist = distanceField(TW, TH, pts);

  // inside the lap (even-odd fill), so the island is one solid piece
  const inside = new Uint8Array(N);
  for (let y = 0; y < TH; y++) {
    const yy = y + 0.5, xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= yy) !== (b[1] <= yy)) xs.push(a[0] + (yy - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.max(0, Math.ceil(xs[k])); x < Math.min(TW, xs[k + 1]); x++) inside[y * TW + x] = 1;
  }

  // land / lake / sea
  let R = 12 * u + 3;
  if (spec.island) R = Math.min(R, spec.island * 2 * u + 3);
  const seaCell = spec.sea && (spec.sea.lon !== undefined ? P.toCell(spec.sea.lon, 0)[0] : P.toCell(0, spec.sea.lat)[1]);
  const land = new Uint8Array(N), lake = new Uint8Array(N);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const i = y * TW + x;
    const wob = (vnoise(x, y, 16 * u + 4, 1) - 0.5) * 14 * u + (vnoise(x, y, 6 * u + 2, 2) - 0.5) * 5 * u;
    let l = inside[i] || dist[i] <= R + wob;
    if (spec.sea && dist[i] > 2) {
      const sd = spec.sea.side;
      if ((sd === "w" && x < seaCell) || (sd === "e" && x > seaCell) || (sd === "n" && y < seaCell) || (sd === "s" && y > seaCell)) l = false;
    }
    if (x < 1 || y < 1 || x >= TW - 1 || y >= TH - 1) l = false;
    land[i] = l ? 1 : 0;
    if (l && dist[i] > 2) for (const e of spec.water || []) {
      const [cx, cy] = P.toCell(e.lon, e.lat);
      const rx = e.rx / P.metresPerCell, ry = e.ry / P.metresPerCell;
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) lake[i] = 1;
    }
  }
  const edgeDist = bfsFrom(TW, TH, i => !land[i]);        // inland distance from the island edge
  const seaDist = bfsFrom(TW, TH, i => land[i] === 1);     // sea distance from the island

  // landmarks: positions in ground cells (snap off the sea onto land)
  const lms = (spec.landmarks || []).map(lm => {
    let x, y;
    if (lm.lat !== undefined) [x, y] = P.toCell(lm.lon, lm.lat);
    else if (lm.at === "start") { [x, y] = pts[0]; x += (lm.dx || 0) * TW / 150; y += (lm.dy || 0) * TH / 120; }
    else if (lm.frac) { x = lm.frac[0] * TW; y = lm.frac[1] * TH + 0.12 * TH; }
    else { x = TW * 0.85; y = TH * 0.25; }
    x = Math.round(Math.max(14, Math.min(TW - 14, x))); y = Math.round(Math.max(20, Math.min(TH - 4, y)));
    if (lm.kind !== "yachts" && lm.kind !== "floodlights" && !land[y * TW + x]) {   // nearest land cell
      let best = null, bd = 1e9;
      for (let yy = Math.max(1, y - 60); yy < Math.min(TH - 1, y + 60); yy++) for (let xx = Math.max(1, x - 60); xx < Math.min(TW - 1, x + 60); xx++) {
        const j = yy * TW + xx; if (!land[j] || lake[j] || dist[j] < 5 * u + 2) continue;
        const d = (xx - x) ** 2 + (yy - y) ** 2; if (d < bd) { bd = d; best = [xx, yy]; }
      }
      if (best) [x, y] = best;
    }
    return { ...lm, tx: x, ty: y };
  });
  const nearLandmark = (x, y) => lms.some(l => l.kind !== "floodlights" && Math.abs(x - l.tx) < 13 * u + 5 && y > l.ty - 22 * u - 6 && y < l.ty + 6 * u + 3);

  // per-cell surface: top colour, height, face kind (0 earth, 1 wall), tree sprite
  const top = new Uint32Array(N), hgt = new Int16Array(N), face = new Uint8Array(N), tree = new Uint8Array(N);
  const city = ground === "city" || ground === "night";
  const hillStep = Math.max(2, Math.round(3.5 * u + 0.5));
  const bw = Math.max(4, Math.round(10 * u)), bh = Math.max(4, Math.round(9 * u));
  const density = spec.trees !== undefined ? spec.trees : (ground === "desert" ? 0 : 0.5);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const i = y * TW + x;
    if (!land[i]) continue;
    const n = hash2(x, y), tex = n % 9 === 0 ? 1 : (n % 13 === 0 ? 2 : 0);
    if (lake[i]) {
      top[i] = C((x + 2 * y) % 9 === 0 ? pal.lake2 : pal.lake); hgt[i] = -Math.max(2, Math.round(2 * u + 1));
      continue;
    }
    const nearLake = lake[i - 1] || lake[i + 1] || lake[i - TW] || lake[i + TW];
    if (city) {
      const street = x % bw === 0 || y % bh === 0;
      const hb = hash2((x / bw) | 0, (y / bh) | 0);
      const clear = dist[i] - (6 * u + 3);              // keep a open strip along the track, low blocks next to it
      if (clear > 0 && !street && edgeDist[i] > 2 && !nearLandmark(x, y) && hb % 5 !== 0 && (!dark || hb % 4 !== 1)) {
        hgt[i] = Math.max(2, Math.min(Math.round((3 + hb % 7) * u + 2), Math.round(clear * 0.7 + 1))); face[i] = 1;
        top[i] = C(pal.roofs[(hb >>> 3) % pal.roofs.length]);
      } else top[i] = C(hb % 5 === 0 && !street && dist[i] > 5 ? pal.park[tex] : pal.pave[street ? 1 : tex]);
      continue;
    }
    const base = ground === "desert" ? pal.desert : (ground === "park" ? pal.park : pal.grass);
    top[i] = C(nearLake ? pal.beach : base[tex]);
    if (spec.dunes && seaCell !== undefined && Math.abs(x - seaCell) < 22 * u && n % 3) top[i] = C(pal.beach);
    // hills (plateaus) away from the track and the coast
    if (dist[i] > 10 * u + 3 && edgeDist[i] > 6 * u + 2 && !nearLake && !nearLandmark(x, y)) {
      const hv = vnoise(x, y, 26 * u + 6, 3);
      hgt[i] = hv > 0.66 ? 2 * hillStep : (hv > 0.52 ? hillStep : 0);
    }
    // forests in clumps
    if (density && dist[i] > 4 * u + 2 && edgeDist[i] > 1 && !nearLake && !nearLandmark(x, y)) {
      const clump = vnoise(x, y, 20 * u + 5, 4);
      if (clump > 0.42 && hash2(x * 3 + 7, y * 5 + 1) % 1000 < 1000 * Math.min(0.2, 0.17 * density * (clump - 0.36) / 0.6)) tree[i] = u >= 0.8 && n % 3 ? 1 : 2;
    }
    if (spec.palms && dist[i] > 3 && dist[i] < 9 * u + 3 && hash2(x * 7, y * 11) % 1000 < 25) tree[i] = 3;
  }

  // the track: dark edge + kerbs on corners, asphalt, chequered line
  const turn = pts.map((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
    const h1 = Math.atan2(p[1] - a[1], p[0] - a[0]), h2 = Math.atan2(b[1] - p[1], b[0] - p[0]);
    let d = Math.abs(h2 - h1); if (d > Math.PI) d = 2 * Math.PI - d;
    return d;
  });
  const tr = Math.max(2, Math.round(2.4 * u)), ti = Math.max(1, tr - 1);
  const stamp = (cx, cy, r, col) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r + r) continue;
      const x = Math.round(cx) + dx, y = Math.round(cy) + dy;
      if (x < 0 || y < 0 || x >= TW || y >= TH) continue;
      const i = y * TW + x; top[i] = col; hgt[i] = 0; face[i] = 0; tree[i] = 0; land[i] = 1; lake[i] = 0;
    }
  };
  let k = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const corner = turn[i] > 0.35 || turn[i + 1] > 0.35;
    rasterLine(pts[i], pts[i + 1], (x, y) => { k++; stamp(x, y, tr, C(corner ? ((k >> 1) % 2 ? pal.kerbR : pal.kerbW) : pal.edge)); });
  }
  for (let i = 0; i < pts.length - 1; i++) rasterLine(pts[i], pts[i + 1], (x, y) => stamp(x, y, ti, C(pal.asphalt)));
  {
    const [sx, sy] = pts[0], [nx, ny] = pts[Math.min(3, pts.length - 1)];
    const ang = Math.atan2(ny - sy, nx - sx) + Math.PI / 2;
    for (let t = -tr; t <= tr; t++) for (let v = 0; v < 2; v++) {
      const x = Math.round(sx + Math.cos(ang) * t + Math.cos(ang - Math.PI / 2) * v), y = Math.round(sy + Math.sin(ang) * t + Math.sin(ang - Math.PI / 2) * v);
      if (x >= 0 && y >= 0 && x < TW && y < TH) top[y * TW + x] = C((t + v) % 2 ? "#111111" : "#ffffff");
    }
  }

  // ---- rasterise
  const cv = document.createElement("canvas"); cv.width = AW; cv.height = AH;
  const cg = cv.getContext("2d");
  const img = cg.createImageData(AW, AH), buf = new Uint32Array(img.data.buffer);
  const oy = Math.max(3, Math.floor((AH - CLIFF - TH * ISO_K) / 2) + 3);
  const yb = (t) => oy + Math.floor(t * ISO_K);
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < AW && y < AH) buf[y * AW + x] = c; };

  // sea with foam rings around the island's foot
  const cSea = C(pal.sea), cSea2 = C(pal.sea2), cF = [C(pal.foam), C(pal.foam2), C(pal.foam3)];
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
    const ty = Math.floor((y - oy - CLIFF) / ISO_K);
    let c = (hash2(x >> 2, y) % 41 === 0 || hash2((x + 2) >> 2, y) % 41 === 0) ? cSea2 : cSea;
    if (ty >= 0 && ty < TH) {
      const sd = seaDist[ty * TW + x];
      if (sd <= 1.5 * u + 1) c = cF[0];
      else if (sd <= 3 * u + 2) c = (x + y) % 2 ? cF[0] : cF[1];
      else if (sd <= 5 * u + 3) c = cF[1];
      else if (sd <= 8 * u + 4) c = (hash2(x, y) % 3) ? cF[2] : cSea;
      else if (sd <= 11 * u + 5 && hash2(x >> 1, y) % 4 === 0) c = cF[2];
    }
    buf[y * AW + x] = c;
  }

  const earthPal = (ground === "desert" ? pal.sandEarth : pal.earth).map(C), cLip = C(pal.lip);
  const cWall = C(pal.wall), cWallD = C(shade(pal.wall, -0.22)), cWin = C(pal.win), cWinLit = C(pal.winLit);
  const cRim = new Map();
  const rim = (c) => {                          // lighter top edge
    let v = cRim.get(c);
    if (v === undefined) {
      const r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255, L = (z) => Math.min(255, Math.round(z + (255 - z) * 0.28));
      v = ((255 << 24) | (L(b) << 16) | (L(g) << 8) | L(r)) >>> 0; cRim.set(c, v);
    }
    return v;
  };
  const pineCols = pal.pine.map(C);
  const drawSprite = (map, x, y, cols) => {      // bottom-centre at (x, y)
    const w = map[0].length, x0 = x - (w >> 1), y0 = y - map.length + 1;
    for (let r = 0; r < map.length; r++) for (let q = 0; q < w; q++) {
      const ch = map[r][q]; if (ch === ".") continue;
      put(x0 + q, y0 + r, cols["abct".indexOf(ch)]);
    }
  };
  const palmCols = [C(dark ? "#2a6a2a" : "#3fae46"), C(dark ? "#1d4a1f" : "#2b8a36"), 0, C(dark ? "#4a3420" : "#8a6232")];

  for (let ty = 0; ty < TH; ty++) {
    const y0 = yb(ty), y1 = yb(ty + 1);
    for (let x = 0; x < TW; x++) {
      const i = ty * TW + x;
      if (!land[i]) continue;
      const h = hgt[i], hn = ty > 0 && land[i - TW] ? hgt[i - TW] : -CLIFF;
      const s = ty < TH - 1 && land[i + TW] ? i + TW : -1;
      const hs = s >= 0 ? hgt[s] : -CLIFF;
      const ts = y0 - h, te = Math.max(ts + 1, y1 - h);
      for (let y = ts; y < te; y++) put(x, y, y === ts && hn < h ? rim(top[i]) : top[i]);
      if (hs >= h) continue;
      // south face, from the top edge down to the neighbour in front (or the sea)
      const fe = y1 - hs, len = fe - te;
      const lit = (x > 0 && !land[i - 1]) ? -1 : ((x < TW - 1 && !land[i + 1]) ? 1 : 0);
      for (let y = te; y < fe; y++) {
        const d = y - te;
        let c;
        if (face[i] === 1) {
          c = (d > 0 && d < len - 1 && x % 2 === 1 && (y - te) % 2 === 1) ? (hash2(x, y) % 3 ? cWinLit : cWin) : (lit > 0 ? cWallD : cWall);
          if (!dark && c === cWinLit) c = cWin;
        } else if (d === 0 && h >= 0 && !lake[i]) c = cLip;
        else {
          let band = ((d + (hash2(x >> 1, ty >> 3) % 3)) >> 2) % 2;
          let tone = band + (hash2(x, (y >> 1)) % 7 === 0 ? 1 : 0) + lit;
          if (d >= len - 2 && hs === -CLIFF) tone = 3;
          c = earthPal[Math.max(0, Math.min(3, tone))];
        }
        put(x, y, c);
      }
    }
    // trees standing on this row
    for (let x = 0; x < TW; x++) {
      const t = tree[ty * TW + x]; if (!t) continue;
      const yy = y0 - hgt[ty * TW + x];
      if (t === 3) drawSprite(PALM, x, yy, palmCols);
      else drawSprite(t === 1 ? PINE_BIG : PINE_SMALL, x, yy, pineCols);
    }
  }
  cg.putImageData(img, 0, 0);

  const toArt = (tx, ty) => {
    const xi = Math.max(0, Math.min(TW - 1, Math.round(tx))), yi = Math.max(0, Math.min(TH - 1, Math.round(ty)));
    const i = yi * TW + xi;
    return [tx, yb(ty) - (land[i] ? Math.max(0, hgt[i]) : -CLIFF)];
  };
  const layer = { canvas: cv, spec, dark, pal, AW, AH, pts, toArt, artPts: pts.map(p => toArt(p[0], p[1])), lms: lms.map(l => ({ ...l, art: toArt(l.tx, l.ty) })) };
  _trackLayerCache.set(key, layer);
  return layer;
}

// ---------------------------------------------------------------- clouds
const _cloudCache = new Map();
function cloudSprite(w, h, seed, dark) {
  const key = `${w}|${h}|${seed}|${dark}`;
  if (_cloudCache.has(key)) return _cloudCache.get(key);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  const cols = (dark ? PALETTES.night : PALETTES.day).cloud;
  const n = 5, blobs = [];
  for (let k = 0; k < n; k++) {
    const r = h * (0.3 + 0.2 * (hash2(seed, k) % 100) / 100) * (k === 0 || k === n - 1 ? 0.65 : 1);
    blobs.push([w * (0.13 + 0.74 * k / (n - 1)), h * 0.86 - r * 0.85, r]);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = null;
    for (const b of blobs) { const d = Math.hypot(x - b[0], (y - b[1]) * 1.15); if (d <= b[2] && (!best || b[2] - d > best[1])) best = [b, b[2] - d]; }
    if (!best || y > h * 0.9) continue;
    const ny = (y - best[0][1]) / best[0][2];
    const col = best[1] < 1.2 && ny > 0 ? cols[3] : ny < -0.25 ? cols[0] : ny < 0.25 ? cols[1] : ny < 0.6 ? cols[2] : cols[3];
    g.fillStyle = col; g.fillRect(x, y, 1, 1);
  }
  _cloudCache.set(key, c);
  return c;
}

function drawClouds(g, L, q, f) {
  const { AW, AH } = L;
  const spots = [[-0.06, 0.0, 0.3], [0.74, 0.04, 0.26], [0.8, 0.8, 0.28], [-0.07, 0.78, 0.22]];
  spots.forEach(([fx, fy, fw], k) => {
    const w = Math.round(AW * fw), h = Math.round(w * 0.42);
    const cs = cloudSprite(w, h, k + 1, L.dark);
    const dx = Math.round(Math.sin(f / 240 + k * 1.7) * 3);
    g.drawImage(cs, Math.round((fx * AW + dx) * q), Math.round(fy * AH * q), w * q, h * q);
  });
}

// ---------------------------------------------------------------- public API

// Draw the full animated map onto a W*s x H*s canvas. car: [primary, secondary] colours or null.
function drawTrackMap(g, id, track, W, H, s, f, opts = {}) {
  const OW = W * s, OH = H * s;
  const L = islandLayer(id, track, Math.round(OW / ART_PX), Math.round(OH / ART_PX), opts.night);
  const q = OW / L.AW;
  g.imageSmoothingEnabled = false;
  g.drawImage(L.canvas, 0, 0, OW, OH);
  for (const lm of L.lms) {
    if (lm.kind === "floodlights") continue;
    const fn = LM[lm.kind]; if (!fn) continue;
    const [ax, ay] = lm.art;
    fn(g, Math.round(ax * q / s), Math.round(ay * q / s), s, f);
  }
  if (L.lms.some(l => l.kind === "floodlights")) {                       // light masts around the lap
    const ap = L.artPts;
    for (let i = 0; i < ap.length; i += Math.max(4, (ap.length / 14) | 0)) {
      const ox = ap[i][0] + 6, oy = ap[i][1] - 2;
      rect(g, ox, oy - 9, 1, 9, q, "#8a8a90"); rect(g, ox - 1, oy - 10, 3, 1, q, (f + i) % 6 ? "#fff6c8" : "#ffffff");
    }
  }
  if (opts.car !== false && L.artPts.length > 2) {                         // a car lapping
    const pts = L.pts, seg = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) { const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push(d); total += d; }
    let t = (f * 2.6 * L.AW / 300) % total, i = 0;
    while (i < seg.length - 1 && t > seg[i]) { t -= seg[i]; i++; }
    const a = L.artPts[i], b = L.artPts[i + 1], r = seg[i] ? t / seg[i] : 0;
    const x = Math.round(a[0] + (b[0] - a[0]) * r), y = Math.round(a[1] + (b[1] - a[1]) * r);
    const cols = opts.car || ["#e10600", "#ffd200"];
    rect(g, x - 2, y - 2, 5, 3, q, "#111");
    rect(g, x - 1, y - 2, 3, 2, q, cols[0]); px(g, x, y - 2, q, cols[1]);
  }
  if (opts.cars && opts.fit) drawLiveCars(g, L, q, opts.cars, opts.fit);
  drawClouds(g, L, q, f);
  return L;
}

// Static thumbnail (no animation): returns a canvas.
function trackThumb(id, track, W, H, s) {
  const [c, g] = makeCanvas(W, H, s, "track-thumb");
  drawTrackMap(g, id, track, W, H, s, 0, { car: false });
  return c;
}

// ---------------------------------------------------------------- live cars (OpenF1 positions)

// Resample a polyline to n evenly spaced points.
function resample(pts, n) {
  const seg = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) { const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push(d); total += d; }
  const out = [];
  let i = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const want = total * k / n;
    while (i < seg.length - 1 && acc + seg[i] < want) { acc += seg[i]; i++; }
    const r = seg[i] ? (want - acc) / seg[i] : 0;
    out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * r, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * r]);
  }
  return out;
}

function normalise(pts) {
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const rms = Math.sqrt(pts.reduce((a, p) => a + (p[0] - cx) ** 2 + (p[1] - cy) ** 2, 0) / pts.length) || 1;
  return { cx, cy, rms, n: pts.map(p => [(p[0] - cx) / rms, (p[1] - cy) / rms]) };
}

// Fit OpenF1's local x/y frame onto the map's outline: rotation (+ mirror), scale and offset.
// trace: one lap of [x, y] from /api/live/trace. Returns a fit for liveToGround().
function fitLocations(trace, L) {
  if (!trace || trace.length < 20 || !L) return null;
  const A = normalise(resample(trace, 140)), B = normalise(resample(L.pts, 220));
  const score = (ang, mir) => {
    const c = Math.cos(ang), sn = Math.sin(ang);
    let sum = 0;
    for (const [x0, y0] of A.n) {
      const x = mir ? -x0 : x0, rx = x * c - y0 * sn, ry = x * sn + y0 * c;
      let best = 1e9;
      for (const [bx, by] of B.n) { const d = (rx - bx) ** 2 + (ry - by) ** 2; if (d < best) best = d; }
      sum += best;
    }
    return sum / A.n.length;
  };
  let best = { err: 1e9 };
  for (const mir of [false, true]) for (let d = 0; d < 360; d += 3) {
    const err = score(d * Math.PI / 180, mir);
    if (err < best.err) best = { err, ang: d * Math.PI / 180, mir };
  }
  for (let d = -3; d <= 3; d += 0.25) {                       // refine
    const ang = best.ang + d * Math.PI / 180, err = score(ang, best.mir);
    if (err < best.err) best = { ...best, err, ang };
  }
  return { ax: A.cx, ay: A.cy, as: A.rms, bx: B.cx, by: B.cy, bs: B.rms, c: Math.cos(best.ang), s: Math.sin(best.ang), mir: best.mir, err: best.err };
}

function liveToGround(fit, x, y) {
  let nx = (x - fit.ax) / fit.as, ny = (y - fit.ay) / fit.as;
  if (fit.mir) nx = -nx;
  const rx = nx * fit.c - ny * fit.s, ry = nx * fit.s + ny * fit.c;
  return [fit.bx + rx * fit.bs, fit.by + ry * fit.bs];
}

// cars: [{x, y, colour, code, tag}] in OpenF1 coordinates; tagged cars get their 3-letter code
function drawLiveCars(g, L, q, cars, fit) {
  const tags = [];
  for (const car of cars) {
    const [tx, ty] = liveToGround(fit, car.x, car.y);
    const [ax, ay] = L.toArt(tx, ty);
    const x = Math.round(ax), y = Math.round(ay);
    rect(g, x - 2, y - 3, 5, 4, q, "#0b0b0f");
    rect(g, x - 1, y - 2, 3, 2, q, car.colour || "#e10600");
    px(g, x, y - 3, q, "#ffffff");
    if (car.tag) tags.push([x * q, (y - 4) * q, car.code, car.colour]);
  }
  g.font = `700 ${Math.max(10, Math.round(q * 5))}px "Titillium Web", system-ui, sans-serif`;
  g.textAlign = "center"; g.textBaseline = "bottom";
  for (const [x, y, code, col] of tags) {
    const w = g.measureText(code).width + 8, h = Math.max(13, Math.round(q * 6.5));
    g.fillStyle = "rgba(10,10,14,.85)"; g.fillRect(Math.round(x - w / 2), Math.round(y - h), Math.round(w), h);
    g.fillStyle = col || "#fff"; g.fillRect(Math.round(x - w / 2), Math.round(y - h), 2, h);
    g.fillStyle = "#fff"; g.fillText(code, x + 1, y - 1);
  }
}

