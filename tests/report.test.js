import test from "node:test";
import assert from "node:assert/strict";
import { formatClaimReport } from "../web/core/report.js";

const claim = { team: "Synthetic Team", verb: "bans", champion: "Azir", threshold: 0.5 };

function result(verdict, evidence = { k: 3, n: 4, low: 0.4, high: 0.9, grade: "suggestive" }, receipts = []) {
  return { claim, verdict, evidence, receipts };
}

test("formats the verdict, evidence, and every hit or miss proof game", () => {
  const report = formatClaimReport(result("supported", undefined, [
    { date: "2026-01-01", tournament: "Synthetic Cup", gameNumber: 1, side: "blue", opponent: "Other Team", seriesId: "series-1", hit: true },
    { date: "2026-01-02", tournament: "Demo League", gameNumber: 2, side: "red", opponent: "Third Team", seriesId: "series-2", hit: false },
  ]));

  assert.match(report, /\*\*Claim:\*\* Synthetic Team bans Azir in at least 50% of games/);
  assert.match(report, /\*\*Verdict:\*\* Supported/);
  assert.match(report, /\*\*Games:\*\* 3\/4/);
  assert.match(report, /\*\*90% Wilson interval:\*\* 40–90%/);
  assert.match(report, /\*\*Evidence grade:\*\* Suggestive/);
  assert.match(report, /\| 2026-01-01 \| Synthetic Cup \| Game 1 \| blue \| Other Team \| series-1 \| Hit \|/);
  assert.match(report, /\| 2026-01-02 \| Demo League \| Game 2 \| red \| Third Team \| series-2 \| Miss \|/);
});

test("uses readable labels for every checker verdict", () => {
  for (const [verdict, label] of [["supported", "Supported"], ["contradicted", "Contradicted"], ["unproven", "Not proven"]]) {
    assert.match(formatClaimReport(result(verdict)), new RegExp("\\*\\*Verdict:\\*\\* " + label));
  }
});

test("reports no-record evidence and an explicit empty proof-game list", () => {
  const report = formatClaimReport(result("no-record", { k: 0, n: 0, low: 0, high: 1, grade: "thin" }));

  assert.match(report, /\*\*Verdict:\*\* No record/);
  assert.match(report, /\*\*Games:\*\* 0\/0/);
  assert.match(report, /0–100% \(no qualifying games; uninformative\)/);
  assert.match(report, /No qualifying games\./);
});

test("escapes Markdown table delimiters and formatting in untrusted receipt fields", () => {
  const report = formatClaimReport(result("unproven", undefined, [
    { date: "2026-01-01", tournament: "*Cup* | finals", gameNumber: 1, side: "blue", opponent: "[Team]", seriesId: "s|1", hit: true },
  ]));

  assert.match(report, /\\\*Cup\\\* \\\| finals/);
  assert.match(report, /\\\[Team\\\]/);
  assert.match(report, /s\\\|1/);
});

test("does not mutate the supplied checker result", () => {
  const input = result("supported", undefined, [
    { date: "2026-01-01", tournament: "Synthetic Cup", gameNumber: 1, side: "blue", opponent: "Other Team", seriesId: "series-1", hit: true },
  ]);
  const before = structuredClone(input);

  formatClaimReport(input);

  assert.deepEqual(input, before);
});

test("includes an escaped recommendations plan with evidence in the Markdown export", () => {
  const ev = { k: 7, n: 10, low: 0.45, high: 0.88, grade: "suggestive" };
  const plan = {
    ourTeam: "Our *Team*",
    opponent: "Opp | Team",
    sample: { n: 10, scope: "with Opp's current lineup" },
    banPlan: [{ champion: "Rumble", reason: "They picked Rumble in 7 of 10 games.", ...ev }],
    protectPlan: [{
      champion: "Azir",
      reason: "Opponents banned Azir against us.",
      scope: "head-to-head",
      ...ev,
      banEvidence: { k: 7, n: 8, low: 0.6, high: 0.95, grade: "suggestive" },
      sampleBanEvidence: { k: 6, n: 7, low: 0.5, high: 0.9, grade: "suggestive" },
      picked: { k: 8, n: 10, low: 0.5, high: 0.9, grade: "strong" },
    }],
    poolPressure: [{
      role: "mid",
      player: "Player [One]",
      reason: "The top two picks accounted for 9 of 10 games.",
      ...ev,
      appearanceEvidence: { k: 9, n: 10, low: 0.7, high: 0.95, grade: "strong" },
      candidates: [{ reason: "Consider banning Azir.", k: 6, n: 10, low: 0.3, high: 0.8, grade: "suggestive", appearanceEvidence: { k: 6, n: 7, low: 0.3, high: 0.8, grade: "suggestive" } }],
    }],
    firstPickNote: { reason: "They drafted first on blue.", ...ev, knownOrderEvidence: { k: 8, n: 10, low: 0.6, high: 0.9, grade: "strong" }, orderSubsetEvidence: { k: 7, n: 8, low: 0.5, high: 0.9, grade: "strong" }, sideBreakdown: {
      blue: ev, red: ev,
      blueGames: { k: 6, n: 10, low: 0.3, high: 0.8, grade: "suggestive" },
      redGames: { k: 4, n: 10, low: 0.2, high: 0.7, grade: "thin" },
    } },
    fearlessNote: [{
      gameNumber: 3,
      reason: "Game 3 n too small; observed late-game picks.",
      ...ev,
      gameEvidence: { k: 3, n: 4, low: 0.2, high: 0.8, grade: "thin" },
      picks: [{ reason: "Observed Rumble in Game 3.", ...ev, gameEvidence: { k: 3, n: 4, low: 0.2, high: 0.8, grade: "thin" } }],
    }],
  };

  const report = formatClaimReport(result("supported"), plan);

  assert.match(report, /## Draft recommendations/);
  assert.match(report, /Our \\\*Team\\\*/);
  assert.match(report, /Opp \\\| Team/);
  assert.match(report, /They picked Rumble in 7 of 10 games/);
  assert.match(report, /\*\*Shared sample:\*\* 10 games with Opp\'s current lineup/);
  assert.match(report, /Head-to-head ban evidence games:\*\* 7\/8/);
  assert.match(report, /Player appearances games:\*\* 9\/10/);
  assert.match(report, /Game-number pick evidence games:\*\* 3\/4/);
  assert.equal((report.match(/Pool caveat: observed picks, not proof he can\'t play others\./g) || []).length, 1);
  assert.match(report, /\*\*90% Wilson interval:\*\* 45–88%/);
  assert.match(report, /\*\*Evidence grade:\*\* Suggestive/);
  assert.match(report, /Player \\\[One\\\]/);
  assert.match(report, /Fearless: Games 3–5/);
  assert.match(report, /n too small/);
  assert.match(report, /not win rates or guaranteed availability/);
});