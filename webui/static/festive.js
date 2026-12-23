// Christmas dressing: pixel snow, a string of lights, a hat on the logo, settled snow, a candy-cane
// kerb and, now and then, your favourite team's car towing a sled of presents across the screen.
// Runs by itself from 1 December to 6 January and does nothing the rest of the year.
// Try it any time with ?festive=1, or hide it with ?festive=0.
(() => {
  const now = new Date(), force = new URLSearchParams(location.search).get("festive");
  const season = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 6);
  if (force === "0" || (!season && force !== "1")) return;

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;       // then everything holds still
  const add = (cls, w = 1, h = 1) => {
    const c = document.createElement("canvas"); c.className = "fx " + cls; c.width = w; c.height = h;
    c.setAttribute("aria-hidden", "true"); document.body.append(c);
    return [c, c.getContext("2d")];
  };
  document.body.classList.add("festive");

  // ---- settled snow, as a repeating tile: a drift that sits on things, and a cap that hangs from an edge
  const H = [2, 3, 3, 4, 4, 5, 5, 4, 4, 3, 2, 2, 1, 2, 3, 3, 4, 3, 3, 2, 1, 1, 2, 3, 4, 5, 5, 4, 3, 3, 2, 2];
  const tile = (hang) => `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="5" shape-rendering="crispEdges">${H.map((n, i) => {
      const h = hang ? Math.max(1, n - 1) : n;
      return `<rect x="${i * 2}" y="${hang ? 0 : 5 - h}" width="2" height="${h}" fill="#f4f7fb"/>` +
             `<rect x="${i * 2}" y="${hang ? h - 1 : 4}" width="2" height="1" fill="#c3cfe0"/>`; }).join("")}</svg>`)}")`;
  document.body.style.setProperty("--drift", tile(false));
  document.body.style.setProperty("--cap", tile(true));

  // ---- the hat
  const HAT = ["...RRR....", "..RRRRR...", ".RRRRRRR..", ".RRRRR.WW.", "WWWWWWWWW.", "WWWWWWW..."];
  const hat = (on) => {
    if (!on || on.querySelector(".fx-hat")) return;
    const [c, g] = makeCanvas(10, 7, 2, "fx-hat");
    drawMap(g, HAT, 0, 0, 2, { R: "#e10600", W: "#f6f5f1" });
    c.setAttribute("aria-hidden", "true"); on.append(c);
  };
  hat(document.querySelector(".brand .mark"));
  const gate = document.getElementById("gate");
  if (gate) {
    const dress = () => hat(gate.querySelector(".auth-logo span"));
    new MutationObserver(dress).observe(gate, { childList: true }); dress();
  }

  // ---- lights: soft, medium, hard, intermediate and wet
  const [lights, lg] = add("fx-lights");
  const TYRES = ["#ff3b30", "#ffd200", "#f6f5f1", "#43c463", "#3a8bff"];
  const drawLights = (beat) => {
    const w = lights.width, gap = 14;
    lg.clearRect(0, 0, w, 10);
    for (let x = 0; x < w; x++) {                     // the wire sags between the hooks
      const t = (x % (gap * 4)) / (gap * 4), y = Math.round(4 * t * (1 - t) * 4);
      lg.fillStyle = "#3d5a45"; lg.fillRect(x, y, 1, 1);
    }
    for (let i = 0, x = 7; x < w; i++, x += gap) {
      const t = (x % (gap * 4)) / (gap * 4), y = Math.round(4 * t * (1 - t) * 4) + 1;
      const on = (i + beat) % 3 !== 0, col = TYRES[i % TYRES.length];
      lg.fillStyle = "#24352a"; lg.fillRect(x, y, 2, 1);
      lg.globalAlpha = on ? 1 : .35; lg.fillStyle = col; lg.fillRect(x - 1, y + 1, 4, 3); lg.fillRect(x, y + 4, 2, 1);
      if (on) { lg.fillStyle = "#fff"; lg.fillRect(x, y + 1, 1, 1); }
      lg.globalAlpha = 1;
    }
  };

  // ---- snow: few, small and slow enough to read through
  const [snow, sg] = add("fx-snow");
  let flakes = [];
  const resize = () => {
    lights.width = Math.ceil(innerWidth / 2); lights.height = 10; lights.style.width = lights.width * 2 + "px";
    snow.width = Math.ceil(innerWidth / 3); snow.height = Math.ceil(innerHeight / 3);
    const n = Math.min(70, Math.round(innerWidth * innerHeight / 14000));
    flakes = Array.from({ length: n }, (_, i) => ({ x: Math.random() * snow.width, y: Math.random() * snow.height,
      v: i % 3 ? .45 : .8, s: i % 3 ? 1 : 2, p: Math.random() * 6 }));
    drawLights(0); drawSnow(0);
  };
  const drawSnow = (f) => {
    sg.clearRect(0, 0, snow.width, snow.height);
    for (const k of flakes) {
      if (f) { k.y += k.v; k.x += Math.sin(f / 9 + k.p) * .35; if (k.y > snow.height) { k.y = -2; k.x = Math.random() * snow.width; } }
      sg.fillStyle = k.s > 1 ? "rgba(255,255,255,.85)" : "rgba(214,226,242,.7)";
      sg.fillRect(Math.round(k.x), Math.round(k.y), k.s, k.s);
    }
  };
  let wide = 0;
  addEventListener("resize", () => { if (innerWidth !== wide) { wide = innerWidth; resize(); } });   // not on a phone's bar sliding away
  wide = innerWidth; resize();
  if (calm) return;

  // ---- the parcel run
  const RUN_W = 142, RUN_H = 26, S2 = 2;
  const [run, rg] = add("fx-parcels", RUN_W * S2, RUN_H * S2);
  run.hidden = true; run.style.display = "none";
  let runAt = 90, x = 0;                                                     // first one about ten seconds in, then every minute or so
  const box = (px0, y, w, h, c, r) => {
    rect(rg, px0, y, w, h, S2, OUTLINE); rect(rg, px0 + 1, y + 1, w - 2, h - 2, S2, c);
    rect(rg, px0 + (w >> 1) - 1, y + 1, 2, h - 2, S2, r); rect(rg, px0 + (w >> 1) - 2, y - 1, 4, 1, S2, r);
  };
  const drawRun = (f) => {
    const d = favDriver(), pal = driverPalette(d), bump = f % 4 === 0 ? 1 : 0;
    rg.clearRect(0, 0, run.width, run.height);
    rect(rg, 2, 22, 36, 2, S2, "#8a5a2b"); rect(rg, 0, 20, 2, 3, S2, "#8a5a2b"); rect(rg, 38, 20, 2, 3, S2, "#8a5a2b");   // sled
    rect(rg, 6, 19, 28, 3, S2, "#c0392b");
    box(6, 9 - bump, 12, 10, "#43c463", "#f6f5f1"); box(19, 11 - bump, 14, 8, "#ffd200", "#e10600"); box(12, 2 - bump, 10, 7, "#3a8bff", "#ffd200");
    for (let i = 40; i < 53; i += 2) px(rg, i, 20, S2, "#d9d4c7");                                                        // rope
    drawCar(rg, 53, 3, S2, teamColors(favTeam()), [pal.H, pal.S], f, false, {});
  };

  let last = 0, f = 0;
  const tick = (t) => {
    requestAnimationFrame(tick);
    if (document.hidden || t - last < 110) return;                           // the site's own 9 fps
    last = t; f++;
    drawSnow(f);
    if (f % 8 === 0) drawLights(f / 8);
    if (document.body.classList.contains("gated") || !S.drivers.length || !favDriver()) return;
    if (run.hidden) {
      if (--runAt > 0) return;
      run.hidden = false; run.style.display = ""; x = -RUN_W * S2;
    }
    x += 16; drawRun(f); run.style.transform = `translateX(${x}px)`;
    if (x > innerWidth) { run.hidden = true; run.style.display = "none"; runAt = 600; }
  };
  requestAnimationFrame(tick);
})();
