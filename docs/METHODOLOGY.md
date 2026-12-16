# Methodology

Draft Receipts ("Scouting claims, checked against real games") checks scouting claims about pro League of Legends drafts against the official record and shows the evidence behind every number.

The data counts in this file were computed on Dec 16, 2026 from the local `derived/drafts.json` with a short Python script, and the thresholds were taken from the code (`web/core/evidence.js`, `web/core/claims.js`, `web/core/recommend.js`, `web/app.js`).

## Data scope

- **Source:** the official GRID League of Legends feeds from the hackathon starter repository (`cloud9esports/stl-hackathon-2026-grid-starter`), read from a local clone. The data is licensed to registered participants only. It is never committed (the `derived/` folder is git-ignored) and never hosted.
- **Pipeline:** `pipeline/build_drafts.py` keeps the last full series state of each feed session, which holds every game's teams, players, champions and draft actions. It joins that with `meta/games.csv` (finished and valid sessions, game number, patch, start date) and uses `meta/teams.csv` for team names, so sponsor renames don't split a team's history. Games that appear in two sessions are de-duplicated.
- **Size:** 1,697 games from 728 series, dated 2025-01-15 to 2026-10-13. By year: 1,253 games in 2025 and 444 in 2026. By league: LCK 535, LEC 528, LCS 212, LTA South 193, LTA North 189, LTA Cross-Conference 40.
- **Flagged games:** the pipeline marks 28 games with quality flags: 15 list 6 players on one side (10 blue, 5 red), 8 have 19 draft actions and 5 have 18 draft actions. The app drops flagged games when it loads the data (`web/app.js`), which leaves **1,669 games** from 726 series across 44 teams (2025: 1,230; 2026: 439).
- **Checks:**
  - In all 1,669 unflagged games, the champions drafted as picks are exactly the champions the players played.
  - 1,684 games have a complete 20-action draft. 1,683 of them follow the standard order of 6 bans, 6 picks, 4 bans, 4 picks. One does not.

## Role inference

GRID doesn't label League of Legends roles, and the order it lists players in isn't always top, jungle, mid, bot, support. `infer_roles()` in the pipeline:

1. learns how often each champion appears in each position of the player list;
2. for each team in each game, assigns the five roles using the ordering of the five players that is most likely given their champions;
3. gives each player their majority role across all their games when that role covers at least 60% of those games, as long as the team still ends up with five different roles.

Every player in the unflagged games is marked `roleSource: "inferred"`. Spot check: Cloud9 Kia's last game in the data (2026-10-03) comes out as Thanatos top, Blaber jungle, Loki mid, Tactical bot and Vulcan support.

## Current-roster rule

By default, Scout and Self-scout describe a team's **current lineup**:

- `currentRoster()` (`web/core/tendencies.js`) finds, for each role, the player who most recently played that role for the team. If two players share the latest date, the alphabetically first name is used.
- `scoutingGamesOf()` then keeps only the team's games in which all five of those players started in their roles. If a current player can't be found for every role, no games are kept.
- The **Include past players** checkbox turns this filter off and uses all of the team's games.

Example: Cloud9 Kia has 141 unflagged games in total, and 32 with its current lineup (Thanatos, Blaber, Loki, Tactical, Vulcan). FlyQuest has 107 in total and 45 with its current lineup.

The **Claim checker does not apply this rule.** It uses every unflagged game of the team that matches the claim's filters (`gamesOf()` in `web/core/claims.js`). So a claim about Cloud9 Kia can be counted over 78 games in 2026, while the Scout tab shows Cloud9 Kia's current lineup over 32 games.

Side, date (`since`), patch and game-number filters can be combined with either scope.

## Evidence grading

Every rate is shown as k of n games with a **90% Wilson score interval** (`wilson()` in `web/core/evidence.js`, z = 1.6448536269514722). With no games, the interval is [0, 1].

Grades (`grade()`):

| Grade | Rule |
|---|---|
| Strong | n ≥ 8 and the 90% lower bound ≥ 40% |
| Suggestive | n ≥ 4 and the 90% lower bound ≥ 15% |
| Thin | everything else |

On the Fearless shift cards, a rate shows "n too small" instead of a percentage when its n is below 5 (`fearlessRows()` in `web/app.js`).

## How claims are verdicted

A claim has the form: team, verb (bans / picks / first-picks when drafting first / takes first pick), champion, "in at least X% of games", with optional side, game-number and date filters. X defaults to 50%.

- **Supported:** the 90% lower bound is at or above X.
- **Contradicted:** the 90% upper bound is below X.
- **Not proven:** neither of the above.
- **No record:** no qualifying games.

"First-picks X" counts only games in which the team made the opening pick. "Bans" and "takes first pick" count only games with a draft record. The receipts table lists every qualifying game with its date, event, game number, side, opponent and whether the claim held.

## Prep plan rules

The Scout tab's prep plan (`web/core/recommend.js`) uses these thresholds:

- **Ban plan:** the opponent's most-picked champions, ranked by the 90% lower bound, only when the sample has at least 5 games (`MIN_EVIDENCE_GAMES = 5`). Up to 5 champions.
- **Protect our picks:** up to 3 champions that opponents banned against our team and that our team picked, counted over our team's filtered games with draft records.
- **Pool pressure:** a player's pool "looks thin" when the player has at least 5 appearances and their two most-played champions account for at least 70% of them (`THIN_POOL_SHARE = 0.7`).
- **Fearless Games 3–5:** each line uses that game number's own count and says "n too small" below 5 games.

The opponent-derived sections use the opponent's sample (current lineup unless past players are included). The protect section uses our team's sample, and its heading shows that count.

## First Selection rule (2026)

From 2026, the team that earns selection picks either its side or the draft order, and the other team gets the remaining choice (LoL Esports, *Season Start 2026*). So side and first pick are separate, and the draft engine writes the 20-step order in terms of the first and second drafter rather than blue and red.

The data matches this change. In 2025, blue drafted first in 1,253 of 1,253 games (1,230 of 1,230 unflagged). In 2026, red drafted first in 239 of 444 games (234 of 439 unflagged).

## Fearless handling

Under Fearless Draft, "champions picked in previous games of a best-of-series become unavailable for both teams in subsequent games" (LoL Esports, *Fearless Draft Takes Over 2025*). Bans don't lock champions. The draft room locks earlier picks for both teams. An optional switch re-opens all champions in the deciding game. That switch is off by default because no official deciding-game reset was found.

The Fearless shift shows picks and bans for each of Games 1 to 5 separately.

**Known data glitches excluded:** 6 games later in a series appear to repeat a champion picked earlier in the same series. All 6 are flagged as listing 6 players on one side, and in all 6 the repeated "champion" is a blank entry. Because flagged games are dropped, none of these are in the stats. In the 1,669 unflagged games, no champion is repeated from an earlier game of a series, and no game has the same champion twice.

## Limitations

- **Observed picks are not intent.** A champion being picked or banned often shows what happened, not why. The draft-position note says this in the app: "side/order are observed, not intent".
- **Small samples.** Fearless splits and current-lineup filters leave few games, especially in Games 4 and 5. The intervals and grades show this, but they can't add evidence that isn't there.
- **No win-rate claims.** The tool doesn't estimate win rates or win-rate changes. It reports what the draft record shows and how sure that record lets us be.
- **Inferred roles.** Roles are inferred, not given by GRID, so a role label can be wrong for an unusual game.
- **Scope differences.** The Claim checker counts all of a team's games, while Scout and Self-scout default to the current lineup, so the same team can show different denominators in different tabs.
