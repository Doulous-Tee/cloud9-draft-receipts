import { FearlessSeries } from "./core/draft.js";
import { championRates, playerPools, poolDepletion, banTargets, fearlessShift, teamsIn, championsIn } from "./core/tendencies.js";
import { checkClaim, claimText } from "./core/claims.js";
import { pct, describe } from "./core/evidence.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const GRADE = { strong: "Strong", suggestive: "Suggestive", thin: "Thin" };

let GAMES = [];
let CHAMPS = [];
let TEAMS = [];

async function loadData() {
  // Real GRID-derived drafts are built locally into ../derived (never committed); otherwise use the synthetic demo.
  for (const [url, label, cls] of [["../derived/drafts.json", "GRID official data (local)", ""], ["demo/drafts.json", "SYNTHETIC demo data: fictional teams", "demo"]]) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      $("source").textContent = label + " · " + data.games.length + " games";
      $("source").className = "source " + cls;
      return data.games;
    } catch { /* try next */ }
  }
  throw new Error("No data found. Run the pipeline or scripts/make-demo.mjs.");
}

function badge(grade) { return '<span class="badge ' + grade + '">' + GRADE[grade] + "</span>"; }

function receiptsTitle(ev) {
  return ev.receipts.slice(-8).map((r) => r.date + " G" + r.gameNumber + " vs " + r.opponent).join("\n");
}

function evRow(label, ev) {
  return '<div class="row" title="' + esc(receiptsTitle(ev)) + '"><span class="name">' + esc(label) + "</span>" +
    '<span class="bar"><span class="ci" style="left:' + (ev.low * 100) + "%;width:" + ((ev.high - ev.low) * 100) + '%"></span>' +
    '<span class="pt" style="left:calc(' + (ev.rate * 100) + '% - 1px)"></span></span>' +
    '<span class="nums">' + ev.k + "/" + ev.n + " · " + pct(ev.rate) + badge(ev.grade) + "</span></div>";
}

function list(rows, label = (r) => r.champion, limit = 6) {
  if (!rows.length) return '<div class="empty">No record.</div>';
  return rows.slice(0, limit).map((r) => evRow(label(r), r)).join("");
}

function fillSelect(sel, items, value) {
  sel.innerHTML = items.map((t) => '<option value="' + esc(t.team) + '">' + esc(t.team) + " (" + t.games + " games)</option>").join("");
  if (value) sel.value = value;
}

// ---------- Scout ----------
function renderScout() {
  const team = $("scout-team").value;
  const filters = { side: $("scout-side").value || null, since: $("scout-since").value || null };
  $("scout-bans").innerHTML = list(championRates(GAMES, team, "ban", filters));
  $("scout-fp").innerHTML = list(championRates(GAMES, team, "firstPick", filters));
  const sh = fearlessShift(GAMES, team, { limit: 4, filters });
  $("scout-shift").innerHTML = "<h4>Game 1 <small>(" + sh.game1.games + " games)</small></h4>" + list(sh.game1.picks, undefined, 4) +
    "<h4>Game 2+ <small>(" + sh.later.games + " games)</small></h4>" + list(sh.later.picks, undefined, 4);
  $("scout-pools").innerHTML = playerPools(GAMES, team, filters).filter((p) => p.games >= 2).slice(0, 10).map((p) =>
    '<div class="pool"><h4>' + esc(p.name) + " <small>" + esc(p.role || "") + " · " + p.games + " games</small></h4>" + list(p.champions, undefined, 5) + "</div>").join("");
}

// ---------- Claim checker ----------
function runClaim(claim) {
  const r = checkClaim(GAMES, claim);
  const rows = r.receipts.slice().reverse().map((x) =>
    '<tr class="' + (x.hit ? "hit" : "miss") + '"><td>' + esc(x.date) + "</td><td>" + esc(x.tournament) + "</td><td>G" + x.gameNumber + "</td><td>" + esc(x.side) + "</td><td>" + esc(x.opponent) + "</td><td>" + esc(x.seriesId) + "</td></tr>").join("");
  const label = { supported: "SUPPORTED", contradicted: "CONTRADICTED", unproven: "NOT PROVEN", "no-record": "NO RECORD" }[r.verdict];
  $("c-result").innerHTML = '<div class="card"><div class="verdict ' + r.verdict + '">' + label + "</div>" +
    "<p>" + esc(claimText(claim)) + "</p>" +
    (r.evidence.n ? evRow("Observed", r.evidence) + "<p class='nums'>" + esc(describe(r.evidence)) + ". The claim needs " + pct(claim.threshold) +
      ". Supported means even the cautious end of the interval clears it; contradicted means even the generous end falls short.</p>" : "") +
    "</div>" + (rows ? '<div class="card"><h3>Receipts: every qualifying game</h3><table><tr><th>Date</th><th>Event</th><th>Game</th><th>Side</th><th>Opponent</th><th>Series</th></tr>' + rows + "</table></div>" : "");
}

function claimFromForm() {
  return { team: $("c-team").value, verb: $("c-verb").value, champion: $("c-champ").value.trim(), threshold: Number($("c-th").value) / 100,
    side: $("c-side").value || null, minGame: Number($("c-game").value) };
}

function exampleClaims() {
  // Suggest claims a coach might hear: the opponent's top ban and top first pick at ambitious thresholds.
  const out = [];
  for (const t of TEAMS.slice(0, 3)) {
    const ban = championRates(GAMES, t.team, "ban")[0];
    const fp = championRates(GAMES, t.team, "firstPick")[0];
    if (ban) out.push({ team: t.team, verb: "bans", champion: ban.champion, threshold: 0.75, side: null, minGame: 1 });
    if (fp) out.push({ team: t.team, verb: "firstPicks", champion: fp.champion, threshold: 0.3, side: null, minGame: 1 });
  }
  $("c-examples").innerHTML = "Try a claim you might hear in prep: " + out.map((c, i) => '<button data-ex="' + i + '">"' + esc(claimText(c)) + '"</button>').join("");
  $("c-examples").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const c = out[Number(b.dataset.ex)];
    $("c-team").value = c.team; $("c-verb").value = c.verb; $("c-champ").value = c.champion; $("c-th").value = Math.round(c.threshold * 100);
    $("c-side").value = ""; $("c-game").value = "1";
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
  series.startGame(us);
  renderDraft();
}

function act(champ) {
  try { series.act(champ); $("d-error").textContent = ""; } catch (e) { $("d-error").textContent = e.message; }
  renderDraft();
}

function renderDraft() {
  const [us, opp] = series.teams;
  const cur = series.current;
  const next = series.nextAction();
  $("d-status").innerHTML = series.isOver
    ? "<b>Series over:</b> " + esc(us) + " " + series.wins(us) + " – " + series.wins(opp) + " " + esc(opp)
    : "<b>Game " + series.gameNumber + "</b> of Bo" + series.bestOf + " · " + esc(us) + " " + series.wins(us) + " – " + series.wins(opp) + " " + esc(opp) +
      (next ? " · Next: <b>" + next.side + " " + next.type + "</b> (" + esc(next.side === "blue" ? cur.blueTeam : cur.redTeam) + ")" : " · Draft complete");

  const board = ["blue", "red"].map((side) => {
    const team = cur ? (side === "blue" ? cur.blueTeam : cur.redTeam) : "";
    const slots = (type) => {
      const acts = cur ? cur.actions.filter((a) => a.side === side && a.type === type) : [];
      return '<div class="slots">' + Array.from({ length: 5 }, (_, i) => {
        const a = acts[i];
        const isNext = !a && next && next.side === side && next.type === type && i === acts.length;
        return '<div class="slot ' + type + (a ? " filled" : "") + (isNext ? " next" : "") + '">' + (a ? esc(a.champion ?? "(none)") : type) + "</div>";
      }).join("") + "</div>";
    };
    return '<div class="side ' + side + '"><h4>' + side.toUpperCase() + " · " + esc(team) + "</h4>" + slots("ban") + slots("pick") + "</div>";
  }).join("");
  $("d-board").innerHTML = board;

  const locked = cur ? [...cur.locked] : [...series.lockedChampions()];
  const used = cur ? cur.actions.map((a) => a.champion).filter(Boolean) : [];
  $("d-lockcount").textContent = "(" + locked.length + ")";
  $("d-locked").innerHTML = locked.length ? locked.sort().map((c) => "<span>" + esc(c) + "</span>").join("") : '<div class="empty">None yet. Locks start in game 2.</div>';

  $("d-champs").innerHTML = CHAMPS.map((c) => {
    const why = cur ? series.unavailableReason(c) : "series over";
    return '<button class="champ" data-c="' + esc(c) + '"' + (why || !next ? " disabled" : "") + ' title="' + esc(why || "") + '">' + esc(c) + "</button>";
  }).join("");
  $("d-champs").querySelectorAll("button:not(:disabled)").forEach((b) => b.addEventListener("click", () => act(b.dataset.c)));

  const unavailable = [...locked, ...used];
  $("d-bans").innerHTML = list(banTargets(GAMES, opp, unavailable, { limit: 6 }), (r) => r.champion + " · " + r.player, 6);
  $("d-depletion").innerHTML = poolDepletion(GAMES, opp, unavailable).map((p) =>
    '<div class="dep"><b>' + esc(p.name) + "</b> <small>" + esc(p.role || "") + " · " + p.games + " games</small>" +
    '<div class="meter"><div style="width:' + (p.depletion.rate * 100) + '%"></div></div>' +
    '<div class="left">' + pct(p.depletion.rate) + " of their games were on champions now unavailable. Left: " +
    (p.remaining.length ? p.remaining.map((c) => esc(c.champion) + " " + c.k + "/" + c.n).join(", ") : "nothing proven, so expect a pocket pick") + "</div></div>").join("");

  $("d-finish").innerHTML = cur && !next
    ? "Who won game " + series.gameNumber + "? " + series.teams.map((t) => '<button data-w="' + esc(t) + '">' + esc(t) + "</button>").join("")
    : (!cur && !series.isOver ? "Who takes blue side in game " + (series.games.length + 1) + "? " + series.teams.map((t) => '<button data-b="' + esc(t) + '">' + esc(t) + "</button>").join("") : "");
  $("d-finish").querySelectorAll("button[data-w]").forEach((b) => b.addEventListener("click", () => { series.finishGame(b.dataset.w); renderDraft(); }));
  $("d-finish").querySelectorAll("button[data-b]").forEach((b) => b.addEventListener("click", () => { series.startGame(b.dataset.b); renderDraft(); }));
}

// ---------- Boot ----------
async function main() {
  GAMES = await loadData();
  TEAMS = teamsIn(GAMES);
  CHAMPS = championsIn(GAMES);
  $("champ-list").innerHTML = CHAMPS.map((c) => '<option value="' + esc(c) + '">').join("");

  document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("nav button, .tab").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    $("tab-" + b.dataset.tab).classList.add("active");
  }));

  const c9 = TEAMS.find((t) => /cloud9/i.test(t.team));
  fillSelect($("scout-team"), TEAMS);
  fillSelect($("c-team"), TEAMS);
  fillSelect($("d-us"), TEAMS, c9 ? c9.team : TEAMS[0].team);
  fillSelect($("d-opp"), TEAMS, TEAMS.find((t) => t.team !== $("d-us").value).team);
  if (c9) $("scout-team").value = TEAMS.find((t) => t !== c9).team;
  ["scout-team", "scout-side", "scout-since"].forEach((id) => $(id).addEventListener("change", renderScout));
  renderScout();

  exampleClaims();
  $("c-check").addEventListener("click", () => {
    const c = claimFromForm();
    if (!c.champion) { $("c-result").innerHTML = '<div class="card empty">Enter a champion.</div>'; return; }
    runClaim(c);
  });

  $("d-new").addEventListener("click", newSeries);
  $("d-search").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const v = e.target.value.trim();
    const match = CHAMPS.find((c) => c.toLowerCase() === v.toLowerCase());
    if (match) { act(match); e.target.value = ""; } else $("d-error").textContent = "Unknown champion: " + v;
  });
  $("d-skip").addEventListener("click", () => act(null));
  $("d-undo").addEventListener("click", () => { try { series.undo(); } catch (e) { $("d-error").textContent = e.message; } renderDraft(); });
  newSeries();
}

main().catch((e) => { document.querySelector("main").innerHTML = '<div class="card error">' + esc(e.message) + "</div>"; });
