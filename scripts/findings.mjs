// Explore real tendencies (prints aggregates only). Usage: node scripts/findings.mjs [team]
import { readFileSync } from "node:fs";
import { championRates, playerPools, fearlessShift, draftPosition, teamsIn, opponentOf, gamesOf } from "../web/core/tendencies.js";
import { checkClaim } from "../web/core/claims.js";
import { describe } from "../web/core/evidence.js";
const games = JSON.parse(readFileSync(new URL("../derived/drafts.json", import.meta.url))).games.filter((g) => !g.quality);
const team = process.argv[2] || "Cloud9 Kia";
const mine = gamesOf(games, team);
console.log(team, mine.length, "games", mine[0]?.date, "to", mine.at(-1)?.date);
const opp = new Map(); for (const g of mine) { const o = opponentOf(g, team); opp.set(o, (opp.get(o) || 0) + 1); }
console.log("opponents:", [...opp].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([o, n]) => o + " " + n).join(", "));
const show = (title, rows, n = 5) => console.log(title + ": " + rows.slice(0, n).map((r) => r.champion + " " + r.k + "/" + r.n + " [" + r.grade + "]").join(", "));
show("bans", championRates(games, team, "ban"));
show("bans 2026", championRates(games, team, "ban", { since: "2026-01-01" }));
show("first picks", championRates(games, team, "firstPick"));
const sh = fearlessShift(games, team, { limit: 5 });
for (let gameNumber = 1; gameNumber <= 5; gameNumber++) {
  const game = sh["game" + gameNumber];
  console.log("Game " + gameNumber + ": " + game.games + " games");
  show("G" + gameNumber + " picks", game.picks);
  show("G" + gameNumber + " bans", game.bans);
}
show("G2+ picks", sh.later.picks); // retain the aggregate for existing report readers
const dp = draftPosition(games, team, { since: "2026-01-01" });
console.log("2026 drafts first: overall " + describe(dp.overall) + " | on blue " + describe(dp.blue) + " | on red " + describe(dp.red));
for (const p of playerPools(games, team, { since: "2026-01-01" }).filter((p) => p.games >= 8)) show("pool " + p.name + " (" + p.role + ", " + p.games + "g)", p.champions, 4);
// Opponents banning against this team
const vs = new Map();
for (const g of mine) { const o = opponentOf(g, team); const side = g.blue.team === o ? "blue" : "red"; for (const a of g.actions) if (a.side === side && a.type === "ban") vs.set(a.champion, (vs.get(a.champion) || 0) + 1); }
console.log("banned AGAINST " + team + ": " + [...vs].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, n]) => c + " " + n + "/" + mine.length).join(", "));
