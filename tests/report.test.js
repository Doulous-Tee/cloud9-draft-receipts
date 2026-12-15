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