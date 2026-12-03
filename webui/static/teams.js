// Constructor profiles are loaded when the Teams page opens.
const teamProfiles = new Map();

function openTeamPage() {
  const select = $("#teamSelect");
  if (select.options.length || !S.teams.length) return;
  const current = new Set(S.drivers.filter(driver => driver.current).flatMap(driver => driver.teams));
  const teams = [...S.teams].sort((a, b) => a.name.localeCompare(b.name));
  const group = (label, choices) => el("optgroup", { label }, choices.map(t => el("option", { value: t.id }, t.name)));
  const active = teams.filter(team => current.has(team.name));
  select.append(group("Current teams", active), group("Historic constructors", teams.filter(team => !current.has(team.name))));
  const chosen = teams.find(team => team.id === params.get("team")) || active.find(team => team.name === favTeam()) || active[0] || teams[0];
  select.value = chosen.id;
  select.addEventListener("change", () => loadTeamProfile(teams.find(team => team.id === select.value)));
  loadTeamProfile(chosen);
}

async function loadTeamProfile(team) {
  const box = $("#teamProfile");
  $$(".garage-driver-sprite", box).forEach(canvas => Anim.remove(canvas));
  const [primary, secondary] = teamColors(team.name);
  document.body.style.setProperty("--garage-primary", primary);
  document.body.style.setProperty("--garage-secondary", secondary);
  const identity = el("div", { class: "garage-identity" }, teamBadge(team.name, 52),
    el("div", {}, el("h2", {}, team.name), team.info.Country ? el("p", {}, team.info.Country) : null));
  const content = el("div", { class: "garage-content" });
  box.replaceChildren(el("div", { class: "garage-hero" }, identity, content));
  if (!teamProfiles.has(team.id)) content.append(el("p", { role: "status" }, "Loading team history…"));
  try {
    if (!teamProfiles.has(team.id)) teamProfiles.set(team.id, await api(`/api/teams/${encodeURIComponent(team.id)}`));
    if (!content.isConnected) return;
    renderTeamProfile(team, teamProfiles.get(team.id), content);
  } catch (error) {
    if (!content.isConnected) return;
    content.replaceChildren(el("p", { role: "status" }, "Team history is temporarily unavailable."),
      el("button", { class: "btn", type: "button", onclick: () => loadTeamProfile(team) }, "Try again"));
  }
}

function teamLineupSprite(driver, team, faceLeft) {
  const size = 6;
  const [canvas, ctx] = makeCanvas(32, 31, size, "garage-driver-sprite");
  canvas.setAttribute("aria-hidden", "true");
  const palette = driverPalette({ ...driver, team });
  const sameTeam = driver.teams.includes(team);
  Anim.add(canvas, frame => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const rig = (sameTeam && RIGGED[driver.id]) || cardSprite(palette);
    if (rig) {
      const facesLeft = (rig.armL[1] - rig.armL[0]) >= (rig.armR[1] - rig.armR[0]);
      ctx.save();
      if (facesLeft !== faceLeft) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
      drawRigged(ctx, rig, 6, 2, size, "idle", frame, {});
      ctx.restore();
    } else {
      drawDriver(ctx, 6, 2, size, { ...palette, id: null }, "idle", frame);
    }
  });
  return canvas;
}

function renderTeamProfile(team, profile, hero) {
  const years = profile.seasons;
  const stats = ["Constructors' Championships", "Race wins", "Podiums", "Pole positions"];
  const titles = years.filter(season => season.champion).map(season => season.year).reverse();
  const overview = el("section", { class: "garage-panel" }, el("h3", {}, "Team history"),
    el("dl", { class: "garage-milestones" },
      profile.first_race && el("div", {}, el("dt", {}, "First recorded race"), el("dd", {}, profile.first_race.race || profile.first_race.year)),
      profile.first_win && el("div", {}, el("dt", {}, "First Grand Prix win"), el("dd", {}, profile.first_win.race)),
      titles.length ? el("div", {}, el("dt", {}, "Championship seasons"), el("dd", {}, titles.join(", ")))
        : el("div", {}, el("dt", {}, "Championship seasons"), el("dd", {}, "No constructor titles recorded."))),
    el("p", { class: "small" }, "Results are listed under the constructor name used in each season."));
  const titleCount = team.stats["Constructors' Championships"] ?? titles.length;
  const statsStrip = el("dl", { class: "garage-stats" }, stats.map(label =>
    el("div", {}, el("dt", {}, label), el("dd", {}, fmt(label === stats[0] ? titleCount : (team.stats[label] ?? 0))))));
  const lineupBlock = el("div", { class: "garage-lineup" });
  const pastBlock = el("section", { class: "garage-panel" });
  const seasonBlock = el("section", { class: "garage-panel" }, el("h3", {}, "Season record"));
  const seasonResult = el("div", { class: "garage-season-result" });
  const chooser = el("select", { "aria-label": "Team season" }, years.map(r => el("option", { value: r.year }, r.year)));
  const visibleHistory = el("div", { class: "garage-history" }, overview, seasonBlock, pastBlock);
  hero.replaceChildren(lineupBlock, statsStrip);
  hero.parentElement.after(visibleHistory);
  if (!years.length) {
    lineupBlock.append(el("p", {}, "No race lineup is recorded for this constructor."));
    seasonBlock.append(el("p", {}, "No season records are available."));
    pastBlock.remove();
    return;
  }
  seasonBlock.append(seasonResult);
  const lineupLabel = el("p", { class: "garage-lineup-label" });
  const scene = el("div");
  lineupBlock.append(el("div", { class: "garage-lineup-head" }, lineupLabel,
    el("label", { class: "team-select-label" }, "Season", chooser)), scene);

  const driverLink = (id, detail) => {
    const driver = S.byId[id];
    const name = driver?.name || id.replace(/-/g, " ");
    return driver ? el("button", { type: "button", class: "garage-driver-link", onclick: () => openDriver(driver) },
      name, detail ? el("small", {}, detail) : null) : el("span", {}, name);
  };
  const teamDriverYears = new Map();
  for (const season of years) {
    for (const id of season.drivers) {
      const appearances = teamDriverYears.get(id) || [];
      appearances.push(season.year);
      teamDriverYears.set(id, appearances);
    }
  }
  const latestSeats = new Set(years[0].lineup.map(driver => driver.id));
  const former = [...teamDriverYears].filter(([id]) => !latestSeats.has(id)).sort((a, b) =>
    b[1][0] - a[1][0] || (S.byId[a[0]]?.name || a[0]).localeCompare(S.byId[b[0]]?.name || b[0]));
  const pastLinks = former.map(([id, seasons]) => {
    const spans = seasonSpans(Object.fromEntries(seasons.map(year => [year, team.name])));
    return driverLink(id, spans.map(({ from, to }) => from === to ? from : `${from}–${to}`).join(", "));
  });
  pastBlock.append(el("h3", {}, "Past drivers"),
    pastLinks.length ? el("div", { class: "garage-driver-list" }, pastLinks.slice(0, 10))
      : el("p", {}, "No previous drivers recorded."),
    pastLinks.length > 10 ? el("details", {}, el("summary", {}, `Show ${pastLinks.length - 10} more`),
      el("div", { class: "garage-driver-list" }, pastLinks.slice(10))) : null);

  const showSeason = (season) => {
    $$("canvas", scene).forEach(canvas => Anim.remove(canvas));
    const seats = season.lineup.filter(slot => S.byId[slot.id]).slice(0, 2);
    const pair = seats.map((slot, index) => {
      const driver = S.byId[slot.id];
      return el("button", { type: "button", class: "garage-driver", onclick: () => openDriver(driver) },
        teamLineupSprite(driver, team.name, index === 1),
        el("span", { class: "garage-driver-name" }, slot.number ? el("small", {}, `#${slot.number}`) : null, driver.name));
    });
    lineupLabel.replaceChildren(`${season.year} lineup`, season.lineup_race ? el("small", {}, season.lineup_race) : "");
    scene.replaceChildren(pair.length ? el("div", { class: "garage-stage" }, pair) : el("p", { class: "garage-empty" }, "No race lineup is recorded for this season."));
    seasonResult.replaceChildren(el("p", {}, season.champion ? "Won the Constructors’ Championship"
      : season.position ? `Constructor position: ${season.position}` : "No constructor standing recorded.",
      season.points !== null ? ` · ${fmt(season.points)} points` : ""),
      el("h4", {}, "Season drivers"), el("div", { class: "garage-driver-list" }, season.drivers.map(id => driverLink(id))));
  };
  chooser.addEventListener("change", () => showSeason(years.find(season => season.year === Number(chooser.value))));
  showSeason(years[0]);
}
