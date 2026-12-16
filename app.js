import { DATA_SOURCES } from "./data-sources.js";
import { FearlessSeries } from "./core/draft.js";
import { championRates, playerPools, poolDepletion, banTargets, fearlessShift, teamsIn, championsIn, draftPosition, bansAgainst, ourPicksTargeted } from "./core/tendencies.js";
import { checkClaim, claimText } from "./core/claims.js";
import { pct, describe } from "./core/evidence.js";
import { formatClaimReport } from "./core/report.js";
import { recommendations } from "./core/recommend.js";
import { liveSuggestions } from "./core/live.js";
import { championChip, filterChampions, renderChampionPicker, renderDraftBoard, renderLiveSuggestions, renderReceiptTable, renderScoutInsights } from "./ui.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const GRADE = { strong: "Strong", suggestive: "Suggestive", thin: "Thin" };

let GAMES = [];
let CHAMPS = [];
let TEAMS = [];
let lastClaimResult = null;

async function loadData() {
  for (const [url, label, cls] of DATA_SOURCES) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      $("source").textContent = label + " · " + data.games.length + " games";
      $("source").className = "source " + cls;
      return data.games.filter((g) => !g.quality); // skip games whose draft record failed the pipeline's checks
    } catch { /* try next */ }
  }
  throw new Error("No data found. Run the pipeline or scripts/make-demo.mjs.");
}

function badge(grade) { return '<span class="badge ' + grade + '">' + GRADE[grade] + "</span>"; }

function receiptsTitle(ev) {
  return ev.receipts.slice(-8).map((r) => r.date + " G" + r.gameNumber + " vs " + r.opponent).join("\n");
}

function evRow(label, ev, champion = null, htmlLabel = false) {
  const name = champion ? championChip(champion) : htmlLabel ? label : esc(label);
  return '<div class="row" title="' + esc(receiptsTitle(ev)) + '"><span class="name">' + name + "</span>" +
    '<span class="bar"><span class="ci" style="left:' + (ev.low * 100) + "%;width:" + ((ev.high - ev.low) * 100) + '%"></span>' +
    '<span class="pt" style="left:calc(' + (ev.rate * 100) + '% - 1px)"></span></span>' +
    '<span class="nums">' + ev.k + "/" + ev.n + " · " + pct(ev.rate) + badge(ev.grade) + "</span></div>";
}

function list(rows, label, limit = 6, htmlLabel = false) {
  if (!rows.length) return '<div class="empty">No record.</div>';
  return rows.slice(0, limit).map((r) => label
    ? evRow(label(r), r, null, htmlLabel)
    : evRow(r.champion, r, r.champion)).join("");
}

function fillSelect(sel, items, value) {
  sel.innerHTML = items.map((t) => '<option value="' + esc(t.team) + '">' + esc(t.team) + " (" + t.games + " games)</option>").join("");
  if (value) sel.value = value;
}

function fillPatchSelect(id) {
  const patches = [...new Set(GAMES.map((g) => g.patch).filter((patch) => patch != null && String(patch).trim()))]
    .map(String).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  $(id).innerHTML = '<option value="">All patches</option>' + patches.map((patch) => '<option value="' + esc(patch) + '">' + esc(patch) + "</option>").join("");
}

function fearlessRows(rows) {
  if (!rows.length) return '<div class="empty">n too small</div>';
  return rows.slice(0, 4).map((r) => '<div class="row"><span class="name">' + championChip(r.champion) + '</span><span class="nums">' +
    r.k + "/" + r.n + " · " + (r.n < 5 ? "n too small" : pct(r.rate)) + "</span></div>").join("");
}

function fearlessGame(gameNumber, result) {
  return '<h4>Game ' + gameNumber + ' <small>(' + result.games + ' games)</small></h4><div class="split">' +
    '<div><b>Top picks</b>' + fearlessRows(result.picks) + '</div><div><b>Top bans</b>' + fearlessRows(result.bans) + "</div></div>";
}

function recommendationEvidence(label, ev) {
  return '<div class="recommendation-evidence"><b>' + esc(label) + ":</b> " + ev.k + "/" + ev.n + " games · 90% Wilson " +
    Math.round(ev.low * 100) + "–" + Math.round(ev.high * 100) + "% · " + esc(GRADE[ev.grade] || "Unknown") + " grade</div>";
}

function recommendationExtras(item) {
  const rows = [];
  if (item.picked) rows.push(recommendationEvidence("Our pick rate", item.picked));
  if (item.banEvidence) rows.push(recommendationEvidence("Head-to-head ban evidence", item.banEvidence));
  if (item.candidates) rows.push(...item.candidates.flatMap((candidate) => [
    recommendationEvidence("Shared sample · " + candidate.champion, candidate),
    recommendationEvidence("Player picks · " + candidate.champion, candidate.appearanceEvidence || candidate),
  ]));
  if (item.appearanceEvidence) rows.push(recommendationEvidence("Player appearances", item.appearanceEvidence));
  if (item.knownOrderEvidence) rows.push(recommendationEvidence("Known-order games in shared sample", item.knownOrderEvidence));
  if (item.orderSubsetEvidence) rows.push(recommendationEvidence("First-pick rate among known-order games", item.orderSubsetEvidence));
  if (item.sideBreakdown) {
    rows.push(recommendationEvidence("Drafted first overall", item.sideBreakdown.overallFirstPick));
    rows.push(recommendationEvidence("Drafted first on blue", item.sideBreakdown.blue));
    rows.push(recommendationEvidence("Drafted first on red", item.sideBreakdown.red));
    rows.push(recommendationEvidence("Blue-side games among known-order records", item.sideBreakdown.blueGames));
    rows.push(recommendationEvidence("Red-side games among known-order records", item.sideBreakdown.redGames));
  }
  if (item.gameEvidence) rows.push(recommendationEvidence("Relevant game-number picks", item.gameEvidence));
  if (item.picks) rows.push(...item.picks.map((pick) => recommendationEvidence("Game " + item.gameNumber + " pick evidence", pick.gameEvidence || pick)));
  if (item.availabilityNote) rows.push('<div class="recommendation-evidence">' + esc(item.availabilityNote) + "</div>");
  return rows.join("");
}

function recommendationItem(item) {
  const label = item.player ? esc(item.player + " (" + (item.role || "unknown role") + "): ") : "";
  return '<li><details><summary>' + label + esc(item.reason) + ' <span class="recommendation-count">' + item.k + "/" + item.n + " · " +
    esc(GRADE[item.grade] || "Unknown") + '</span></summary>' + recommendationEvidence("Evidence", item) + recommendationExtras(item) + "</details></li>";
}

function recommendationSection(title, rows, emptyText, intro = "") {
  return '<section class="recommendation-section"><h4>' + esc(title) + "</h4>" + intro + (rows.length
    ? '<ul class="recommendation-list">' + rows.map(recommendationItem).join("") + "</ul>"
    : '<div class="empty">' + esc(emptyText) + "</div>") + "</section>";
}

function renderRecommendationPlan(plan, ourTeam, opponent) {
  const firstPick = recommendationItem(plan.firstPickNote);
  const fearless = plan.fearlessNote.length
    ? '<ul class="recommendation-list">' + plan.fearlessNote.map(recommendationItem).join("") + "</ul>"
    : '<div class="empty">No recorded Game 3–5 picks.</div>';
  const scope = plan.sample?.scope || "no selected opponent games";
  const sampleSize = plan.sample?.n ?? 0;
  const scopeText = scope.startsWith("including ") ? scope : "with " + scope;
  const poolCaveat = plan.poolPressure.length
    ? '<details class="recommendation-caveat"><summary>About player-pool evidence</summary><p>Observed picks, not proof he can\'t play others.</p></details>'
    : "";
  return '<div class="card recommendation-card"><div class="recommendation-heading"><div><h3>Prep plan vs ' + esc(opponent || "(choose an opponent)") +
    '</h3><span>Opponent sample: ' + sampleSize + " games " + esc(scopeText) + '</span></div><span>Our team: ' + esc(ourTeam || "(choose a team)") + '</span></div><div class="recommendation-grid">' +
    recommendationSection("Ban plan", plan.banPlan, "No qualifying pick-rate evidence (at least five games required).") +
    recommendationSection("Protect our picks (based on " + (plan.protectSample?.n ?? 0) + " " + (ourTeam || "our team") + " games with draft records)", plan.protectPlan, "No recorded bans against our picked champions.") +
    recommendationSection("Opponent pool pressure", plan.poolPressure, "No player-pool records.", poolCaveat) +
    '<section class="recommendation-section"><h4>Draft position</h4><ul class="recommendation-list">' + firstPick + "</ul></section>" +
    '<section class="recommendation-section"><h4>Fearless · Games 3–5</h4>' + fearless + "</section></div></div>";
}

// ---------- Scout ----------
function scoutFilters() {
  return {
    side: $("scout-side").value || null,
    since: $("scout-since").value || null,
    patch: $("scout-patch").value || null,
    includePast: $("scout-past").checked,
  };
}

function renderScout() {
  const team = $("scout-team").value;
  const ourTeam = $("scout-our-team").value;
  const filters = scoutFilters();
  const plan = recommendations(GAMES, ourTeam, team, filters);
  $("scout-plan").innerHTML = renderRecommendationPlan(plan, ourTeam, team);
  $("scout-insights").innerHTML = renderScoutInsights(plan);
  $("scout-bans").innerHTML = list(championRates(GAMES, team, "ban", filters));
  $("scout-fp").innerHTML = list(championRates(GAMES, team, "firstPick", filters));
  const sh = fearlessShift(GAMES, team, { limit: 4, filters });
  $("scout-shift").innerHTML = [1, 2, 3, 4, 5].map((n) => fearlessGame(n, sh["game" + n])).join("");
  const dp = draftPosition(GAMES, team, filters);
  $("scout-dp").innerHTML = dp.overall.n
    ? evRow("Takes first pick (all)", dp.overall) + evRow("…when on blue side", dp.blue) + evRow("…when on red side", dp.red) +
      '<p class="nums">Since 2026, side and first pick are chosen separately ("First Selection"). In 2025 blue always picked first.</p>'
    : '<div class="empty">No draft-order record.</div>';
  $("scout-pools").innerHTML = playerPools(GAMES, team, filters).filter((p) => p.games >= 2).slice(0, 10).map((p) =>
    '<div class="pool"><h4>' + esc(p.name) + " <small>" + esc(p.role || "") + " · " + p.games + " games</small></h4>" + list(p.champions, undefined, 5) + "</div>").join("");
}

// ---------- Self-scout ----------
function renderSelf() {
  const team = $("self-team").value;
  const filters = {
    side: $("self-side").value || null,
    since: $("self-since").value || null,
    patch: $("self-patch").value || null,
    includePast: $("self-past").checked,
  };
  const against = bansAgainst(GAMES, team, filters);
  $("self-against").innerHTML = against.length ? against.slice(0, 8).map((r) =>
    '<div class="split">' + evRow(r.champion, r, r.champion) + '<div class="nums sub">We picked it ' + r.pickedByUs.k + "/" + r.pickedByUs.n + " · we banned it " + r.bannedByUs.k + "/" + r.bannedByUs.n + "</div></div>").join("")
    : '<div class="empty">No record.</div>';
  const top = against[0];
  $("self-summary").textContent = top
    ? "Opponents banned " + top.champion + " against " + team + " in " + top.k + " of " + top.n + " games (" + pct(top.rate) + ", 90% CI " +
      Math.round(top.low * 100) + "-" + Math.round(top.high * 100) + "%, " + GRADE[top.grade] + "). Across all " + top.n + " games, " + team + " picked it " + top.pickedByUs.k + " times and banned it " + top.bannedByUs.k + " times."
    : "";
  $("self-picks").innerHTML = ourPicksTargeted(GAMES, team, { limit: 8, filters }).map((r) =>
    '<div class="split">' + evRow(r.champion, r.picked, r.champion) + '<div class="nums sub">Opponents banned it against us ' + r.bannedAgainst.k + "/" + r.bannedAgainst.n + "</div></div>").join("") || '<div class="empty">No record.</div>';
  $("self-bans").innerHTML = list(championRates(GAMES, team, "ban", filters), undefined, 8);
  const dp = draftPosition(GAMES, team, filters);
  $("self-dp").innerHTML = dp.overall.n
    ? evRow("We take first pick (all)", dp.overall) + evRow("…when on blue side", dp.blue) + evRow("…when on red side", dp.red)
    : '<div class="empty">No draft-order record.</div>';
  $("self-pools").innerHTML = playerPools(GAMES, team, filters).filter((p) => p.games >= 2).slice(0, 10).map((p) =>
    '<div class="pool"><h4>' + esc(p.name) + " <small>" + esc(p.role || "") + " · " + p.games + " games</small></h4>" + list(p.champions, undefined, 5) + "</div>").join("");
}

// ---------- Claim checker ----------
let receiptsExpanded = false;

function renderClaimResult(claim, result) {
  const label = { supported: "Supported", contradicted: "Contradicted", unproven: "Not proven", "no-record": "No record" }[result.verdict];
  const interval = Math.round(result.evidence.low * 100) + "–" + Math.round(result.evidence.high * 100) + "%";
  $("c-result").innerHTML = '<div class="card claim-result"><div class="verdict-banner ' + result.verdict + '"><strong>' + label +
    '</strong><span>' + result.evidence.k + "/" + result.evidence.n + ' · 90% Wilson interval ' + interval + '</span></div><p>' + esc(claimText(claim)) + "</p>" +
    (result.evidence.n ? evRow("Observed", result.evidence) + "<p class='nums'>" + esc(describe(result.evidence)) + ". The claim needs " + pct(claim.threshold) +
      ". Supported means even the cautious end of the interval clears it; contradicted means even the generous end falls short.</p>" : "") +
    "</div>" + renderReceiptTable(result.receipts.slice().reverse(), receiptsExpanded);
  $("c-result").querySelector("[data-receipts-toggle]")?.addEventListener("click", () => {
    receiptsExpanded = !receiptsExpanded;
    renderClaimResult(claim, result);
  });
}

function runClaim(claim) {
  const r = checkClaim(GAMES, claim);
  lastClaimResult = r;
  receiptsExpanded = false;
  $("c-download").disabled = false;
  renderClaimResult(claim, r);
}

function claimFromForm() {
  return { team: $("c-team").value, verb: $("c-verb").value, champion: $("c-champ").value.trim(), threshold: Number($("c-th").value) / 100,
    side: $("c-side").value || null, minGame: Number($("c-game").value), since: $("c-since").value || null };
}

function exampleClaims() {
  // Suggest claims a coach might hear: the opponent's top ban and top first pick at ambitious thresholds.
  const out = [];
  const c9 = TEAMS.find((t) => /cloud9/i.test(t.team));
  const featured = c9 ? [c9, ...TEAMS.filter((t) => t !== c9 && GAMES.some((g) => [g.blue.team, g.red.team].includes(c9.team) && [g.blue.team, g.red.team].includes(t.team))).slice(0, 2)] : TEAMS.slice(0, 3);
  if (c9) out.push({ team: c9.team, verb: "draftsFirst", champion: "", threshold: 0.5, side: "red", minGame: 1, since: "2026-01-01" });
  for (const t of featured) {
    const ban = championRates(GAMES, t.team, "ban")[0];
    const fp = championRates(GAMES, t.team, "firstPick")[0];
    if (ban) out.push({ team: t.team, verb: "bans", champion: ban.champion, threshold: 0.75, side: null, minGame: 1 });
    if (fp) out.push({ team: t.team, verb: "firstPicks", champion: fp.champion, threshold: 0.3, side: null, minGame: 1 });
  }
  $("c-examples").innerHTML = "Try a claim you might hear in prep: " + out.map((c, i) => '<button data-ex="' + i + '">"' + esc(claimText(c)) + '"</button>').join("");
  $("c-examples").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const c = out[Number(b.dataset.ex)];
    $("c-team").value = c.team; $("c-verb").value = c.verb; $("c-champ").value = c.champion; $("c-th").value = Math.round(c.threshold * 100);
    $("c-side").value = c.side || ""; $("c-game").value = "1"; $("c-since").value = c.since || "";
    runClaim(c);
  }));
}

// ---------- Draft room ----------
let series = null;

function newSeries() {
  const us = $("d-us").value, opp = $("d-opp").value;
  $("d-error").textContent = "";
  if (us === opp) { $("d-error").textContent = "Pick two different teams."; return; }
  series = new FearlessSeries({ bestOf: Number($("d-bo").value), teamA: us, teamB: opp, resetFinalGame: $("d-reset").checked });
  series.startGame(us, us);
  renderDraft();
}

function act(champ) {
  try {
    series.act(champ);
    $("d-error").textContent = "";
    if (champ) $("d-search").value = "";
  } catch (e) { $("d-error").textContent = e.message; }
  renderDraft();
}

function updateChampionPicker() {
  const query = $("d-search").value;
  const cur = series?.current;
  const next = series?.nextAction();
  const unavailable = new Map();
  if (!cur || !next) {
    CHAMPS.forEach((champion) => unavailable.set(champion, "No draft action available"));
  } else {
    cur.locked.forEach((champion) => unavailable.set(champion, "Fearless-locked from an earlier game"));
    cur.actions.forEach((action) => {
      if (action.champion) unavailable.set(action.champion, action.type === "ban" ? "Banned this game" : "Picked this game");
    });
  }
  const matches = filterChampions(CHAMPS, query);
  const disabledCount = matches.filter((champion) => unavailable.has(champion)).length;
  $("d-picker-count").textContent = "Showing " + matches.length + " of " + CHAMPS.length + " champions · " + disabledCount + " unavailable";
  $("d-champs").innerHTML = renderChampionPicker(CHAMPS, query, unavailable);
  $("d-champs").querySelectorAll("button:not(:disabled)").forEach((button) => button.addEventListener("click", () => act(button.dataset.c)));
}

function renderDraft() {
  const [us, opp] = series.teams;
  const cur = series.current;
  const next = series.nextAction();
  $("d-status").innerHTML = series.isOver
    ? "<b>Series over:</b> " + esc(us) + " " + series.wins(us) + " – " + series.wins(opp) + " " + esc(opp)
    : "<b>Game " + series.gameNumber + "</b> of Bo" + series.bestOf + " · " + esc(us) + " " + series.wins(us) + " – " + series.wins(opp) + " " + esc(opp) +
      (next ? " · Next: <b>" + esc(next.team) + " " + next.type + "</b> (" + next.side + " side, " + (next.drafter === "first" ? "first" : "second") + " drafter)" : " · Draft complete");

  $("d-board").innerHTML = renderDraftBoard({
    blueTeam: cur?.blueTeam || series.teams[0],
    redTeam: cur?.redTeam || series.teams[1],
    firstTeam: cur?.firstTeam || series.teams[0],
    actions: cur?.actions || [],
    nextAction: next,
  });
  $("d-nextup").innerHTML = renderLiveSuggestions(liveSuggestions(GAMES, us, opp, series, scoutFilters()));

  const locked = cur ? [...cur.locked] : [...series.lockedChampions()];
  const used = cur ? cur.actions.map((a) => a.champion).filter(Boolean) : [];
  $("d-lockcount").textContent = "(" + locked.length + ")";
  $("d-locked").innerHTML = locked.length ? locked.sort().map((c) => championChip(c)).join("") : '<div class="empty">None yet. Locks start in game 2.</div>';

  updateChampionPicker();

  const unavailable = [...locked, ...used];
  $("d-bans").innerHTML = list(banTargets(GAMES, opp, unavailable, { limit: 6 }), (r) => championChip(r.champion) + " · " + esc(r.player), 6, true);
  $("d-depletion").innerHTML = poolDepletion(GAMES, opp, unavailable).map((p) =>
    '<div class="dep"><b>' + esc(p.name) + "</b> <small>" + esc(p.role || "") + " · " + p.games + " games</small>" +
    '<div class="meter"><div style="width:' + (p.depletion.rate * 100) + '%"></div></div>' +
    '<div class="left">' + pct(p.depletion.rate) + " of their games were on champions now unavailable. Left: " +
    (p.remaining.length ? p.remaining.map((c) => championChip(c.champion) + " " + c.k + "/" + c.n).join(", ") : "nothing proven, so expect a pocket pick") + "</div></div>").join("");

  $("d-finish").innerHTML = cur && !next
    ? "Who won game " + series.gameNumber + "? " + series.teams.map((t) => '<button data-w="' + esc(t) + '">' + esc(t) + "</button>").join("")
    : (!cur && !series.isOver ? "Game " + (series.games.length + 1) + ": blue side <select id='d-blue'>" + series.teams.map((t) => "<option>" + esc(t) + "</option>").join("") + "</select> first pick <select id='d-first'>" + series.teams.map((t) => "<option>" + esc(t) + "</option>").join("") + "</select> <button data-b='1' class='primary'>Start game</button>" : "");
  $("d-finish").querySelectorAll("button[data-w]").forEach((b) => b.addEventListener("click", () => { series.finishGame(b.dataset.w); renderDraft(); }));
  $("d-finish").querySelectorAll("button[data-b]").forEach((b) => b.addEventListener("click", () => { series.startGame($("d-blue").value, $("d-first").value); renderDraft(); }));
}

// ---------- Boot ----------
async function main() {
  GAMES = await loadData();
  TEAMS = teamsIn(GAMES);
  CHAMPS = championsIn(GAMES);
  fillPatchSelect("scout-patch");
  fillPatchSelect("self-patch");
  $("champ-list").innerHTML = CHAMPS.map((c) => '<option value="' + esc(c) + '">').join("");

  document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("nav button, .tab").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    $("tab-" + b.dataset.tab).classList.add("active");
  }));

  const c9 = TEAMS.find((t) => /cloud9/i.test(t.team));
  fillSelect($("scout-team"), TEAMS);
  fillSelect($("scout-our-team"), TEAMS, c9 ? c9.team : TEAMS[0].team);
  fillSelect($("self-team"), TEAMS, c9 ? c9.team : TEAMS[0].team);
  ["self-team", "self-side", "self-since", "self-patch", "self-past"].forEach((id) => $(id).addEventListener("change", renderSelf));
  renderSelf();
  fillSelect($("c-team"), TEAMS);
  fillSelect($("d-us"), TEAMS, c9 ? c9.team : TEAMS[0].team);
  fillSelect($("d-opp"), TEAMS, TEAMS.find((t) => t.team !== $("d-us").value).team);
  if (c9) {
    // default the opponent to Cloud9's most frequent opponent in the data
    const freq = new Map();
    for (const g of GAMES) if (g.blue.team === c9.team || g.red.team === c9.team) { const o = g.blue.team === c9.team ? g.red.team : g.blue.team; freq.set(o, (freq.get(o) || 0) + 1); }
    const top = [...freq].sort((a, b) => b[1] - a[1])[0];
    if (top) { $("scout-team").value = top[0]; $("d-opp").value = top[0]; }
  } else {
    const other = TEAMS.find((t) => t.team !== $("scout-our-team").value);
    if (other) $("scout-team").value = other.team;
  }
  ["scout-team", "scout-our-team", "scout-side", "scout-since", "scout-patch", "scout-past"].forEach((id) => $(id).addEventListener("change", renderScout));
  renderScout();

  exampleClaims();
  $("c-check").addEventListener("click", () => {
    const c = claimFromForm();
    if (!c.champion && c.verb !== "draftsFirst") {
      lastClaimResult = null;
      $("c-download").disabled = true;
      $("c-result").innerHTML = '<div class="card empty">Enter a champion.</div>';
      return;
    }
    runClaim(c);
  });
  $("c-download").addEventListener("click", () => {
    if (!lastClaimResult) return;
    const ourTeam = $("scout-our-team").value;
    const opponent = $("scout-team").value;
    const plan = recommendations(GAMES, ourTeam, opponent, scoutFilters());
    const reportPlan = { ...plan, ourTeam, opponent };
    const blob = new Blob([formatClaimReport(lastClaimResult, reportPlan)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "claim-report.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  });

  $("d-new").addEventListener("click", newSeries);
  $("d-search").addEventListener("input", updateChampionPicker);
  $("d-search").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const v = e.target.value.trim();
    const exact = CHAMPS.find((c) => c.toLocaleLowerCase() === v.toLocaleLowerCase());
    const availableMatches = filterChampions(CHAMPS, v).filter((champion) => !series.unavailableReason(champion));
    if (exact) act(exact);
    else if (availableMatches.length === 1) act(availableMatches[0]);
    else $("d-error").textContent = availableMatches.length ? "Search matches multiple champions; refine the name." : "No available champion matches: " + v;
  });
  $("d-skip").addEventListener("click", () => act(null));
  $("d-undo").addEventListener("click", () => { try { series.undo(); } catch (e) { $("d-error").textContent = e.message; } renderDraft(); });
  newSeries();
}

main().catch((e) => { document.querySelector("main").innerHTML = '<div class="card error">' + esc(e.message) + "</div>"; });
