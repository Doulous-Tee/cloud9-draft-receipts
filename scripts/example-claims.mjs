import { readFileSync } from "node:fs";
import { checkClaim } from "../web/core/claims.js";
const games = JSON.parse(readFileSync(new URL("../derived/drafts.json", import.meta.url))).games.filter((g) => !g.quality);
const since = "2026-01-01";
const claims = [
  { team: "Sentinels", verb: "bans", champion: "Nocturne", threshold: 0.5, since },
  { team: "Cloud9 Kia", verb: "draftsFirst", threshold: 0.5, side: "red", since },
  { team: "Cloud9 Kia", verb: "draftsFirst", threshold: 0.5, side: "blue", since },
  { team: "Team Liquid Alienware", verb: "draftsFirst", threshold: 0.6, side: "red", since },
  { team: "Cloud9 Kia", verb: "firstPicks", champion: "Ezreal", threshold: 0.3, since },
  { team: "Cloud9 Kia", verb: "bans", champion: "Orianna", threshold: 0.5, since },
  { team: "FlyQuest", verb: "bans", champion: "Varus", threshold: 0.5, since },
  { team: "Cloud9 Kia", verb: "picks", champion: "Corki", threshold: 0.2, maxGame: 1 },
];
for (const c of claims) console.log("- " + checkClaim(games, c).summary);
