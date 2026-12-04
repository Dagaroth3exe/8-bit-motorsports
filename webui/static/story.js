// The 2021 Hamilton vs Verstappen title fight, as a 9-part story on its own "Stories"
// tab. Controversies cards for that rivalry (MOMENTS entries with a storyPart id) jump
// straight to their matching part via showStoryPart(id). The real rules are injected
// right where they happen in the story, as optional inline fact cards: tap a term, see
// the fact, keep reading. STORY_TERMS holds what each inline term explains, with an
// optional interactive widget. Add beats/terms here, not new pages.

// ---------------------------------------------------------------- inline fact injection

function storyPointsWidget() {
  const pts = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const big = el("b", { class: "pts-big" }), note = el("small");
  const show = (p) => {
    big.textContent = p <= 10 ? `${pts[p - 1]} pts` : "0 pts";
    note.textContent = `Finish P${p}` + (p > 10 ? ": only the top 10 score" : p === 1 ? ": a win!" : "");
  };
  const slider = el("input", { type: "range", min: 1, max: 20, value: 1, class: "learn-range", "aria-label": "Finishing position",
    oninput: (e) => show(+e.target.value) });
  show(1);
  return el("div", { class: "story-widget" }, el("div", { class: "pts-show" }, big, note), slider);
}

function storySectorVisual() {
  const sectors = [
    { label: "Purple", meaning: "Fastest sector by anyone in this session.", className: "purple" },
    { label: "Green", meaning: "This driver’s personal best sector, but not the session’s fastest.", className: "green" },
    { label: "Yellow", meaning: "Slower than this driver’s personal best sector.", className: "yellow" },
  ];
  const detail = el("p", { class: "story-sector-detail", role: "status" });
  const buttons = sectors.map((sector, index) => el("button", {
    type: "button", class: `story-sector story-sector--${sector.className}`,
    "aria-pressed": "false", onclick: () => { vibrate(TAP); select(index); },
  }, el("small", {}, `SECTOR ${index + 1}`), el("b", {}, sector.label)));

  function select(index) {
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
    detail.textContent = sectors[index].meaning;
  }
  select(0);
  return el("div", { class: "story-visual" },
    el("p", {}, "One lap is split into three timed sectors. Tap each example to read its colour."),
    el("div", { class: "story-sector-grid", "aria-label": "Example sector timing colours" }, buttons),
    detail,
    el("small", { class: "story-sector-caption" },
      "Illustrative example. These colours compare sector times, and the fastest complete lap is the sum of all three sectors."));
}

function storySafetyCarVisual() {
  const stages = [
    {
      title: "Before the safety car",
      cars: [["HAM", "leader"], ["LAP", "lapped"], ["VER", "rival"]],
      note: "The leaders are separated by time on track. Lapped cars have completed fewer laps.",
    },
    {
      title: "Behind the safety car",
      cars: [["SC", "safety"], ["HAM", "leader"], ["LAP", "lapped"], ["VER", "rival"]],
      note: "Everyone slows behind the safety car and the gap between the leaders closes.",
    },
    {
      title: "Abu Dhabi: the restart",
      cars: [["HAM", "leader"], ["VER", "rival"]],
      note: "At Abu Dhabi, the five lapped cars between Hamilton and Verstappen were allowed past before racing resumed. Other lapped cars were not sent past.",
    },
  ];
  const title = el("b");
  const order = el("div", { class: "story-safety-order", "aria-label": "Illustrated track order" });
  const note = el("p", { role: "status" });
  const slider = el("input", { type: "range", min: 0, max: 2, value: 0,
    class: "learn-range", "aria-label": "Safety car sequence" });
  function update() {
    const stage = stages[Number(slider.value)];
    slider.setAttribute("aria-valuetext", stage.title);
    title.textContent = stage.title;
    order.replaceChildren(...stage.cars.map(([name, type]) =>
      el("span", { class: `story-safety-car story-safety-car--${type}` }, name)));
    note.textContent = stage.note;
  }
  slider.addEventListener("input", update);
  update();
  return el("div", { class: "story-visual" },
    el("p", {}, "Move through the stages. The markers show a simplified order of the cars."),
    slider, title, order, note);
}

// Side section. The car's nose is to the right, so air enters from the right.
function drawStoryDrsWing(ctx, x, y, scale, open) {
  const angle = open ? 0.035 : 0.49;
  const hingeX = 18;
  const hingeY = 17;
  const drawProfile = (color, outline) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(outline));
  };

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  drawProfile("#5b6274", "M 62 44 L 72 48 L 79 83 L 66 83 Z");
  // A translucent endplate keeps the flap and linkage visible.
  drawProfile("#8294ad42", "M 12 11 L 23 11 L 24 34 L 89 39 L 99 48 L 68 59 L 25 57 L 12 43 Z");
  drawProfile("#bbc2d0", "M 43 45 Q 61 39 88 45 L 99 48 Q 97 56 78 56 Q 62 55 43 45 Z");
  drawProfile("#727d91", "M 77 34 L 83 34 L 83 47 L 77 47 Z");

  ctx.save();
  ctx.translate(hingeX, hingeY);
  ctx.rotate(angle);
  drawProfile("#ffd15a", "M -4 -2 Q 20 -8 45 -4 Q 53 -3 53 2 Q 37 8 17 4 Z");
  ctx.restore();

  ctx.lineCap = "round";
  ctx.strokeStyle = "#ff7184";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(74, 34);
  ctx.lineTo(hingeX + Math.cos(angle) * 34, hingeY + Math.sin(angle) * 34);
  ctx.stroke();
  drawProfile("#ff7184", "M 65 29 L 85 31 L 85 37 L 65 36 Z");

  ctx.fillStyle = "#79deed";
  ctx.beginPath();
  ctx.arc(hingeX, hingeY, 3.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStoryDrsCarAirflow(ctx, open, frame) {
  const path = open
    ? "M 139 72 C 103 72 83 83 58 84 C 38 85 23 84 10 83"
    : "M 139 72 C 103 72 83 65 59 65 C 37 65 23 64 10 61";
  const tipY = open ? 83 : 61;
  const stream = new Path2D(path);

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#6eabc96b";
  ctx.stroke(stream);
  ctx.strokeStyle = "#a4deff";
  ctx.setLineDash([7, 11]);
  ctx.lineDashOffset = -(frame % 6) * 3;
  ctx.stroke(stream);
  ctx.setLineDash([]);
  ctx.stroke(new Path2D(`M 17 ${tipY - 5} L 10 ${tipY} L 17 ${tipY + 5}`));
  ctx.restore();
}

function storyDrsVisual() {
  const toggle = el("input", { type: "checkbox" });
  const [car, carCtx] = makeCanvas(400, 166, 1);
  const [air, airCtx] = makeCanvas(400, 166, 1, "story-drs-air");
  car.setAttribute("aria-hidden", "true");
  air.setAttribute("aria-hidden", "true");
  const status = el("p", { role: "status" });
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function renderAirflow(frame) {
    airCtx.clearRect(0, 0, air.width, air.height);
    drawStoryDrsCarAirflow(airCtx, toggle.checked, reducedMotion.matches ? 0 : frame);
  }

  function render() {
    const open = toggle.checked;
    carCtx.clearRect(0, 0, car.width, car.height);
    carCtx.save();
    carCtx.translate(0, 34);
    drawCar(carCtx, 6, 8, 4, ["#31877f", "#8ce2d5", "#d6e1e8"], ["#f7ce46", "#9b772b"]);
    // Replace the sprite's fixed rear wing with the live assembly above its rear wheel.
    carCtx.clearRect(36, 36, 30, 34);
    drawStoryDrsWing(carCtx, 29, 36, 0.45, open);
    carCtx.restore();

    // A qualitative force arrow, distinct from the animated airflow.
    const forceTop = open ? 34 : 9;
    carCtx.fillStyle = "#f7a862";
    carCtx.fill(new Path2D(`M 50 ${forceTop} H 54 V 49 H 61 L 52 59 L 43 49 H 50 Z`));
    carCtx.font = "600 15px sans-serif";
    carCtx.fillText(open ? "Less rear downforce" : "More rear downforce", 68, 47);
    carCtx.fillStyle = "#a4deff";
    carCtx.font = "600 13px sans-serif";
    carCtx.fillText(open ? "Airflow through the gap" : "Airflow over the wing", 178, 68);
    renderAirflow(Anim.frame);

    status.textContent = open
      ? "Open. The actuator rotates the flap. More air can flow through the wider gap, and the wing produces less drag and downforce."
      : "Closed. The gap is narrow, and the illustrated airflow passes over the flap. The wing produces more downforce and drag.";
  }

  toggle.addEventListener("change", () => { vibrate(TAP); render(); });
  render();
  Anim.add(air, renderAirflow);
  return el("div", { class: "story-visual" },
    el("label", { class: "story-visual-control" }, toggle, "Open the rear-wing flap"),
    el("figure", { class: "story-drs-view" }, el("figcaption", {}, "Airflow and downforce on the car"),
      el("div", { class: "story-drs-car" }, car, air)),
    status);
}

function storyUndercutVisual() {
  const stages = [
    { label: "Before the stops", order: [["HAM", "Used mediums"], ["VER", "Used mediums"]],
      note: "Hamilton leads. Verstappen is close enough to try a different strategy." },
    { label: "Verstappen pits first", order: [["HAM", "Stays out on mediums"], ["VER", "Fresh hards"]],
      note: "Verstappen uses his fresh tyres to gain time while Hamilton stays out." },
    { label: "Hamilton pits", order: [["VER", "Hards already up to speed"], ["HAM", "Fresh hards"]],
      note: "Hamilton rejoins behind Verstappen. The first stop has reversed their order." },
  ];
  const order = el("ol", { class: "story-race-order", "aria-label": "Order of the two title rivals" });
  const summary = el("div", { class: "story-visual", role: "status" },
    el("strong", {}), order, el("p", {}));
  const slider = el("input", { type: "range", min: 0, max: stages.length - 1, value: 0,
    class: "learn-range", "aria-label": "First pit stop sequence" });

  function showStage() {
    const stage = stages[Number(slider.value)];
    slider.setAttribute("aria-valuetext", stage.label);
    summary.firstElementChild.textContent = stage.label;
    order.replaceChildren(...stage.order.map(([driver, tyres]) =>
      el("li", { class: `story-race-order-${driver.toLowerCase()}` }, el("b", {}, driver), el("span", {}, tyres))));
    summary.lastElementChild.textContent = stage.note;
  }

  slider.addEventListener("input", showStage);
  showStage();
  return el("div", { class: "story-visual" }, slider, summary);
}

function storyTyreComparison(selected) {
  const note = el("p", { class: "story-visual-note", role: "status" });
  const wet = el("input", { type: "checkbox", checked: selected === "intermediate" });
  const tyre = (type, title, detail) => el("div", {
    class: `story-tread-card${selected === type ? " is-selected" : ""}`,
  },
  el("strong", {}, title),
  el("div", { class: "story-tread-road", "aria-hidden": "true" },
    el("div", { class: `story-tread story-tread--${type}` }),
    type === "intermediate" ? el("span", { class: "story-tread-flow" }, el("span", {}, "←"), el("span", {}, "→")) : null),
  el("small", {}, detail));
  const comparison = el("div", { class: "story-tread-grid" },
    tyre("slick", "Slick", "Smooth tread"),
    tyre("intermediate", "Intermediate", "Grooves drain water"));
  function updateConditions() {
    comparison.classList.toggle("is-wet", wet.checked);
    note.textContent = wet.checked
      ? "On damp asphalt, intermediate grooves give water a path out. A slick has no channels to clear it."
      : "On dry asphalt, a slick’s smooth tread puts more rubber on the road.";
  }
  wet.addEventListener("change", () => { vibrate(TAP); updateConditions(); });
  updateConditions();
  return el("div", { class: "story-visual" },
    el("label", { class: "story-visual-control" }, wet, "Show water on track"),
    comparison, note);
}

function storyHaloVisual() {
  return el("figure", { class: "story-visual story-halo-visual" },
    el("div", { class: "story-halo-photo" },
      el("img", {
        src: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Halo_%28Formula_1%29.jpg/960px-Halo_%28Formula_1%29.jpg",
        alt: "Overhead view of a Ferrari cockpit, with the dark halo curving around the driver's helmet and attaching in front.",
        width: 960, height: 640, decoding: "async",
      }),
      el("span", { class: "story-halo-label", "aria-hidden": "true" }, "Halo")),
    el("figcaption", {}, "The curved frame sits above the cockpit and anchors in front of the driver. ",
      el("a", { href: "https://commons.wikimedia.org/wiki/File:Halo_(Formula_1).jpg" }, "Photo by Jen Ross (cropped)"),
      " · ", el("a", { href: "https://creativecommons.org/licenses/by/2.5/" }, "CC BY 2.5")));
}

function storyGrainingVisual() {
  return el("div", { class: "story-visual story-tread-grid" },
    el("div", { class: "story-tread-card" }, el("strong", {}, "Clean tread"),
      el("div", { class: "story-tread-sample", "aria-hidden": "true" }),
      el("small", {}, "Even rubber surface")),
    el("div", { class: "story-tread-card" }, el("strong", {}, "Grained tread"),
      el("div", { class: "story-tread-sample is-grained", "aria-hidden": "true" }),
      el("small", {}, "Raised rubber rolls reduce grip")));
}

const STORY_TERMS = {
  wc: { label: "World Championship",
    text: "F1 actually crowns two champions every year: the Drivers' Championship for the best driver, and the Constructors' Championship for the best team — its two drivers' points added together." },
  points: { label: "points",
    text: "The top 10 finishers in every race score points toward the title: 25 for the win, down to 1 for tenth place. Most points after the last race of the season wins it.",
    widget: storyPointsWidget },
  redflag: { label: "red-flagged",
    text: "A red flag stops the race when it is unsafe to continue. The cars return to the pit lane while the track is cleared or repaired, then the race can restart once it is safe." },
  penalty: { label: "10-second time penalty",
    text: "A time penalty adds seconds to a driver's race. Hamilton served this one while stopped in his pit box: the crew had to wait 10 seconds before touching the car." },
  chicane: { label: "first chicane",
    text: "A chicane is a quick sequence of turns in opposite directions. At Monza, drivers brake hard at the end of the main straight for a tight right, then immediately turn left." },
  halo: { label: "halo",
    text: "The halo is the titanium frame above and around the cockpit opening. It helps shield a driver's head from large debris, barriers and other cars.",
    widget: storyHaloVisual },
  gridDrop: { label: "three-place grid penalty",
    text: "A grid penalty moves a driver back from their qualifying position before a race starts. With a three-place drop and no other penalties, a driver who qualifies second would start fifth." },
  slicks: { label: "slicks",
    text: "Slicks are smooth dry-weather tyres. Toggle the water to compare them with intermediates.",
    widget: () => storyTyreComparison("slick") },
  intermediates: { label: "intermediates",
    text: "Green-marked intermediates suit damp or wet tracks. Switching too early costs time in the pits and can overheat the tyres on dry asphalt.",
    widget: () => storyTyreComparison("intermediate") },
  enginePenalty: { label: "ten-place grid penalty",
    text: "In 2021, drivers had a season allowance for each power-unit component. Hamilton took a fourth internal combustion engine, one over his allowance, so his fastest qualifying time translated to 11th on the grid." },
  trackPosition: { label: "track position",
    text: "Track position is where a driver sits in the running order. A stop can buy more grip, but it can also put the driver behind cars they then have to pass. With only a few laps left, there may be little time to win those places back." },
  graining: { label: "graining",
    text: "When a tyre slides across the track, small bits of rubber can roll up and stick to its surface. Those grains reduce grip until they wear away, which can make even a fresh tyre slow for a few laps.",
    widget: storyGrainingVisual },
  undercut: { label: "undercut",
    text: "Pit before your rival and use the grip from fresh tyres to gain enough time to get ahead when they stop. Move the slider to follow the two drivers through Austin’s first stops.",
    widget: storyUndercutVisual },
  drs: { label: "DRS",
    text: "The Drag Reduction System opened a flap on the rear wing. In the 2021 race, a driver could use it in a designated zone when they were within one second of the car ahead at the detection point and race control had enabled it.",
    widget: storyDrsVisual },
  vsc: { label: "Virtual Safety Car",
    text: "A Virtual Safety Car slows the field to a controlled pace while officials deal with an incident. No physical safety car leads the drivers, and overtaking is generally prohibited until racing resumes." },
  fastestLap: { label: "fastest lap",
    text: "In 2021, the driver with the quickest lap in the Grand Prix earned one extra championship point if they finished in the top ten. Hamilton took that point at Jeddah.",
    widget: storySectorVisual },
  safetyCar: { label: "Safety Car",
    text: "A safety car leads the field at reduced speed while a hazard is cleared. Drivers bunch up behind it, so the time gap a leader built can disappear.",
    widget: storySafetyCarVisual },
  lappedCars: { label: "lapped cars",
    text: "A lapped car has completed at least one fewer lap than the leader. Under the safety car, race control may instruct lapped cars to pass the leader and safety car, then rejoin at the back." },
};

// a tappable word inside a sentence; clicking it opens a fact card under that paragraph
function storyTerm(id) {
  const t = STORY_TERMS[id];
  return el("button", { type: "button", class: "story-term", "aria-expanded": "false",
    onclick: (e) => toggleStoryTermCard(e.currentTarget, id) }, t.label);
}

function toggleStoryTermCard(btn, id) {
  const para = btn.closest(".story-para");
  const open = btn.classList.contains("open");
  para.querySelectorAll(".story-term-card").forEach(card => {
    card.querySelectorAll("canvas").forEach(canvas => Anim.remove(canvas));
    card.remove();
  });
  para.querySelectorAll(".story-term.open").forEach(b => { b.classList.remove("open"); b.setAttribute("aria-expanded", "false"); });
  if (open) { beep(460, 0.03); vibrate(TAP); return; }
  const t = STORY_TERMS[id];
  para.append(el("div", { class: "story-term-card", role: "note" }, el("p", {}, t.text), t.widget ? t.widget() : null));
  btn.classList.add("open");
  btn.setAttribute("aria-expanded", "true");
  beep(720, 0.03); vibrate(TAP);
}

// a paragraph that can hold tappable terms; parts are strings or storyTerm() buttons
function storyPara(...parts) {
  return el("div", { class: "story-para" }, el("p", { class: "story-text" }, parts));
}

function storyPhoto(src, alt, credit) {
  return el("figure", { class: "story-scene" },
    el("img", { src, alt, loading: "lazy", decoding: "async" }),
    el("figcaption", {}, "Photo: ", credit));
}

// Reuses the dashboard highlight card so story videos feel native to the app.
function storyVideo(id, title, meta) {
  const video = { id };
  return el("button", { class: "vid-card story-video", type: "button", onclick: () => { vibrate(TAP); openVideo(video); },
    "aria-label": `Watch ${title} on YouTube` },
    el("div", { class: "vid-thumb" }, wideThumb(video, true),
      el("span", { class: "vid-round" }, "OFFICIAL F1"),
      el("span", { class: "vid-play", "aria-hidden": "true" }, "▶")),
    el("div", { class: "vid-info" }, el("b", {}, title), el("small", {}, meta)));
}

// ---------------------------------------------------------------- the story

function buildHamVerStory() {
  return el("div", { class: "story-article" },
    el("section", { class: "story-beat", id: "story-intro" },
      el("span", { class: "story-kicker" }, "Part 1 of 9"),
      el("figure", { class: "panel story-rivalry" },
        el("img", { src: "AFP_9RN4QB.avif", width: 1000, height: 667,
          alt: "Lewis Hamilton and Max Verstappen bump fists in their racing suits", decoding: "async" }),
        el("figcaption", {},
          el("h2", { class: "story-rivalry-title" }, "VER ", el("span", {}, "vs"), " HAM"),
          el("div", { class: "story-rivalry-names" },
            el("span", { class: "show-team story-rivalry-hamilton" }, "Lewis Hamilton"),
            el("span", { class: "show-team story-rivalry-verstappen" }, "Max Verstappen")))),

      storyPara("Lewis Hamilton had won six of the previous seven ", storyTerm("wc"), " titles — seven in all, tied with Michael Schumacher for the most ever. Mercedes hadn't just been good, they'd been untouchable: seven straight Constructors' Championships. Nobody had built a car good enough to beat them for a full season."),

      storyPara("Max Verstappen had been fast since he was a teenager — F1's youngest ever winner at 18. But fast wasn't enough. He needed a car that could fight Mercedes every single race, not just steal the odd win. In 2021, Red Bull finally built him one."),

      storyPara("For the first time in Hamilton's era of dominance, it wasn't going to be a coronation. It was going to be a fight — and whoever scored more ", storyTerm("points"), " across 22 races by December would be the champion."),

      el("div", { class: "story-next" }, el("p", { class: "small" }, "Next: Silverstone — the collision that turned a title fight into a feud."))),

    el("section", { class: "story-beat", id: "story-silverstone" },
      el("div", { class: "story-head" },
        el("span", { class: "story-kicker" }, "Part 2 of 9 · British GP"),
        el("h2", {}, "The Fight Turns Personal")),

      storyPhoto(
        "https://upload.wikimedia.org/wikipedia/commons/e/e4/Lewis_Hamilton_2021_Silverstone_Win_%2851349264986%29.jpg",
        "Lewis Hamilton celebrates his 2021 British Grand Prix victory with a Union Jack",
        "Jen Ross, CC BY 2.0"),

      storyPara("Nine races in, Verstappen had momentum. Red Bull had won five Grands Prix in a row, and after Saturday's Sprint he led Hamilton by 33 points. At Silverstone, Hamilton's home race, they started Sunday's Grand Prix side by side."),

      storyPara("They fought through almost every corner of the opening lap. At Copse, Hamilton attacked on the inside. Their cars touched; Verstappen spun into the barrier and was out of the race. He climbed from the car and later went to hospital for precautionary checks. The race was ", storyTerm("redflag"), " while the damaged barrier was repaired."),

      storyPara("The FIA stewards judged Hamilton predominantly at fault and gave him a ", storyTerm("penalty"), ". He served it at his pit stop, rejoined fifth, then fought back to pass Charles Leclerc with two laps left and win. Verstappen's championship lead had fallen from 33 points to eight."),

      storyVideo("FRt8hXFb0Vg", "Race Highlights | 2021 British Grand Prix", "The collision, penalty and Hamilton's recovery · YouTube"),

      el("div", { class: "story-next" }, el("p", { class: "small" }, "Next: Monza — both rivals come together again."))),

    el("section", { class: "story-beat", id: "story-monza" },
      el("div", { class: "story-head" },
        el("span", { class: "story-kicker" }, "Part 3 of 9 · Italian GP"),
        el("h2", {}, "Monza: Two Cars, One Chicane")),

      storyPhoto(
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/84/Autodromo_Nazionale_di_Monza%2C_first_chicane_-_Flickr_-_crash71100.jpg/960px-Autodromo_Nazionale_di_Monza%2C_first_chicane_-_Flickr_-_crash71100.jpg",
        "The right-left first chicane at Monza",
        el("a", { href: "https://commons.wikimedia.org/wiki/File:Autodromo_Nazionale_di_Monza,_first_chicane_-_Flickr_-_crash71100.jpg" },
          "Monza’s first chicane, 2019 · crash71100, CC0")),

      storyPara("Daniel Ricciardo beat Verstappen off the line and led for McLaren. When Verstappen came in for tyres, a slow stop cost him time. Hamilton pitted soon after and came out alongside him. On lap 26, they reached Monza’s ", storyTerm("chicane"), " side by side."),

      storyPara("Their wheels touched as the corner changed direction. The Red Bull lifted into the air and came to rest on top of the Mercedes. Both drivers climbed out, and Hamilton later credited the ", storyTerm("halo"), " with protecting him when Verstappen’s rear tyre came down over the cockpit."),

      storyPara("The FIA stewards held Verstappen mainly responsible and gave him a ", storyTerm("gridDrop"), " for the next race. Neither scored on Sunday, but two points from Saturday’s Sprint left Verstappen five clear of Hamilton. Up front, Ricciardo led home Lando Norris to give McLaren its first Grand Prix win since 2012."),

      storyVideo("1ZgniFQiTPA", "Race Highlights | 2021 Italian Grand Prix", "The first-chicane collision and McLaren’s 1–2 finish · YouTube"),

      el("div", { class: "story-next" }, el("p", { class: "small" }, "Next: Sochi, where a late shower reshuffles the race."))),

    el("section", { class: "story-beat", id: "story-sochi" },
      el("div", { class: "story-head" },
        el("span", { class: "story-kicker" }, "Part 4 of 9 · Russian GP"),
        el("h2", {}, "Sochi: When the Rain Came")),

      storyPhoto(
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/67/Starting_grid_on_2021_Russian_Grand_Prix_01.jpg/960px-Starting_grid_on_2021_Russian_Grand_Prix_01.jpg",
        "Cars and crews on the starting grid at Sochi before the 2021 Russian Grand Prix",
        [el("a", { href: "https://commons.wikimedia.org/wiki/File:Starting_grid_on_2021_Russian_Grand_Prix_01.jpg" },
          "2021 Russian GP starting grid · Rubin16"), " · ",
        el("a", { href: "https://creativecommons.org/licenses/by-sa/4.0/" }, "CC BY-SA 4.0")]),

      storyPara("Lando Norris started from his first F1 pole. Hamilton lined up fourth, and Verstappen started 20th after taking a new power unit. In the closing laps, Norris was leading with Hamilton close behind. Then rain began to fall on parts of the track. Norris stayed out on ", storyTerm("slicks"), " to try to hold the lead without another pit stop."),

      storyPara("Verstappen was running seventh when he switched to ", storyTerm("intermediates"), ". Mercedes told Hamilton more rain was coming, and he stopped for the same tyres. As the rain intensified, Norris slid off on the penultimate lap. Hamilton took the lead, and Norris eventually finished seventh."),

      storyPara("Hamilton became the first driver to win 100 Grands Prix. Verstappen's early tyre switch helped him finish second from last on the grid. That recovery kept the title fight close: Hamilton left Sochi just two points ahead."),

      storyVideo("Jjw1x6xQo7s", "Race Highlights | 2021 Russian Grand Prix", "The late rain, the tyre calls and Hamilton’s 100th win · YouTube"),

      el("div", { class: "story-next" }, el("p", { class: "small" }, "Next: Istanbul, where another damp race puts tyre strategy in the spotlight."))),

    el("section", { class: "story-beat", id: "story-istanbul" },
      el("div", { class: "story-head" },
        el("span", { class: "story-kicker" }, "Part 5 of 9 · Turkish GP"),
        el("h2", {}, "Istanbul: How Long Can You Stay Out?")),

      storyPhoto(
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c1/Formula_1_Turkish_GP_2021_-_2.ogg/960px-Formula_1_Turkish_GP_2021_-_2.ogg.jpg",
        "Formula 1 cars kick up spray through Turns 4 and 5 at Istanbul Park",
        [el("a", { href: "https://commons.wikimedia.org/wiki/File:Formula_1_Turkish_GP_2021_-_2.ogg" },
          "Still from Saturday at the 2021 Turkish GP · SAİT71"), " · ",
        el("a", { href: "https://creativecommons.org/licenses/by-sa/4.0/" }, "CC BY-SA 4.0")]),

      storyPara("Hamilton was fastest in qualifying, but a new engine meant a ", storyTerm("enginePenalty"), ". He started 11th. His Mercedes teammate Valtteri Bottas inherited pole, with Verstappen alongside him. The track stayed damp on Sunday, so most drivers who stopped simply swapped worn intermediates for fresh ones."),

      storyPara("As the cars ahead made their stops, Hamilton climbed to third. He wanted to keep his ", storyTerm("trackPosition"), " and finish on the tyres he had. Mercedes wanted him on fresh rubber. Esteban Ocon did make it to the finish without stopping, taking tenth for Alpine on his original set."),

      storyPara("Hamilton finally stopped at the end of lap 50 of 58. He dropped to fifth, and ", storyTerm("graining"), " on the new tyres made it hard to gain those places back. Bottas won, Verstappen finished second, and Hamilton stayed fifth. Verstappen left Istanbul six points ahead with six races to go."),

      storyVideo("ZGRpHy0qoN4", "Race Highlights | 2021 Turkish Grand Prix", "Bottas’s win and Hamilton’s late tyre stop · YouTube"),

      el("div", { class: "story-next" }, el("p", { class: "small" }, "Next: Austin, where stopping early puts Verstappen back in front."))),

    el("section", { class: "story-beat", id: "story-austin" },
      el("div", { class: "story-head" },
        el("span", { class: "story-kicker" }, "Part 6 of 9 · United States GP"),
        el("h2", {}, "Austin: The Undercut")),

      storyPhoto(
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a9/2021_United_States_Grand_Prix_23_%28cropped%29.jpg/960px-2021_United_States_Grand_Prix_23_%28cropped%29.jpg",
        "Hamilton’s Mercedes and Verstappen’s Red Bull side by side on the track at Austin",
        [el("a", { href: "https://commons.wikimedia.org/wiki/File:2021_United_States_Grand_Prix_23_(cropped).jpg" },
          "2021 United States GP · rsyphotography (cropped)"), " · ",
        el("a", { href: "https://creativecommons.org/licenses/by/2.0/" }, "CC BY 2.0")]),

      storyPara("Verstappen started on pole at the Circuit of the Americas, but Hamilton got away better from second and took the lead into Turn 1. Verstappen stayed close. Red Bull brought him in at the end of lap 10 for hard tyres, three laps before Hamilton. By the time Hamilton rejoined, Verstappen was ahead. The ", storyTerm("undercut"), " had worked."),

      storyPara("Red Bull went first again at the second round of stops. Hamilton stayed out longer, trading time on older tyres for a fresher set at the end. He had 19 laps to close the gap after his final stop."),

      storyPara("Hamilton got close, but Verstappen stayed ahead to win by 1.333 seconds. The result doubled his championship lead from six points to twelve with five races left."),

      storyVideo("-Ee08uFurok", "Race Highlights | 2021 United States Grand Prix", "The Turn 1 pass, early pit stops and late chase · YouTube"),

      el("div", { class: "story-next" }, el("p", { class: "small" }, "Next: São Paulo, where Hamilton fights back through the field."))),

    el("section", { class: "story-beat", id: "story-saopaulo" },
      el("div", { class: "story-head" },
        el("span", { class: "story-kicker" }, "Part 7 of 9 · São Paulo GP"),
        el("h2", {}, "São Paulo: From the Back to the Front")),

      storyPhoto(
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/84/Vista_a%C3%A9rea_del_Aut%C3%B3dromo_Jos%C3%A9_Carlos_Pace_05.jpg/960px-Vista_a%C3%A9rea_del_Aut%C3%B3dromo_Jos%C3%A9_Carlos_Pace_05.jpg",
        "Aerial view of the Interlagos circuit and the surrounding São Paulo neighbourhood",
        [el("a", { href: "https://commons.wikimedia.org/wiki/File:Vista_a%C3%A9rea_del_Aut%C3%B3dromo_Jos%C3%A9_Carlos_Pace_05.jpg" },
          "Interlagos, 2025 · ProtoplasmaKid"), " · ",
        el("a", { href: "https://creativecommons.org/licenses/by-sa/4.0/" }, "CC BY-SA 4.0")]),

      storyPara("Verstappen arrived at Interlagos 19 points ahead after winning in Mexico City. Hamilton set Friday’s fastest qualifying time, but the opening in his rear wing exceeded the permitted gap in an FIA check. He was disqualified from qualifying and started Saturday’s Sprint 20th."),

      storyPara("Hamilton gained 15 places in the 24-lap Sprint to finish fifth. A separate five-place penalty for a new engine put him tenth on Sunday’s grid. He worked his way up to second and caught Verstappen after the final pit stops. On lap 48, their first fight for the lead sent both drivers wide at Turn 4."),

      storyPara("On lap 59, Hamilton was close enough to use ", storyTerm("drs"), " down the straight to Turn 4. This time he got ahead before the corner and held the lead to the finish. Verstappen finished second, and his championship advantage was down to 14 points."),

      storyVideo("icesjjvN6Sc", "Race Highlights | 2021 Brazilian Grand Prix", "Hamilton’s Sunday comeback and the battle for the lead · YouTube"),

      el("div", { class: "story-next" }, el("p", { class: "small" }, "Hamilton won again in Qatar, cutting the gap to eight points. Next: Jeddah."))),

    el("section", { class: "story-beat", id: "story-jeddah" },
      el("div", { class: "story-head" },
        el("span", { class: "story-kicker" }, "Part 8 of 9 · Saudi Arabian GP"),
        el("h2", {}, "Jeddah: Level Going Into the Finale")),

      storyPhoto(
        "https://upload.wikimedia.org/wikipedia/commons/d/dc/Jeddah_Corniche_Circuit_viewed_from_above.png",
        "Aerial view of the Jeddah Corniche Circuit beside the Red Sea",
        [el("a", { href: "https://commons.wikimedia.org/wiki/File:Jeddah_Corniche_Circuit_viewed_from_above.png" },
          "Jeddah Corniche Circuit, 2026 · GéoFr11"), " · ",
        el("a", { href: "https://creativecommons.org/publicdomain/zero/1.0/" }, "CC0")]),

      storyPara("With two races left, Verstappen led Hamilton by eight points. Jeddah’s fast street circuit hosted its first Grand Prix under the lights. A crash brought out the safety car, and Hamilton pitted while Verstappen stayed out. The race was then ", storyTerm("redflag"), ", allowing Verstappen to change tyres before the restart."),

      storyPara("The first restart ended with another red flag. At the next, Verstappen moved back ahead. Further incidents brought several ", storyTerm("vsc"), " periods. When the rivals fought again, Verstappen was asked to give Hamilton the position after going off track. As Verstappen slowed, Hamilton hit the back of his car; both continued."),

      storyPara("Hamilton eventually passed Verstappen and won, taking the extra point for ", storyTerm("fastestLap"), ". The stewards gave Verstappen a five-second penalty for leaving the track and gaining an advantage and, after reviewing the collision, a further ten seconds. He remained second. The two rivals went to Abu Dhabi tied on 369.5 points."),

      storyVideo("vRhhS6BnLSY", "Race Highlights | 2021 Saudi Arabian Grand Prix", "Restarts, penalties and a championship tied on points · YouTube"),

      el("div", { class: "story-next" }, el("p", { class: "small" }, "Next: Abu Dhabi — the final race decides the title."))),

    el("section", { class: "story-beat", id: "story-abudhabi" },
      el("div", { class: "story-head" },
        el("span", { class: "story-kicker" }, "Part 9 of 9 · Abu Dhabi GP"),
        el("h2", {}, "Abu Dhabi: One Lap for the Title")),

      storyPhoto(
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/YasMarina2.jpeg/960px-YasMarina2.jpeg",
        "The starting straight at Yas Marina Circuit",
        [el("a", { href: "https://commons.wikimedia.org/wiki/File:YasMarina2.jpeg" },
          "Yas Marina Circuit, 2012 · Pi3.124"), " · ",
        el("a", { href: "https://creativecommons.org/licenses/by-sa/3.0/" }, "CC BY-SA 3.0")]),

      storyPara("Tied on 369.5 points, Hamilton and Verstappen arrived for the last race. Verstappen started on pole, but Hamilton took the lead at the start and controlled much of the Grand Prix. Then, with five laps remaining, Nicholas Latifi crashed and the ", storyTerm("safetyCar"), " came out."),

      storyPara("Verstappen pitted for fresh soft tyres while Hamilton stayed out on older hard tyres. Five ", storyTerm("lappedCars"), " separated them behind the safety car. Race control initially said lapped cars would not be allowed past, then allowed those five between the title rivals to unlap themselves. The safety car came in at the end of that lap, leaving one lap of racing."),

      storyPara("Verstappen passed Hamilton at Turn 5 on the final lap and won the race and his first Drivers’ Championship. Hamilton finished second. The restart procedure was disputed: Mercedes protested, the stewards dismissed the protests, and Mercedes later withdrew its appeal."),

      storyPara("The FIA’s 2022 review found that human error meant not all lapped cars had been allowed to unlap themselves. It confirmed the race and championship results as final. The decisions at the restart remain a significant part of how the 2021 season is remembered."),

      storyVideo("7QJ-N-AQJYc", "Race Highlights | 2021 Abu Dhabi Grand Prix", "The late safety car and final-lap title decider · YouTube"),

      el("div", { class: "story-next" }, el("p", { class: "small" }, "End of the 2021 story."))));
}

function renderStories() {
  const box = $("#storiesBody"); if (!box || box.dataset.done) return;
  box.dataset.done = "1";
  box.append(buildHamVerStory());
}

// Jumps to the Stories tab, optionally scrolled to one part (a MOMENTS entry's storyPart id).
function showStoryPart(id) {
  showTab("stories");
  requestAnimationFrame(() => {
    const target = id && document.getElementById(id);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}
