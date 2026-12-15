import test from "node:test";
import assert from "node:assert/strict";
import { wilson, grade, evidence } from "../web/core/evidence.js";
import { FearlessSeries, DRAFT_ORDER, DraftError } from "../web/core/draft.js";
import { championRates, playerPools, poolDepletion, banTargets, fearlessShift, firstAction, bansAgainst, ourPicksTargeted } from "../web/core/tendencies.js";
import { checkClaim } from "../web/core/claims.js";

const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, a + " !~ " + b);

test("wilson interval matches reference values", () => {
  const { low, high } = wilson(7, 10);
  near(low, 0.4423, 2e-3); // 90% Wilson for 7/10
  near(high, 0.8724, 2e-3);
  assert.deepEqual(wilson(0, 0), { low: 0, high: 1 });
  assert.throws(() => wilson(3, 2), RangeError);
});

test("grades punish small samples", () => {
  assert.equal(grade(4, 4), "suggestive"); // 100% of 4 is not "strong"
  assert.equal(grade(9, 10), "strong");
  assert.equal(grade(1, 2), "thin");
  assert.equal(evidence(0, 0).grade, "thin");
});

test("draft order has 10 bans and 10 picks per standard pro format", () => {
  assert.equal(DRAFT_ORDER.length, 20);
  assert.equal(DRAFT_ORDER.filter((s) => s.type === "pick").length, 10);
  assert.deepEqual(DRAFT_ORDER.slice(6, 12).map((s) => s.drafter), ["first", "second", "second", "first", "first", "second"]);
  assert.deepEqual(DRAFT_ORDER.slice(12, 16).map((s) => s.drafter), ["second", "first", "second", "first"]);
});

function fullDraft(series, champs) { for (const c of champs) series.act(c); }
const CH = Array.from({ length: 60 }, (_, i) => "Champ" + i);

test("fearless locks picks (not bans) for both teams in later games", () => {
  const s = new FearlessSeries({ bestOf: 3, teamA: "C9", teamB: "OPP" });
  s.startGame("C9");
  fullDraft(s, CH.slice(0, 20));
  s.finishGame("C9");
  const locked = s.lockedChampions();
  const picks = DRAFT_ORDER.map((st, i) => (st.type === "pick" ? CH[i] : null)).filter(Boolean);
  assert.equal(locked.size, 10);
  for (const p of picks) assert.ok(locked.has(p));
  assert.ok(!locked.has(CH[0])); // CH[0] was a ban
  s.startGame("OPP");
  assert.throws(() => s.act(picks[0]), DraftError);
  s.act(CH[0]); // banned last game, legal now
});

test("2026 First Selection: red side can draft first", () => {
  const s = new FearlessSeries({ bestOf: 3, teamA: "C9", teamB: "OPP" });
  s.startGame("C9", "OPP"); // C9 blue, OPP drafts first
  const a = s.act("X");
  assert.equal(a.team, "OPP");
  assert.equal(a.side, "red");
  assert.equal(s.nextAction().team, "C9");
  assert.equal(s.nextAction().side, "blue");
});

test("cannot reuse a champion within a draft, and skipping is bans-only", () => {
  const s = new FearlessSeries({ bestOf: 1, teamA: "A", teamB: "B" });
  s.startGame("A");
  s.act("X");
  assert.throws(() => s.act("X"), /already used/);
  for (let i = 0; i < 5; i++) s.act(null);
  assert.throws(() => s.act(null), /only bans/);
});

test("series ends at the right number of wins; final-game reset is optional", () => {
  const s = new FearlessSeries({ bestOf: 3, teamA: "A", teamB: "B", resetFinalGame: true });
  for (let g = 0; g < 2; g++) {
    s.startGame("A");
    fullDraft(s, CH.slice(g * 20, g * 20 + 20));
    s.finishGame(g === 0 ? "A" : "B");
  }
  assert.equal(s.lockedChampions().size, 0); // game 3 of Bo3 reset
  s.startGame("A");
  fullDraft(s, CH.slice(0, 20));
  s.finishGame("A");
  assert.ok(s.isOver);
  assert.throws(() => s.startGame("A"), /over/);
});

// Tiny hand-made dataset.
function g(id, n, date, blueTeam, redTeam, bluePicks, redPicks, blueBans, redBans) {
  const roles = ["top", "jungle", "mid", "bot", "support"];
  const mk = (team, picks) => ({ team, players: picks.map((c, i) => ({ name: team + "-" + roles[i], role: roles[i], champion: c })) });
  const actions = [];
  let o = 0;
  blueBans.forEach((c) => actions.push({ side: "blue", type: "ban", champion: c, order: o++ }));
  redBans.forEach((c) => actions.push({ side: "red", type: "ban", champion: c, order: o++ }));
  bluePicks.forEach((c) => actions.push({ side: "blue", type: "pick", champion: c, order: o++ }));
  redPicks.forEach((c) => actions.push({ side: "red", type: "pick", champion: c, order: o++ }));
  return { seriesId: id, gameNumber: n, date, tournament: "T", blue: mk(blueTeam, bluePicks), red: mk(redTeam, redPicks), actions, winner: "blue" };
}
const P = ["a", "b", "c", "d", "e"];
const DATA = [
  g("1", 1, "2026-01-01", "OPP", "X", ["Azir", ...P.slice(1)], ["q", "r", "s", "t", "u"], ["Rell"], ["Vi"]),
  g("1", 2, "2026-01-01", "X", "OPP", ["q2", "r", "s", "t", "u"], ["Taliyah", "a2", "b2", "c2", "d2"], ["Rell"], ["Rell"]),
  g("2", 1, "2026-01-05", "OPP", "Y", ["Azir", "a3", "b3", "c3", "d3"], P, ["Rell"], ["Kai'Sa"]),
  g("3", 1, "2026-01-09", "Y", "OPP", P, ["Azir", "a4", "b4", "c4", "d4"], ["Ezreal"], ["Vi"]),
];

test("champion rates count games, not occurrences, and keep receipts", () => {
  const bans = championRates(DATA, "OPP", "ban");
  const rell = bans.find((r) => r.champion === "Rell");
  assert.equal(rell.k, 3);
  assert.equal(rell.n, 4);
  assert.equal(rell.receipts.length, 3);
  assert.equal(rell.lastSeen, "2026-01-05");
  const picks = championRates(DATA, "OPP", "pick");
  assert.equal(picks.find((r) => r.champion === "Azir").k, 3);
  assert.equal(firstAction(DATA[0], "OPP", "pick"), "Azir");
});

test("player pools, depletion and ban targets respect fearless locks", () => {
  const pools = playerPools(DATA, "OPP");
  const top = pools.find((p) => p.role === "top");
  assert.equal(top.games, 4);
  assert.equal(top.champions[0].champion, "Azir");
  const dep = poolDepletion(DATA, "OPP", ["Azir"]);
  const d = dep.find((p) => p.role === "top");
  assert.equal(d.depletion.k, 3);
  assert.ok(!d.remaining.some((c) => c.champion === "Azir"));
  const bans = banTargets(DATA, "OPP", ["Azir"]);
  assert.ok(!bans.some((b) => b.champion === "Azir"));
  const shift = fearlessShift(DATA, "OPP");
  assert.equal(shift.game1.games, 3);
  assert.equal(shift.later.games, 1);
});

test("claim checker separates supported, contradicted and unproven", () => {
  assert.equal(checkClaim(DATA, { team: "OPP", verb: "picks", champion: "Azir", threshold: 0.25 }).verdict, "supported");
  assert.equal(checkClaim(DATA, { team: "OPP", verb: "bans", champion: "Ezreal", threshold: 0.9 }).verdict, "contradicted");
  assert.equal(checkClaim(DATA, { team: "OPP", verb: "bans", champion: "Rell", threshold: 0.8 }).verdict, "unproven");
  assert.equal(checkClaim(DATA, { team: "NOPE", verb: "bans", champion: "Rell" }).verdict, "no-record");
  const r = checkClaim(DATA, { team: "OPP", verb: "firstPicks", champion: "Azir", threshold: 0.5, minGame: 1, maxGame: 1 });
  // only the 2 game-1s where OPP made the opening pick count (in the third, the other team picked first)
  assert.equal(r.evidence.n, 2);
  assert.equal(r.evidence.k, 2);
  assert.match(r.summary, /2\/2/);
});

test("bans against us count only the opponent's bans", () => {
  // OPP faced: G1 (blue) red bans Vi; G2 (red) blue bans Rell; G3 (blue) red bans Kai'Sa; G4 (red) blue bans Ezreal
  const rows = bansAgainst(DATA, "OPP");
  assert.equal(rows.length, 4);
  for (const c of ["Vi", "Rell", "Kai'Sa", "Ezreal"]) {
    const r = rows.find((x) => x.champion === c);
    assert.equal(r.k, 1, c);
    assert.equal(r.n, 4, c);
  }
  assert.ok(rows.every((r) => r.receipts.length === r.k));
  // Rell was banned against OPP once, and OPP banned Rell itself 3 times
  assert.equal(rows.find((x) => x.champion === "Rell").bannedByUs.k, 3);
  // filters apply: only games since Jan 5 -> G3, G4
  const since = bansAgainst(DATA, "OPP", { since: "2026-01-05" });
  assert.deepEqual(since.map((r) => r.champion).sort(), ["Ezreal", "Kai'Sa"]);
  assert.ok(since.every((r) => r.n === 2));
  // side filter: OPP on blue in G1 and G3
  const blue = bansAgainst(DATA, "OPP", { side: "blue" });
  assert.deepEqual(blue.map((r) => r.champion).sort(), ["Kai'Sa", "Vi"]);
  assert.deepEqual(bansAgainst(DATA, "NOPE"), []);
});

test("our picks show how often opponents banned them", () => {
  const rows = ourPicksTargeted(DATA, "OPP");
  const azir = rows.find((r) => r.champion === "Azir");
  assert.equal(azir.picked.k, 3);
  assert.equal(azir.picked.n, 4);
  assert.equal(azir.bannedAgainst.k, 0);
  assert.ok(rows.every((r) => r.bannedAgainst.n === 4));
});
