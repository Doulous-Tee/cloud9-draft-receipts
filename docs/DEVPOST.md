# Draft Receipts: Scouting claims, checked against real games

Devpost draft for the Cloud9 × JetBrains "Sky's The Limit" Hackathon 2026, Category 2.

## Inspiration

Scouting reports are full of sentences like "they always ban Nocturne". A percentage alone doesn't say how much evidence is behind it, and under Fearless Draft samples get small fast. We wanted a tool that checks each claim against the official record.

## What it does

- **Scout** builds a prep plan against a chosen opponent: a ban plan ranked by the cautious estimate, our picks that opponents tend to ban, enemy players who rely on a small pool, the opponent's draft-order habits, and what they pick in Fearless Games 3–5.
- **Self-scout** shows our team the way opponents see us, including which champions they ban against us.
- **Claim checker** returns Supported, Contradicted, Not proven or No record for a claim, with every qualifying game listed. The result and the prep plan can be downloaded as a Markdown report.
- **Fearless draft room** simulates a Bo1, Bo3 or Bo5 with the pro draft order and series-wide champion lockouts, and tracks the opponent's ban targets and pool depletion.

Every rate shows k of n games, a 90% Wilson interval and a grade (Strong, Suggestive or Thin). Scout and Self-scout default to the current lineup.

From the official data, 2026: "Sentinels ban Nocturne in at least 50% of games" is Supported, 28/43. "Cloud9 takes first pick on red side" is Supported, 31/44, but on blue side it is Contradicted, 11/34. Red drafted first in 139/208 LCS games and 95/231 LEC games.

## How we built it

The app is plain JavaScript with no dependencies. A Python pipeline turns the GRID feeds into one local draft file, checks each draft and infers player roles, which GRID doesn't label. The licensed data stays local; the public demo uses only synthetic data.

The MVP, the GRID pipeline and the Self-scout tab were written by Grok Bot, an AI assistant run by Cliff. Eight Junie sessions in WebStorm 2026.3.1 then added the Markdown report, the synthetic-only Pages build, the current-roster default and game-by-game Fearless view, the prep plan, the visual redesign, a prep plan cleanup, a regression fix and the live Next up panel in the draft room. The Node test suite grew from 12 to 47 passing tests over those sessions (49 after two review fixes).

## Challenges

- **First Selection (2026).** The first draft engine assumed blue always picks first. The data showed red drafting first in many 2026 games, which led to the rule that side and first pick are chosen separately. The engine now models them separately.
- **Roles.** GRID doesn't label roles, so roles are inferred.
- **Rosters.** Player lists mixed former and current players. The current-roster default keeps only games with the team's latest lineup.
- **Data glitches.** Six games seemed to break the Fearless rule. All six list 6 players and the repeated entry is blank; they were already flagged and excluded.
- **A regression from an AI session.** A Junie cleanup left "Protect our picks" empty and gave the Fearless lines the wrong denominator, while all 40 tests still passed. Checking the real screen caught it; the next Junie session fixed it and added regression tests.

## Accomplishments

- Verdicts that separate "supported", "contradicted" and "not proven".
- A prep plan where every recommendation states its evidence, such as "They picked Ezreal in 9 of 45 games in this sample."
- Small samples are labelled "n too small".
- A public demo that can't leak the licensed data, with a test that checks it.

## What we learned

- Passing tests don't prove a change is correct: the session 6 regression passed 40 of 40.
- Scope matters. Cloud9 has 141 games in total and 32 with its current lineup, so every count needs its scope stated.
- Observed picks show what happened, not why. The tool doesn't claim intent or win rates.

## What's next

- Refresh the repository screenshots, which show the earlier UI.
- Record the demo video with real-data findings; the public demo is synthetic.
- Let the Claim checker choose between all games and the current lineup, so its counts line up with the Scout tab.
