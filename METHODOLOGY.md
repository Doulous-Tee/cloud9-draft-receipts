# Methodology (draft)

## Problem
Pro LoL coaching staff prep drafts from scouting claims ("they always ban X", "their mid lives on Y", "they take first pick on red"). Under Fearless Draft, champion pools shrink across a series and teams show fewer repeated patterns, so small samples are everywhere, and a bare percentage hides how little evidence is behind it. Receipts tests each claim against the official record and shows the evidence.

## Data
- Source: the official GRID LoL feeds from the hackathon starter repo (LCK, LEC, LCS, LTA North/South, 2025 to Oct 2026), read from a local clone. It is never committed or hosted.
- `pipeline/build_drafts.py` keeps the last full series state from each feed session (it holds every game's teams, players, champions and `draftActions`). It joins that with `meta/games.csv` (validity, game number, patch, date) and `meta/teams.csv` (canonical team names, so sponsor renames don't split a team's history).
- Result: **1,697 valid games** across 745 series. **28** are flagged and left out of the app's stats: incomplete drafts (18 or 19 actions instead of 20), or 6 players listed after a substitution. Series GRID marked invalid are dropped.
- **Checks:**
  - every complete draft has 20 actions
  - the drafted picks must equal the champions the players actually played (all 1,669 unflagged games pass)
  - the draft order must match the documented pro order: 1,682 of the 1,683 complete (20-action) drafts follow the 6-ban, 6-pick, 4-ban, 4-pick order
- **Roles:** GRID doesn't label LoL roles, and its player order isn't always top/jungle/mid/bot/support. We learn champion-to-role frequencies from the player order (correct in most games), assign each team's 5 roles by the most likely permutation, then apply each player's majority role. Spot check: Cloud9 Kia 2026 comes out as Thanatos top, Blaber jungle, APA mid, Zven bot, Vulcan support.

## Rules modelled (sources)
- **Fearless Draft:** "champions picked in previous games of a best-of-series become unavailable for both teams in subsequent games" (LoL Esports, *Fearless Draft Takes Over 2025*). Bans don't lock. There's no official deciding-game reset, so that switch is off by default.
  - In the data, 6 games later in a series appear to repeat a champion from an earlier game. All 6 are the same data glitch: the game lists 6 players, and the extra player has a blank champion. The blank matches the other blank in the same series, so it looks like a repeat. All 6 games were already flagged for listing 6 players and are left out of the stats. In the 1,669 unflagged games, no champion is picked twice in a Fearless series, and no game has the same champion twice.
- **First Selection (2026):** the team that earns selection picks either side or draft order, and the opponent gets the other choice (LoL Esports, *Season Start 2026*). So the engine models side and first pick separately. The data confirms it: 2025 has 1,253 of 1,253 games with blue drafting first, while in 2026 red drafts first in 240 of 444 games.

## Statistics
- Every rate is k/n games, shown with a **90% Wilson score interval**.
- **Grades:** Strong = n ≥ 8 and lower bound ≥ 40%. Suggestive = n ≥ 4 and lower bound ≥ 15%. Thin = anything else.
- **Claim verdicts:**
  - Supported: the lower bound is at or above the claimed rate.
  - Contradicted: the upper bound is below it.
  - Not proven: anything in between.
  - The full receipts table lists every qualifying game.
- "First-picks X" only counts games where the team actually drafted first.
- Ban targets rank by the lower bound, so thin samples can't outrank real habits.
- Pool depletion = the share of a player's recorded games on champions now locked or used.
- **Self-scout / banned against us:** for each champion, k = games where the *opponent* banned it, n = our games with a draft record. Each row also shows how often we picked and banned that champion ourselves, so "they take away our pick" can be told apart from "they ban a champion we rarely play". Example (Cloud9 Kia, 141 unflagged games, 2025 to Oct 2026): opponents banned Ziggs against Cloud9 in **40/141** games (28%, 90% CI 23-35%, Suggestive). In 2026 alone it is 34/78 (44%). Across those 141 games Cloud9 picked Ziggs 12 times and banned it 7 times.
- The tool doesn't predict win rates. It reports what the record shows and how sure we can be.

## Example findings (official data, 2026 unless noted)
- "Sentinels ban Nocturne in at least half their games": **Supported**, 28/43 (65%, CI 53–76%).
- "Cloud9 Kia take first pick when on red side": **Supported**, 31/44 (70%). On blue they draft first in only 11/34 (32%, **Contradicted** at 50%).
- "Cloud9 Kia first-pick Ezreal": **Contradicted** at 30%, 5/42 (12%). Their opening pick is spread thin.
- League-wide, red takes first pick in 139/208 LCS games (67%) but only 95/231 LEC games (41%). Regions are answering First Selection differently.
