import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { renderScoutInsights } from "../web/ui.js";
import { formatClaimReport } from "../web/core/report.js";
import { championRates } from "../web/core/tendencies.js";
import { recommendations } from "../web/core/recommend.js";

const ROLES = ["top", "jungle", "mid", "bot", "support"];

async function recommendationRenderer() {
  const app = await readFile(new URL("../web/app.js", import.meta.url), "utf8");
  const helpers = app.slice(app.indexOf("function recommendationEvidence("), app.indexOf("// ---------- Scout ----------"));
  const globals = ["const esc = ", "const GRADE = "].map((declaration) => {
    const start = app.indexOf(declaration);
    return app.slice(start, app.indexOf("\n", start));
  }).join("\n");
  return runInNewContext(`${globals}\n${helpers}\nrenderRecommendationPlan`);
}

function game(index, {
  opponent = "OPP",
  ourTeam = "OUR",
  opponentSide = "blue",
  gameNumber = 1,
  opponentPicks = ["Rumble", "Sejuani", "Azir", "Jinx", "Rell"],
  ourPicks = ["OurCarry", "OurJungle", "OurMid", "OurBot", "OurSupport"],
  opponentBans = ["OurCarry"],
  ourBans = ["Rumble"],
  firstSide = opponentSide,
  opponentNames = ROLES.map((role) => `${opponent}-${role}`),
  ourNames = ROLES.map((role) => `${ourTeam}-${role}`),
  date = `2026-01-${String(index).padStart(2, "0")}`,
  patch = "16.1",
  missingDraft = false,
} = {}) {
  const ourSide = opponentSide === "blue" ? "red" : "blue";
  const players = (team, picks, names = ROLES.map((role) => `${team}-${role}`)) => picks.map((champion, i) => ({ name: names[i], role: ROLES[i], champion }));
  const blue = opponentSide === "blue"
    ? { team: opponent, players: players(opponent, opponentPicks, opponentNames) }
    : { team: ourTeam, players: players(ourTeam, ourPicks, ourNames) };
  const red = opponentSide === "red"
    ? { team: opponent, players: players(opponent, opponentPicks, opponentNames) }
    : { team: ourTeam, players: players(ourTeam, ourPicks, ourNames) };
  const opponentSideCode = opponentSide;
  const actions = [];
  let order = 0;
  opponentBans.forEach((champion) => actions.push({ side: opponentSideCode, type: "ban", champion, order: order++ }));
  ourBans.forEach((champion) => actions.push({ side: ourSide, type: "ban", champion, order: order++ }));
  const pushPicks = (side, picks) => picks.forEach((champion) => actions.push({ side, type: "pick", champion, order: order++ }));
  if (firstSide === opponentSideCode) {
    pushPicks(opponentSideCode, opponentPicks);
    pushPicks(ourSide, ourPicks);
  } else {
    pushPicks(ourSide, ourPicks);
    pushPicks(opponentSideCode, opponentPicks);
  }
  return {
    seriesId: `series-${index}`,
    gameNumber,
    date,
    patch,
    tournament: "Synthetic Cup",
    blue,
    red,
    actions: missingDraft ? [] : actions,
    winner: "blue",
  };
}

function rankingGames() {
  return Array.from({ length: 10 }, (_, i) => {
    const opponentPicks = [
      i < 9 ? "Rumble" : "TopAlt",
      i < 7 ? "Sejuani" : "JungleAlt",
      i < 6 ? "Azir" : "MidAlt",
      i < 5 ? "Jinx" : "BotAlt",
      i < 4 ? "Rell" : "SupportAlt",
    ];
    return game(i + 1, {
      opponentPicks,
      opponentBans: i < 7 ? ["OurCarry"] : ["OurMid"],
      firstSide: i < 8 ? "blue" : "red",
    });
  });
}

function assertEvidenceItem(item) {
  assert.equal(Number.isInteger(item.k), true, "recommendation has integer k");
  assert.equal(Number.isInteger(item.n), true, "recommendation has integer n");
  assert.equal(typeof item.reason, "string");
  assert.ok(item.reason.length > 0);
}

test("ban plan ranks current-lineup picks by Wilson lower bound and carries evidence", () => {
  const games = rankingGames();
  const plan = recommendations(games, "OUR", "OPP", { side: "blue" });
  const expected = championRates(games, "OPP", "pick", { side: "blue" })
    .filter((row) => row.n >= 5)
    .sort((a, b) => b.low - a.low || b.k - a.k || a.champion.localeCompare(b.champion))
    .slice(0, 5);

  assert.deepEqual(plan.banPlan.map((row) => row.champion), expected.map((row) => row.champion));
  assert.equal(plan.banPlan[0].champion, "Rumble");
  assert.equal(plan.banPlan[0].k, 9);
  for (const row of plan.banPlan) assertEvidenceItem(row);
});

test("ban plan skips small filtered samples", () => {
  const games = rankingGames();
  const plan = recommendations(games, "OUR", "OPP", { since: "2026-01-07" });

  assert.deepEqual(plan.banPlan, []);
});

test("opponent-derived items share the filtered sample across lineup and past-player scopes", () => {
  const games = [
    ...Array.from({ length: 2 }, (_, i) => game(i + 1, {
      date: `2026-01-0${i + 2}`,
      opponentNames: ROLES.map((role) => `OPP-old-${role}`),
    })),
    ...Array.from({ length: 4 }, (_, i) => game(i + 3, {
      date: `2026-01-0${i + 4}`,
      missingDraft: i === 0,
    })),
    game(7, { date: "2026-01-08", patch: "16.2" }),
    game(8, { date: "2026-01-09", opponentSide: "red" }),
  ];
  const filters = { side: "blue", patch: "16.1", since: "2026-01-02" };
  const assertSharedSample = (plan) => {
    const rows = [...plan.banPlan, ...plan.poolPressure];
    for (const row of rows) assert.equal(row.n, plan.sample.n, row.reason);
    for (const row of plan.poolPressure) for (const candidate of row.candidates) assert.equal(candidate.n, plan.sample.n);
    for (const row of plan.fearlessNote) for (const pick of row.picks) assert.equal(pick.n, row.gameEvidence.n);
    assert.equal(plan.firstPickNote.n, plan.sample.n);
  };

  const currentLineup = recommendations(games, "OUR", "OPP", filters);
  assert.equal(currentLineup.sample.n, 4);
  assert.match(currentLineup.sample.scope, /current lineup/);
  assertSharedSample(currentLineup);

  const includingPast = recommendations(games, "OUR", "OPP", { ...filters, includePast: true });
  assert.equal(includingPast.sample.n, 6);
  assert.match(includingPast.sample.scope, /past players/);
  assertSharedSample(includingPast);
  assert.equal(includingPast.poolPressure.find((row) => row.player === "OPP-top").appearanceEvidence.n, 4);
  assert.equal(includingPast.poolPressure.find((row) => row.player === "OPP-old-top").appearanceEvidence.n, 2);
  assert.equal(includingPast.firstPickNote.orderSubsetEvidence.n, 5);
});

test("an incomplete current roster produces an empty shared sample", () => {
  const incomplete = game(1);
  incomplete.blue.players = incomplete.blue.players.slice(0, 4);
  const plan = recommendations([incomplete], "OUR", "OPP");

  assert.equal(plan.sample.n, 0);
  assert.deepEqual(plan.banPlan, []);
  assert.deepEqual(plan.poolPressure, []);
});

test("protection, role pool pressure, draft position, and Fearless notes retain evidence", () => {
  const games = rankingGames();
  games.push(...Array.from({ length: 4 }, (_, i) => game(11 + i, { gameNumber: 3, firstSide: "red" })));
  games.push(...Array.from({ length: 5 }, (_, i) => game(15 + i, { gameNumber: 4, firstSide: "red" })));
  const plan = recommendations(games, "OUR", "OPP", { side: "blue" });

  assert.equal(plan.protectPlan[0].champion, "OurCarry");
  assert.equal(plan.protectPlan[0].scope, "general");
  assert.match(plan.protectPlan[0].reason, /first-pick it or have a backup/);
  assertEvidenceItem(plan.protectPlan[0]);

  const top = plan.poolPressure.find((row) => row.role === "top");
  assert.equal(top.thin, true);
  assert.match(top.reason, /Pool looks thin: banning Rumble and TopAlt removes 100%/);
  assert.doesNotMatch(top.reason, /proof they cannot play alternatives/);
  assert.equal(top.appearanceEvidence.n, 19);
  assert.deepEqual(top.candidates.map((row) => row.champion), ["Rumble", "TopAlt"]);
  assertEvidenceItem(top);
  for (const candidate of top.candidates) assertEvidenceItem(candidate);

  assert.equal(plan.firstPickNote.k, 11);
  assert.equal(plan.firstPickNote.n, 19);
  assert.match(plan.firstPickNote.reason, /blue side more often/);
  assert.match(plan.firstPickNote.reason, /drafted second in 11 of 19 games/);
  assertEvidenceItem(plan.firstPickNote);

  const game3 = plan.fearlessNote.find((row) => row.gameNumber === 3);
  const game4 = plan.fearlessNote.find((row) => row.gameNumber === 4);
  assert.match(game3.reason, /n too small/);
  assert.equal(game3.gameEvidence.n, 4);
  assert.equal(game4.gameEvidence.n, 5);
  assert.equal(game3.n, 4);
  assert.equal(game4.n, 5);
  assert.match(game4.reason, /Game 4/);
  assert.doesNotMatch(game4.reason, /not a guarantee of champion availability/);
  assertEvidenceItem(game3);
  assertEvidenceItem(game4);
  for (const pick of [...game3.picks, ...game4.picks]) assertEvidenceItem(pick);
});

test("player pool wording distinguishes a deep pool using the player's appearances", () => {
  const games = Array.from({ length: 10 }, (_, i) => game(i + 1, {
    opponentPicks: [`Top${String.fromCharCode(65 + i % 5)}`, "Sejuani", "Azir", "Jinx", "Rell"],
  }));
  const plan = recommendations(games, "OUR", "OPP");
  const top = plan.poolPressure.find((row) => row.role === "top");

  assert.equal(top.appearanceEvidence.n, 10);
  assert.match(top.reason, /Pool looks deep; no single ban removes much/);
  assert.match(top.reason, /4 of 10 appearances/);
});

test("protect plan uses general opponent bans when head-to-head n is below five", () => {
  const games = [
    ...Array.from({ length: 4 }, (_, i) => game(i + 1, {
      opponent: "OPP",
      opponentBans: i < 3 ? ["OurCarry"] : ["OtherPick"],
    })),
    ...Array.from({ length: 6 }, (_, i) => game(5 + i, {
      opponent: "OTHER",
      opponentBans: i < 5 ? ["OurCarry"] : ["OtherPick"],
    })),
  ];
  const plan = recommendations(games, "OUR", "OPP");

  assert.equal(plan.protectPlan[0].champion, "OurCarry");
  assert.equal(plan.protectPlan[0].scope, "general");
  assert.match(plan.protectPlan[0].reason, /^Opponents banned/);
  assertEvidenceItem(plan.protectPlan[0]);
});

test("every top-level recommendation and nested ban or Fearless item has k, n, and a reason", () => {
  const games = rankingGames();
  games.push(...Array.from({ length: 4 }, (_, i) => game(11 + i, { gameNumber: 3 })));
  const plan = recommendations(games, "OUR", "OPP");

  for (const row of [...plan.banPlan, ...plan.protectPlan, ...plan.poolPressure, ...plan.fearlessNote]) assertEvidenceItem(row);
  assertEvidenceItem(plan.firstPickNote);
  for (const row of plan.poolPressure) for (const candidate of row.candidates) assertEvidenceItem(candidate);
  for (const row of plan.fearlessNote) for (const pick of row.picks) assertEvidenceItem(pick);
});


test("protection uses our filtered roster and draft records even without head-to-head games", async () => {
  const oldNames = ROLES.map((role) => `OUR-old-${role}`);
  const games = [
    game(1, { opponent: "OTHER", ourNames: oldNames, date: "2026-01-02" }),
    game(2, { opponent: "OTHER", ourNames: oldNames, date: "2026-01-03" }),
    game(3, { opponent: "OTHER", date: "2026-01-04" }),
    game(4, { opponent: "OTHER", date: "2026-01-05" }),
    game(5, { opponent: "OTHER", date: "2026-01-06", opponentBans: ["Unpicked"] }),
    game(6, { opponent: "OTHER", date: "2026-01-07", missingDraft: true }),
    game(7, { opponent: "OTHER", date: "2026-01-08", patch: "16.2" }),
    game(8, { opponent: "OTHER", date: "2026-01-09", opponentSide: "red" }),
    ...Array.from({ length: 5 }, (_, i) => game(10 + i, {
      opponent: "OPP", ourTeam: "THIRD", date: `2026-01-${10 + i}`,
      opponentBans: [], ourBans: [],
    })),
  ];
  const filters = { side: "blue", since: "2026-01-02", patch: "16.1" };
  const plan = recommendations(games, "OUR", "OPP", filters);
  assert.equal(plan.sample.n, 5);
  assert.equal(plan.protectSample.n, 3);
  assert.deepEqual(plan.protectPlan.map((row) => row.champion), ["OurCarry"]);
  assert.equal(plan.protectPlan[0].k, 2);
  assert.equal(plan.protectPlan[0].n, 3);
  assert.equal(plan.protectPlan[0].picked.n, 4);
  assert.equal(plan.protectPlan[0].banEvidence.n, 0);
  assert.match(plan.protectPlan[0].reason, /Opponents banned OurCarry against OUR in 2 of 3/);
  assert.match(renderScoutInsights(plan), /title="OurCarry"/);
  assert.match(renderScoutInsights(plan), />2\/3</);
  const render = await recommendationRenderer();
  const html = render(plan, "OUR", "OPP");
  assert.match(html, /Protect our picks \(based on 3 OUR games with draft records\)/);
  assert.match(html, /Opponents banned OurCarry against OUR in 2 of 3[^<]*<span class="recommendation-count">2\/3/);

  const past = recommendations(games, "OUR", "OPP", { ...filters, includePast: true });
  assert.equal(past.protectSample.n, 5);
  assert.equal(past.protectPlan[0].k, 4);
  assert.equal(past.protectPlan[0].n, 5);
  const since = recommendations(games, "OUR", "OPP", { ...filters, since: "2026-01-05" });
  assert.equal(since.protectSample.n, 2);
  assert.equal(since.protectPlan[0].k, 1);
  assert.equal(since.protectPlan[0].n, 2);
});

test("protection continues to rank the full own sample when head-to-head games exist", () => {
  const games = [
    ...Array.from({ length: 5 }, (_, i) => game(i + 1, { opponentBans: ["OurMid"] })),
    ...Array.from({ length: 8 }, (_, i) => game(i + 6, { opponent: "OTHER", opponentBans: ["OurCarry"] })),
  ];
  const plan = recommendations(games, "OUR", "OPP");
  assert.equal(plan.protectPlan[0].champion, "OurCarry");
  assert.equal(plan.protectPlan[0].k, 8);
  assert.equal(plan.protectPlan[0].n, 13);
  assert.equal(plan.protectPlan[0].banEvidence.k, 0);
  assert.equal(plan.protectPlan[0].banEvidence.n, 5);
});

test("Fearless chips and exported evidence use each game-number sample", async () => {
  const games = [
    ...Array.from({ length: 12 }, (_, i) => game(i + 1)),
    ...Array.from({ length: 4 }, (_, i) => game(i + 13, { gameNumber: 3, opponentPicks: [i < 3 ? "Aurora" : "TopAlt", `Jungle${i}`, `Mid${i}`, `Bot${i}`, `Support${i}`] })),
    ...Array.from({ length: 2 }, (_, i) => game(i + 17, { gameNumber: 4 })),
    game(19, { gameNumber: 5 }),
  ];
  games[18].actions = games[18].actions.filter((action) => action.side !== "blue" || action.type !== "pick");
  const plan = recommendations(games, "OUR", "OPP");
  assert.equal(plan.sample.n, 19);
  const [game3, game4, game5] = plan.fearlessNote;
  assert.match(game3.reason, /Aurora \(3\/4\)/);
  assert.equal(game3.k, 3);
  assert.equal(game3.n, 4);
  assert.equal(game3.picks[0].n, 4);
  assert.equal(game4.n, 2);
  assert.equal(game5.k, 0);
  assert.equal(game5.n, 1);

  const render = await recommendationRenderer();
  const html = render(plan, "OUR", "OPP");
  assert.match(html, /Protect our picks \(based on 19 OUR games with draft records\)/);
  assert.match(html, /Game 3: Aurora \(3\/4\)[\s\S]*?<span class="recommendation-count">3\/4 ·/);
  assert.doesNotMatch(html, /Game 3: Aurora \(3\/4\)[^<]*<span class="recommendation-count">3\/19/);

  const result = { claim: { team: "OUR", verb: "bans", champion: "Azir", threshold: 0.5 }, verdict: "unproven", evidence: { k: 0, n: 0, low: 0, high: 1, grade: "thin" }, receipts: [] };
  const report = formatClaimReport(result, { ...plan, ourTeam: "OUR", opponent: "OPP" });
  assert.match(report, /Our sample:\*\* 19 OUR games with draft records/);
  assert.match(report, /Game-number pick evidence games:\*\* 3\/4/);
  assert.doesNotMatch(report.split("### Fearless: Games 3–5")[1], /Shared-sample pick evidence/);
});

test("same-team selections produce no unsupported team-specific recommendations", () => {
  const plan = recommendations(rankingGames(), "OUR", "OUR");

  assert.deepEqual(plan.banPlan, []);
  assert.deepEqual(plan.protectPlan, []);
  assert.deepEqual(plan.poolPressure, []);
  assert.match(plan.firstPickNote.reason, /different team/);
  assert.equal(plan.firstPickNote.k, 0);
  assert.equal(plan.firstPickNote.n, 0);
});