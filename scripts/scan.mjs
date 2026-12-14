import { readFileSync } from "node:fs";
import { championRates, playerPools, draftPosition, teamsIn, gamesOf } from "../web/core/tendencies.js";
import { describe } from "../web/core/evidence.js";
const games = JSON.parse(readFileSync(new URL("../derived/drafts.json", import.meta.url))).games.filter((g) => !g.quality);
const lcs26 = games.filter((g) => g.tournament.startsWith("LCS") && g.date >= "2026");
const teams = teamsIn(lcs26).map((t) => t.team);
const f = { since: "2026-01-01" };
for (const t of teams) {
  const b = championRates(lcs26, t, "ban")[0], fp = championRates(lcs26, t, "firstPick")[0];
  const dp = draftPosition(lcs26, t);
  const strong = playerPools(lcs26, t).flatMap((p) => p.champions.slice(0,1).map((c) => p.name + "/" + c.champion + " " + c.k + "/" + c.n + " " + c.grade));
  console.log(t.padEnd(24), "| ban:", b && b.champion + " " + b.k + "/" + b.n + " " + b.grade, "| 1stPick:", fp && fp.champion + " " + fp.k + "/" + fp.n, "| red→first " + dp.red.k + "/" + dp.red.n + " blue→first " + dp.blue.k + "/" + dp.blue.n, "|", strong.join("; "));
}
// League-wide 2026: draft-first rate by side
for (const lg of ["LCK", "LEC", "LCS"]) {
  const gs = games.filter((g) => g.tournament.startsWith(lg) && g.date >= "2026");
  let redFirst = 0, n = 0, redFirstWin = 0;
  for (const g of gs) { const p = g.actions.filter((a) => a.type === "pick").sort((a, b) => a.order - b.order)[0]; if (!p) continue; n++; if (p.side === "red") redFirst++; }
  const bw = gs.filter((g) => g.winner === "blue").length;
  console.log(lg, "2026 games", gs.length, "red drafts first", redFirst + "/" + n, "blue wins", bw + "/" + gs.length);
}
