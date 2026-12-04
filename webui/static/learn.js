// Learn F1: short lessons with optional details and 8-bit demos.

const LEARN = [
  { id: "why", title: "What is Formula 1?", art: "car", activity: "Try the pixel race car",
    lede: "Formula 1 is a season of races in cars each team designs. Every race has a winner, and drivers earn points toward two season titles: one for the driver and one for the team.",
    facts: [["350+", "km/h top speed"], ["5 g", "in fast corners and braking"], ["24", "races a season"], ["1950", "the first World Championship"]],
    points: [
      ["Speed you can feel", "A Formula 1 car brakes from 300 km/h to a hairpin in the length of a football pitch, and corners hard enough to press the driver sideways with five times their body weight."],
      ["A team sport and a solo sport", "11 teams, 22 drivers, two titles: the Drivers' Championship for the best driver and the Constructors' Championship for the best team (both drivers' points added up)."],
      ["Chess at 300 km/h", "Tyres wear out, rain arrives, a safety car bunches the field: when to pit and which tyre to fit can win or lose a race. Strategy is half the fun."],
      ["Heroes and rivalries", "Senna vs Prost, Schumacher vs Häkkinen, Hamilton vs Verstappen: 75 years of legends. Meet them in the Legends section."],
    ] },

  { id: "weekend", title: "How a race weekend works", art: "weekend", activity: "Try qualifying and race points",
    lede: "A Grand Prix is the main race of the weekend. In practice, drivers learn the track. In qualifying, they race the clock to decide where they start. In the race, they compete for the win.",
    points: [
      ["Friday: practice", "Two one-hour practice sessions (FP1, FP2). Teams test set-ups and tyres and learn the track. Nothing is won yet."],
      ["Saturday: qualifying", "After a final practice (FP3), drivers set their fastest laps in three rounds. In 2026, the slowest six drop out in Q1 and six more in Q2. The last ten compete in Q3 for pole position, the first spot on the starting grid."],
      ["Sunday: the race", "About 305 km (Monaco is shorter), roughly 1.5 hours. Five red lights come on, go out together, and they're away. First across the line after the last lap wins."],
      ["Sprint weekends", "Six weekends a year add a short Sprint race (about 100 km, no pit stop needed) with its own Sprint Qualifying. Points go to the top 8: 8, 7, 6, 5, 4, 3, 2, 1."],
      ["Points", "The top 10 in each Grand Prix score 25, 18, 15, 12, 10, 8, 6, 4, 2 and 1 points. Most points at the end of the season wins the championship."],
    ] },

  { id: "laps", title: "How laps work", art: "laps", activity: "Compare circuits and lap counts",
    lede: "One lap is one trip around the track. Races cover a set distance, so a shorter track usually means more laps.",
    points: [
      ["Why the lap count changes", "Most 2026 Grands Prix are scheduled for just over 305 km. Monza is 5.8 km long and takes 53 laps. Spa takes 44. Monaco is the exception: it runs a shorter race of roughly 260 km, which still takes 78 laps on its tight 3.3 km track."],
      ["A closed circuit makes it a contest", "Every car runs the exact same road, so every lap can be timed to a thousandth of a second and compared. Fans see the cars dozens of times, and teams can pit for fresh tyres."],
      ["No two laps are the same", "Fuel burns off and the car gets lighter and faster. Tyres wear and lose grip. The track gets grippier as rubber is laid down. Gaps grow and shrink, pit stops reshuffle the order: a race is a 1.5-hour puzzle, not 50 identical laps."],
      ["Being lapped", "The leader can catch the slowest cars and go a whole lap ahead of them. Blue flags tell the slower car to let the leader through."],
    ] },

  { id: "timing", title: "Read the timing screen", art: "timing", activity: "Try the timing quiz",
    lede: "Start with position and gap. P1 is first place. A gap of +2.0 means a driver is two seconds behind the leader. An interval tells you the time to the car directly ahead.",
    points: [
      ["Lap time", "Shown like 1:21.046: one minute, 21 seconds and 46 thousandths. Lower is faster."],
      ["Sectors and their colours", "Each lap is split into three sectors. Purple = the fastest anyone has gone in that sector. Green = the driver's personal best. Yellow = slower than their best."],
      ["Gap and interval", "Gap is the time to the leader; interval is the time to the car just ahead. \"+1 LAP\" means they've been lapped."],
      ["Pole position and fastest lap", "Pole: the fastest lap in qualifying, so first on the grid. Fastest lap: the quickest single lap in the race."],
      ["Pit stops", "A crew of about 20 changes four tyres in roughly 2–3 seconds. Driving through the pit lane costs about 20 seconds in total, which is why timing it right matters."],
    ] },

  { id: "tyres", title: "Tyres and pit stops", art: "tyres", activity: "Pick a tyre for the conditions",
    lede: "Soft tyres usually give more grip, while hard tyres usually last longer. Changing tyres costs time in the pits, but fresh tyres can help a driver win that time back on track.",
    points: [
      ["Slicks for dry weather", "Dry tyres have no tread at all: as much rubber as possible touching the road means maximum grip."],
      ["Three dry compounds each weekend", "Pirelli has a range from C1 (hardest) to the softest. For each race it picks three and colours them: Soft (red), Medium (yellow) and Hard (white)."],
      ["Soft vs Hard", "Soft: most grip, fastest, but wears out quickly, great for qualifying and short stints. Medium: the all-rounder. Hard: slowest, but lasts the longest."],
      ["Wet weather", "Intermediate (green): damp or drying track and light rain, its grooves clear some water. Full Wet (blue): heavy rain, it clears far more water but is slow on a drying track."],
      ["The two-compound rule", "Drivers usually have to use at least two different types of dry tyre if they race entirely on dry tyres. That means changing tyres at least once. Choosing when to stop and what to fit is a big part of race strategy."],
      ["Heat and track type", "Tyres work best around 100 °C; too cold and they slide, too hot and they wear fast and blister. Rough, high-speed tracks with long fast corners (Bahrain, Silverstone, Suzuka) get harder compounds; smooth, slow street circuits (Monaco, Singapore) get the softest."],
    ] },

  { id: "power", title: "How the car gets its power", art: "power", activity: "Try charging and using the battery",
    lede: "An F1 car has a fuel-powered engine and an electric motor. Braking can recharge the battery, and that stored energy helps the car accelerate.",
    points: [
      ["Internal combustion engine (ICE)", "A 1.6-litre V6 with a turbocharger, about 400 kW. Since 2026 it runs on 100% sustainable fuel."],
      ["Turbocharger", "Uses exhaust gas to spin a turbine that pushes more air into the engine for more power."],
      ["MGU-K: the electric motor", "Motor Generator Unit – Kinetic. Under braking it works as a generator, turning the car's speed into electricity; on the straights it drives the wheels. In 2026 it nearly tripled in power, to 350 kW."],
      ["Energy store", "The battery holds the energy the MGU-K recovers. How much a driver can store and spend per lap is limited, so drivers harvest in braking zones and deploy on the straights."],
      ["Engine and electric power", "The two systems combine for roughly 1,000 horsepower in the 2026 cars, with the electric motor accounting for almost half of the power."],
      ["MGU-H: gone for 2026", "The old heat-recovery motor on the turbo was dropped to make power units simpler and cheaper, which helped bring in new manufacturers."],
    ] },

  { id: "aero", title: "Wings, grip and overtaking", art: "aero", activity: "Explore the car and move the wings",
    lede: "Air pushes the car down onto the track. This is called downforce, and it helps the tyres grip in corners. On straights, the wings can open in certain sections so the car can go faster.",
    points: [
      ["Front wing", "The first part to meet the air. It makes downforce on the front tyres and steers the airflow around the rest of the car. Mechanics can change its flap angle at a pit stop to balance the car; a broken front wing means a slow car."],
      ["Floor (ground effect)", "Air pressure drops as air flows under the car, helping pull it toward the track. The previous generation used deeper tunnels. The 2026 cars use a flatter floor."],
      ["Rear wing", "Adds downforce over the rear tyres; on fast tracks teams fit smaller wings for less drag and more top speed."],
      ["Dirty air and slipstream", "A car leaves turbulent \"dirty air\" behind it, so the car following loses downforce in corners. On straights it's the opposite: the leading car's slipstream (tow) lets the follower go faster."],
      ["DRS (2011–2025)", "The Drag Reduction System let a driver within one second of the car ahead open a flap in the rear wing on certain straights: less drag, about 10–15 km/h more, easier overtaking. It was retired after 2025."],
      ["Active aero (2026)", "The front and rear wings can switch between Corner Mode for grip and Straight Mode for less air resistance. Any driver can use Straight Mode in designated zones when it is enabled."],
      ["Overtake Mode (formerly Manual Override Mode)", "Overtake Mode replaces DRS as the aid for a car trying to pass. If the driver is within one second of the car ahead at a detection point, they can use extra electrical energy on the following lap to sustain higher speed."],
      ["Halo", "The titanium hoop over the cockpit that protects the driver's head. It has saved lives since 2018."],
    ] },

  { id: "flags", title: "Flags and safety", art: "flags", activity: "Flip the flag cards",
    lede: "Start with three signals. Yellow means slow down and hold position. Red means the session has stopped. The chequered flag means the session is over.",
    points: [] },

  { id: "words", title: "F1 glossary", art: "words", activity: "Look up race-day terms",
    lede: "Heard “box, box” or “undercut” during a race? Open the cards to look up common commentary and team radio terms.",
    points: [
      ["Box, box", "Team radio for \"come into the pits this lap\"."],
      ["Undercut", "Pitting earlier than a rival, then using fresh, faster tyres to jump ahead when they pit."],
      ["Overcut", "Staying out longer than a rival on worn tyres, banking on clear air to gain time before your own stop."],
      ["Lift and coast", "Lifting off the throttle early before a corner to save fuel, battery energy or brakes."],
      ["Graining / blistering", "Graining: rubber balling up on the tyre surface. Blistering: the tyre overheating and bubbling. Both cost grip."],
      ["Safety Car (SC) / VSC", "After a crash the Safety Car leads the field at reduced speed and gaps close up. A Virtual Safety Car makes everyone slow to a set pace without a real car."],
      ["Formation lap", "The slow lap before the start to warm tyres and brakes, after which cars line up on the grid."],
      ["Parc fermé", "After qualifying the cars are locked down: teams can't change their set-up before the race."],
      ["Track limits", "The white lines at the edge of the track: go fully over them too often and your lap time is deleted or you get a penalty."],
      ["DNF", "Did Not Finish: a driver who retired from the race."],
      ["Podium", "The top three; they spray the champagne."],
    ] },
];

const LEARN_FLAGS = [
  ["green", "Green", "Track clear, racing on."],
  ["yellow", "Yellow", "Danger ahead: slow down, no overtaking. Two yellows: be ready to stop."],
  ["red", "Red", "Session stopped: everyone back to the pit lane."],
  ["blue", "Blue", "A faster car is about to lap you: let it through."],
  ["chequered", "Chequered", "The end of the session or race."],
  ["blackwhite", "Black and white", "A warning for unsporting driving or track limits."],
  ["black", "Black", "Disqualified: return to the pits."],
  ["sc", "Safety Car", "Field slows behind the Safety Car, no overtaking."],
];

// ---------------------------------------------------------------- shared bits

// a small segmented control: options [[value, label]], calls onChange(value)
function learnSeg(options, value, onChange, label) {
  const box = el("div", { class: "seg learn-seg", role: "radiogroup", "aria-label": label || "" });
  const draw = (v) => {
    box.innerHTML = "";
    options.forEach(([val, text]) => box.append(el("button", { type: "button", role: "radio", class: val === v ? "active" : "",
      "aria-checked": String(val === v), onclick: () => { if (val !== v) { draw(val); onChange(val); beep(520, 0.03); vibrate(TAP); } } }, text)));
  };
  draw(value);
  return box;
}

// a card that flips between a front and a back when tapped
function flipCard(front, back, cls = "") {
  const face = el("span", { class: "flip-front" }, front);
  const answer = el("span", { class: "flip-back", "aria-hidden": "true" }, back);
  const card = el("button", { type: "button", class: "flip-card " + cls, "aria-pressed": "false",
    onclick: () => {
      const on = card.classList.toggle("flipped");
      card.setAttribute("aria-pressed", String(on));
      face.setAttribute("aria-hidden", String(on));
      answer.setAttribute("aria-hidden", String(!on));
      beep(on ? 700 : 500, 0.03); vibrate(TAP);
    } }, face, answer);
  return card;
}

const widget = (title, hint, ...body) => el("div", { class: "learn-widget" },
  el("div", { class: "lwg-head" }, el("b", {}, title), hint ? el("small", {}, hint) : null), ...body);

// ---------------------------------------------------------------- 01 why: the car (tap for a boost)

function learnCarArt() {
  const W = 150, H = 44, s = 3;
  const [c, g] = makeCanvas(W, H, s, "learn-art");
  const d = favDriver(), p = d ? driverPalette(d) : { H: "#ffd200", S: "#e10600" }, cols = teamColors(favTeam());
  let pos = 0, boost = 0;
  Anim.add(c, (f) => {
    const speed = boost > 0 ? 4 : 1; if (boost > 0) boost--;
    pos += speed;
    g.clearRect(0, 0, c.width, c.height);
    for (let y = 0; y < 30; y++) rect(g, 0, y, W, 1, s, shade("#1c2a52", -0.015 * (30 - y)));
    for (let i = 0; i < 7; i++) {
      const x = ((i * 27 - pos * 2) % (W + 20) + W + 20) % (W + 20) - 10;
      rect(g, x, 8 + (i * 5) % 12, speed > 1 ? 18 : 10, 2, s, "#2b3c6e"); px(g, x + 2, 8 + (i * 5) % 12, s, "#ffd970");
    }
    rect(g, 0, 30, W, 14, s, "#34343e");
    for (let x = -8; x < W + 16; x += 8) { rect(g, x - (pos * 6) % 8, 30, 4, 1, s, "#e10600"); rect(g, x - (pos * 6) % 8 + 4, 30, 4, 1, s, "#f4f4f4"); }
    for (let x = -12; x < W + 24; x += 12) rect(g, x - (pos * 6) % 12, 38, 6, 1, s, "#9a9aa6");
    drawCar(g, 30 + (boost > 0 ? 8 : 0) + Math.round(3 * Math.sin(f / 7)), 30 - CAR_H + 5, s, cols, [p.H, p.S], f, false, { sparks: true });
    if (boost > 0) for (let i = 0; i < 6; i++) rect(g, 10 + ((f * 5 + i * 9) % 26), 12 + i * 2, 8, 1, s, "rgba(255,255,255,.55)");
  });
  return el("button", { type: "button", class: "learn-car-boost",
    onclick: () => {
      boost = 28; vibrate(OK_PULSE);
      [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, 0.05), i * 70));
    } }, c, el("span", {}, "Give the car a boost"));
}

// ---------------------------------------------------------------- 02 weekend: run qualifying + points slider

function learnWeekend() {
  const day = (d, title, items, cls) => el("div", { class: "lw-day " + (cls || "") }, el("small", {}, d), el("b", {}, title),
    el("ul", {}, items.map(t => el("li", {}, t))));
  // qualifying knock-out with this season's grid; pace = championship order, plus a little luck
  const order = ((S.latest && S.latest.drivers) || []).map(r => r.id);
  const grid = S.drivers.filter(d => d.current).sort((a, b) => (order.indexOf(a.id) + 99) % 999 - (order.indexOf(b.id) + 99) % 999).slice(0, 22);
  let stage = 0, result = grid.slice();
  const chips = el("div", { class: "q-grid" });
  const status = el("p", { class: "q-status", role: "status" });
  const btn = el("button", { type: "button", class: "learn-btn primary" });
  const draw = () => {
    chips.innerHTML = "";
    result.forEach((d, i) => {
      const out = (stage >= 1 && i >= 16) ? "Q1" : (stage >= 2 && i >= 10) ? "Q2" : "";
      chips.append(el("span", { class: "q-chip" + (out ? " out" : "") + (stage >= 3 && i === 0 ? " pole" : ""), style: `--c:${teamColors(d.team)[0]}` },
        el("i", {}, stage ? i + 1 : ""), d.code || d.name.slice(0, 3).toUpperCase(), out ? el("small", {}, out) : null));
    });
    status.textContent = grid.length ? ["Run Q1 to see who makes it through.", "Q1 done: the slowest 6 are out and start 17th–22nd.",
      "Q2 done: 6 more out. The top 10 go for pole.", `Q3 done: ${result[0]?.name} takes pole position!`][stage]
      : "The driver grid is unavailable. You can still try the points slider.";
    btn.textContent = ["Run Q1", "Run Q2", "Run Q3", "Again"][stage];
  };
  btn.onclick = () => {
    if (stage === 3) { stage = 0; result = grid.slice(); draw(); return; }
    const n = [22, 16, 10][stage];
    const top = result.slice(0, n).map((d, i) => [d, i + Math.random() * 6]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
    result = [...top, ...result.slice(n)];
    stage++; draw(); beep(stage === 3 ? 880 : 620, 0.08); vibrate(stage === 3 ? OK_PULSE : TAP);
  };
  btn.disabled = !grid.length;
  draw();
  const pts = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const big = el("b", { class: "pts-big" }), note = el("small");
  const slider = el("input", { type: "range", min: 1, max: 22, value: 1, class: "learn-range", "aria-label": "Finishing position",
    oninput: (e) => show(+e.target.value) });
  const show = (p) => { big.textContent = p <= 10 ? `${pts[p - 1]} pts` : "0 pts"; note.textContent = `Finish P${p}` + (p > 10 ? ": only the top 10 score" : p === 1 ? ": a win!" : ""); };
  show(1);
  return el("div", { class: "learn-weekend" },
    el("div", { class: "lw-days" },
      day("FRIDAY", "Practice", ["FP1 · 60 min", "FP2 · 60 min"]),
      day("SATURDAY", "Qualifying", ["FP3 · 60 min", "Q1 · 22 cars, 6 out", "Q2 · 16 cars, 6 out", "Q3 · top 10, pole"]),
      day("SUNDAY", "Race", ["~305 km", "Lights out", "Points to the top 10"], "race")),
    el("div", { class: "lw-play" },
      widget("Run qualifying yourself", "Knock out the slowest cars, round by round", chips, el("div", { class: "q-foot" }, status, btn)),
      widget("Points for a finish", "Slide to a finishing position", el("div", { class: "pts-show" }, big, note), slider)));
}

// ---------------------------------------------------------------- 03 laps: pick a circuit

function learnLaps() {
  const C = [["monza", "Monza", 5.793, 53], ["monaco", "Monaco", 3.337, 78], ["spa-francorchamps", "Spa", 7.004, 44],
             ["silverstone", "Silverstone", 5.891, 52], ["suzuka", "Suzuka", 5.807, 53]];
  const mapBox = el("div", { class: "laps-map" }), calc = el("div", { class: "laps-calc" });
  const pick = (id) => {
    const [cid, name, km, laps] = C.find(c => c[0] === id);
    mapBox.innerHTML = ""; mapBox.append(trackMapCanvas(cid, 150, 100, 4, "track-map learn-map"));
    calc.innerHTML = "";
    calc.append(el("span", {}, `${name} · ${km.toFixed(3)} km per lap`),
      el("b", { class: "laps-n" }, `${laps} laps`),
      el("small", {}, cid === "monaco" ? "Monaco runs a shorter race of roughly 260 km." : "The race is scheduled for just over 305 km."));
  };
  pick(C[0][0]);
  return el("div", { class: "learn-laps" },
    learnSeg(C.map(c => [c[0], c[1]]), C[0][0], pick, "Circuit"), mapBox, calc);
}

// ---------------------------------------------------------------- 04 timing: tower + quiz

function learnTiming() {
  const rows = [["1", "VER", "Red Bull", "1:21.046", "Leader", ["p", "g", "y"]], ["2", "LEC", "Ferrari", "1:21.212", "+0.166", ["g", "p", "g"]],
                ["3", "NOR", "McLaren", "1:21.390", "+0.344", ["y", "g", "p"]], ["4", "RUS", "Mercedes", "1:21.588", "+0.542", ["y", "y", "g"]]];
  const tower = el("div", { class: "learn-timing" },
    el("div", { class: "lt2-row head" }, el("span", {}, "P"), el("span", {}, "Driver"), el("span", {}, "S1 · S2 · S3"), el("span", {}, "Lap"), el("span", {}, "Gap")),
    rows.map(([pos, code, team, lap, gap, sec]) => el("div", { class: "lt2-row", style: `--c:${teamColors(team)[0]}` },
      el("span", { class: "lt2-pos" }, pos), el("span", { class: "lt2-code" }, el("i"), code),
      el("span", { class: "lt2-sec" }, sec.map(s => el("i", { class: "sec-" + s }))), el("span", { class: "lt2-lap" }, lap), el("span", { class: "lt2-gap" }, gap))),
    el("div", { class: "lt2-key" }, el("span", {}, el("i", { class: "sec-p" }), "fastest overall"), el("span", {}, el("i", { class: "sec-g" }), "personal best"),
      el("span", {}, el("i", { class: "sec-y" }), "slower")));
  const Q = [
    ["Who was the fastest of anyone in sector 2?", ["VER", "LEC", "NOR"], "LEC", "Leclerc's sector 2 is purple: nobody went faster there."],
    ["Who is 0.344 seconds behind the leader?", ["LEC", "NOR", "RUS"], "NOR", "Norris's gap reads +0.344: that's how far he is from the leader."],
    ["Russell's sectors are yellow, yellow, green. What does green mean?", ["Fastest of all", "His personal best", "Slower"], "His personal best",
     "Green = a driver's own best time in that sector, but not the best of everyone (that's purple)."],
  ];
  let qi = 0;
  const box = el("div", { class: "quiz" });
  const draw = () => {
    const [q, opts, ans, why] = Q[qi];
    const fb = el("p", { class: "quiz-fb", role: "status" });
    const next = el("button", { type: "button", class: "learn-btn", hidden: "", onclick: () => { qi = (qi + 1) % Q.length; draw(); } },
      qi === Q.length - 1 ? "Start again" : "Next question");
    box.innerHTML = "";
    box.append(el("b", { class: "quiz-q" }, `${qi + 1}/${Q.length} · ${q}`),
      el("div", { class: "quiz-opts" }, opts.map(o => el("button", { type: "button", class: "learn-btn", onclick: (e) => {
        const right = o === ans;
        $$(".quiz-opts button", box).forEach(b => { b.disabled = true; b.classList.toggle("right", b.textContent === ans); });
        if (!right) e.target.classList.add("wrong");
        fb.textContent = (right ? "Correct! " : "Not quite. ") + why; fb.className = "quiz-fb " + (right ? "ok" : "no");
        next.hidden = false; beep(right ? 880 : 220, 0.1); vibrate(right ? OK_PULSE : ERR_BUZZ);
      } }, o))), fb, next);
  };
  draw();
  return el("div", { class: "learn-timing-wrap" }, tower, widget("Quick quiz", "Read the tower above", box));
}

// ---------------------------------------------------------------- 05 tyres: pick the right tyre

function tyreCanvas(col, letter, s = 4) {   // a pixel tyre, side on: rubber, coloured band, rim
  const N = 21, [c, g] = makeCanvas(N, N, s, "learn-tyre");
  const r0 = N / 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.hypot(x + 0.5 - r0, y + 0.5 - r0);
    if (d > r0) continue;
    const k = d > r0 - 1 ? "#050506" : d > r0 - 4 ? ((x + y) % 5 === 0 ? "#26262c" : "#1b1b20") : d > r0 - 5.3 ? col : d > r0 - 6.5 ? "#1b1b20"
      : d > 2.2 ? ((Math.atan2(y - r0, x - r0) * 3 | 0) % 2 ? "#7a7a86" : "#9a9aa6") : "#444450";
    px(g, x, y, s, k);
  }
  g.fillStyle = col; g.font = `700 ${s * 4}px "Silkscreen", monospace`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(letter, r0 * s, 1.6 * s);
  return c;
}

function learnTyres() {
  const T = [["soft", "Soft", "S", "#ff3b30", 5, 1], ["medium", "Medium", "M", "#ffd60a", 4, 3], ["hard", "Hard", "H", "#f2f2f7", 3, 5],
             ["inter", "Intermediate", "I", "#30d158", 2, 3], ["wet", "Full Wet", "W", "#0a84ff", 1, 3]];
  const bar = (n, col) => el("span", { class: "tb" }, [1, 2, 3, 4, 5].map(i => el("i", { style: i <= n ? `background:${col}` : "" })));
  const cards = {};
  const row = el("div", { class: "learn-tyres" }, T.map(([id, name, l, col, grip, life]) => (cards[id] = el("div", { class: "tyre-card" },
    tyreCanvas(col, l), el("div", {}, el("b", {}, name),
      el("div", { class: "tyre-bars" }, el("span", {}, "Grip"), bar(grip, col), el("span", {}, "Life"), bar(life, col)))))));
  const st = { weather: "dry", goal: "lap", track: "street" };
  const out = el("p", { class: "tyre-why" });
  const decide = () => {
    let pick, why;
    if (st.weather === "wet") { pick = "wet"; why = "Heavy rain: only the Full Wet clears enough water to keep the car on the road."; }
    else if (st.weather === "damp") { pick = "inter"; why = "Damp or drying track: Intermediates have grooves for the water but still grip as the track dries."; }
    else if (st.goal === "lap") { pick = "soft"; why = "One flat-out lap (qualifying): the Soft gives the most grip, and you don't need it to last."; }
    else if (st.track === "rough") { pick = "hard"; why = "Long stint on a rough, fast track: the Hard survives the heat and wear the longest."; }
    else { pick = "medium"; why = "Long stint on a smooth street circuit: the Medium balances speed and how long it lasts."; }
    Object.entries(cards).forEach(([id, c]) => { c.classList.toggle("pick", id === pick); c.classList.toggle("dim", id !== pick); });
    out.textContent = why;
  };
  const tool = widget("Pick the right tyre", "Set the conditions",
    el("div", { class: "tyre-tool" },
      el("label", {}, "Weather", learnSeg([["dry", "Dry"], ["damp", "Damp"], ["wet", "Heavy rain"]], st.weather, v => { st.weather = v; decide(); }, "Weather")),
      el("label", {}, "Goal", learnSeg([["lap", "One fast lap"], ["stint", "Long stint"]], st.goal, v => { st.goal = v; decide(); }, "Goal")),
      el("label", {}, "Track", learnSeg([["street", "Smooth street"], ["rough", "Rough & fast"]], st.track, v => { st.track = v; decide(); }, "Track"))),
    row, out);
  decide();
  return tool;
}

// ---------------------------------------------------------------- 06 power: harvest and deploy

function learnPower() {
  const block = (id, name, sub) => el("div", { class: "pu-block " + id, "data-b": id }, el("b", {}, name), el("small", {}, sub));
  const diagram = el("div", { class: "pu-diagram" },
    block("fuel", "Sustainable fuel", "100% since 2026"), block("ice", "V6 turbo engine", "≈ 400 kW"),
    block("battery", "Battery", "energy store"), block("mguk", "MGU-K", "electric motor · ≈ 350 kW"), block("wheels", "Rear wheels", "≈ 750 kW total"));
  let charge = 50, speed = 300;
  const fill = el("i"), pct = el("b"), kmh = el("b"), msg = el("p", { class: "pu-msg" }, "Brake into a corner to harvest, accelerate on the straight to deploy.");
  const glow = (ids) => { $$(".pu-block", diagram).forEach(b => b.classList.toggle("on", ids.includes(b.dataset.b))); setTimeout(() => $$(".pu-block", diagram).forEach(b => b.classList.remove("on")), 1100); };
  const draw = () => { fill.style.width = charge + "%"; fill.className = charge < 20 ? "low" : ""; pct.textContent = `${charge}%`; kmh.textContent = `${speed} km/h`; };
  const act = (kind) => {
    if (kind === "brake") {
      charge = Math.min(100, charge + 20); speed = 300; glow(["wheels", "mguk", "battery"]);
      msg.textContent = "Braking: the MGU-K works as a generator, turning speed into electricity for the battery.";
    } else {
      const mom = kind === "mom", need = mom ? 30 : 20;
      if (charge < need) { speed = 318; glow(["fuel", "ice", "wheels"]); msg.textContent = "Battery too low: engine only, so you're slower on the straight. Harvest under braking first!"; }
      else {
        charge -= need; speed = mom ? 352 : 338; glow(mom ? ["battery", "mguk", "wheels", "ice"] : ["battery", "mguk", "ice", "wheels"]);
        msg.textContent = mom ? "Overtake Mode: in this example, you were close enough at the detection point to use extra electrical energy."
                              : "Deploying: the battery powers the MGU-K, adding about 350 kW on top of the engine.";
      }
    }
    draw(); beep(kind === "brake" ? 330 : 660, 0.06); vibrate(TAP);
  };
  draw();
  return el("div", { class: "learn-power" }, diagram,
    widget("Drive a lap: harvest and deploy", "Manage the battery like a driver",
      el("div", { class: "pu-sim" },
        el("div", { class: "pu-meter" }, el("small", {}, "Battery"), el("span", { class: "pu-bar" }, fill), pct),
        el("div", { class: "pu-meter" }, el("small", {}, "Top speed"), kmh)),
      el("div", { class: "pu-btns" },
        el("button", { type: "button", class: "learn-btn", onclick: () => act("brake") }, "⏷ Brake into a corner"),
        el("button", { type: "button", class: "learn-btn primary", onclick: () => act("deploy") }, "⏶ Accelerate"),
        el("button", { type: "button", class: "learn-btn mom", onclick: () => act("mom") }, "Overtake Mode")),
      msg),
    el("div", { class: "pu-split" }, el("span", { style: "--w:53%" }, "Engine ≈ 53%"), el("span", { class: "e", style: "--w:47%" }, "Electric ≈ 47%")));
}

// ---------------------------------------------------------------- 07 aero: tap the parts, switch the wing

const CAR_PARTS = [
  ["1", "Front wing", 86, 78, "The first part to meet the air: makes downforce on the front tyres and steers the airflow around the whole car. Mechanics change its flap angle at pit stops; break it and you're slow."],
  ["2", "Halo", 49, 36, "The titanium hoop over the cockpit that protects the driver's head. It has saved lives since it arrived in 2018."],
  ["3", "Sidepod", 41, 60, "Holds the radiators that cool the power unit, and shapes the air flowing to the back of the car."],
  ["4", "Floor", 56, 84, "Air moving beneath the car helps pull it toward the track. The 2026 cars use a flatter floor than the cars before them."],
  ["5", "Rear wing", 20, 29, "Pushes the rear tyres into the track. On fast tracks teams run smaller wings for less drag and more top speed."],
  ["6", "Power unit", 33, 44, "Behind the driver sit the V6 turbo engine, the MGU-K electric motor and the battery. See the lesson on how the car gets its power."],
];

function learnAero() {
  const W = 120, H = 40, s = 4;
  const [c, g] = makeCanvas(W, H, s, "learn-art aero-car");
  const d = favDriver(), p = d ? driverPalette(d) : { H: "#ffd200", S: "#e10600" }, cols = teamColors(favTeam());
  let open = false;
  Anim.add(c, (f) => {
    g.clearRect(0, 0, c.width, c.height);
    rect(g, 0, 33, W, 7, s, "#2a2a33");
    for (let i = 0; i < 8; i++) {
      const y = 6 + i * 3, x = ((i * 17 + f * (open ? 5 : 3)) % (W + 30)) - 15;
      rect(g, W - x, y, open ? 9 : 6, 1, s, open ? "rgba(48,209,88,.55)" : "rgba(120,180,255,.5)");
    }
    drawCar(g, 16, 33 - CAR_H, s, cols, [p.H, p.S], f, false, {});
  });
  const info = el("div", { class: "part-info" });
  const pins = CAR_PARTS.map(([n, name, x, y, text]) => el("button", { type: "button", class: "aero-pin", style: `left:${x}%;top:${y}%`,
    "aria-label": name, onclick: () => select(n) }, n));
  const select = (n) => {
    const part = CAR_PARTS.find(x => x[0] === n);
    pins.forEach(b => b.classList.toggle("active", b.textContent === n));
    info.innerHTML = ""; info.append(el("b", {}, `${part[0]} · ${part[1]}`), el("p", {}, part[4]));
    beep(600, 0.03); vibrate(TAP);
  };
  select("1");
  // active aero
  const [w, wg] = makeCanvas(60, 26, 4, "learn-art aero-mode");
  Anim.add(w, (f) => {
    wg.clearRect(0, 0, w.width, w.height);
    rect(wg, 0, 0, 60, 26, 4, "#121218");
    rect(wg, 18, 12, 2, 12, 4, "#3a3a44");
    rect(wg, 6, 11, 26, 2, 4, "#e8e8ee");
    if (open) rect(wg, 6, 6, 26, 2, 4, "#30d158");
    else for (let i = 0; i < 13; i++) rect(wg, 6 + i * 2, 10 - Math.floor(i / 2), 2, 1, 4, "#ff9f0a");
    for (let i = 0; i < 5; i++) {
      const y = 3 + i * 5, x = (f * (open ? 5 : 3) + i * 11) % 70 - 6;
      rect(wg, 60 - x, y, open ? 6 : 4, 1, 4, open ? "rgba(48,209,88,.7)" : "rgba(255,159,10,.7)");
    }
  });
  const modeText = el("p", { class: "small" });
  const setMode = (m) => {
    open = m === "straight";
    modeText.textContent = open ? "Straight mode: flaps open, less drag, higher top speed on the straights."
                                : "Corner mode: flaps closed, maximum downforce for grip through the corners.";
  };
  setMode("corner");
  return el("div", { class: "learn-aero" },
    el("div", { class: "aero-wrap" }, c, ...pins), el("p", { class: "small learn-hint" }, "Tap a number to learn about that part."), info,
    widget("2026 active aero", "Switch the wing like a driver does",
      el("div", { class: "aero-active" }, w, el("div", {}, learnSeg([["corner", "Corner mode"], ["straight", "Straight mode"]], "corner", setMode, "Wing mode"), modeText))));
}

// ---------------------------------------------------------------- 08 flags and 09 words: flip cards

function flagCanvas(kind) {
  const W = 24, H = 16, s = 4, [c, g] = makeCanvas(W + 4, H + 14, s, "learn-flag");
  const col = { green: "#30d158", yellow: "#ffd60a", red: "#ff3b30", blue: "#0a84ff", black: "#0b0b0f" };
  rect(g, 1, 0, 2, H + 14, s, "#8e8e93");
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let k;
    if (kind === "chequered") k = ((x >> 2) + (y >> 2)) % 2 ? "#0b0b0f" : "#f2f2f7";
    else if (kind === "blackwhite") k = x + y < W ? "#0b0b0f" : "#f2f2f7";
    else if (kind === "sc") k = "#ffd60a";
    else k = col[kind] || "#888";
    px(g, 3 + x, 1 + y + Math.round(Math.sin((x + 2) / 4)), s, k);
  }
  if (kind === "blue") for (let x = 0; x < W; x++) px(g, 3 + x, 9 + Math.round(Math.sin((x + 2) / 4)), s, "#ffd60a");
  if (kind === "sc") { g.fillStyle = "#0b0b0f"; g.font = `700 ${s * 9}px "Silkscreen", monospace`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("SC", (3 + W / 2) * s, (1 + H / 2) * s); }
  return c;
}

function learnFlags() {
  return el("div", {}, el("p", { class: "small learn-hint" }, "Guess what each flag means, then tap it to check."),
    el("div", { class: "learn-flags" }, LEARN_FLAGS.map(([k, name, what]) =>
      flipCard([flagCanvas(k), el("b", {}, name)], [el("b", {}, name), el("small", {}, what)], "flag-flip"))));
}

function learnWords(points) {
  return el("div", {}, el("p", { class: "small learn-hint" }, "Tap a word to see what it means."),
    el("div", { class: "learn-words" }, points.map(([h, t]) => flipCard(el("b", {}, h), el("small", {}, t), "word-flip"))));
}

// ---------------------------------------------------------------- page

const FACT_BACKS = {
  "350+": "About 97 metres every second: a football pitch in roughly one second.",
  "5 g": "Like five times your own weight pushing you sideways in every fast corner.",
  "24": "From March to December, on five continents.",
  "1950": "The very first World Championship race was at Silverstone, England.",
};
const LEARN_ART = { car: learnCarArt, weekend: learnWeekend, laps: learnLaps, timing: learnTiming, tyres: learnTyres,
                    power: learnPower, aero: learnAero, flags: learnFlags, words: learnWords };
const LEARN_STAGES = [
  ["Start here", ["why", "weekend", "laps"]],
  ["Follow the race", ["timing", "flags", "tyres"]],
  ["Get to know the car", ["power", "aero"]],
  ["Look up a term", ["words"]],
];

function learnLesson(ch, next) {
  const activity = el("details", { class: "learn-disclosure" }, el("summary", {}, ch.activity));
  activity.addEventListener("toggle", () => {
    if (!activity.open || activity.dataset.loaded) return;
    activity.append(LEARN_ART[ch.art](ch.points));
    activity.dataset.loaded = "true";
  });
  const notes = ch.id !== "words" && ch.points.length ? el("details", { class: "learn-disclosure" },
    el("summary", {}, "Go deeper"),
    ch.facts && el("div", { class: "learn-facts" }, ch.facts.map(([n, t]) =>
      flipCard([el("b", {}, n), el("small", {}, t)], el("small", {}, FACT_BACKS[n] || t), "fact-flip"))),
    el("div", { class: "learn-points" }, ch.points.map(([heading, text]) =>
      el("details", { class: "learn-point" }, el("summary", {}, heading), el("p", {}, text))))) : null;

  return el("details", { class: "learn-ch", id: "learn-" + ch.id, name: "f1-lesson", open: ch.id === "why" },
    el("summary", {}, ch.title),
    el("div", { class: "learn-content" },
      el("p", { class: "learn-lede" }, ch.lede),
      el("div", { class: "learn-options" }, notes, activity),
      next && el("button", { class: "learn-btn primary learn-next", type: "button", onclick: () => {
        const lesson = document.getElementById("learn-" + next.id);
        lesson.open = true;
        lesson.firstElementChild.focus({ preventScroll: true });
        lesson.scrollIntoView({ block: "start" });
      } }, `Next: ${next.title}`)));
}

function renderLearn() {
  const box = $("#learnBody"); if (!box || box.dataset.done) return;
  box.dataset.done = "1";
  const chapters = new Map(LEARN.map(ch => [ch.id, ch]));
  const path = LEARN_STAGES.slice(0, -1).flatMap(([, ids]) => ids);
  LEARN_STAGES.forEach(([title, ids]) => {
    box.append(el("section", { class: "learn-stage" }, el("h2", {}, title), ids.map(id => {
      const index = path.indexOf(id);
      return learnLesson(chapters.get(id), index >= 0 ? chapters.get(path[index + 1]) : null);
    })));
  });
  box.append(el("div", { class: "learn-cta" }, el("b", {}, "Ready? Watch a race."),
    el("div", {}, el("button", { class: "btn-play", type: "button", onclick: () => showTab("highlights") }, el("i", { class: "tri" }), "Race highlights"),
      el("button", { class: "btn-sec", type: "button", onclick: () => showTab("tracks") }, "The calendar"),
      el("button", { class: "btn-sec", type: "button", onclick: () => showTab("legends") }, "Meet the legends"))));
}
