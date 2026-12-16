# Draft Receipts: Scouting claims, checked against real games

Devpost draft for the Cloud9 × JetBrains "Sky's The Limit" Hackathon 2026, Category 2 (LoL draft scouting).

- **Demo video:** https://youtu.be/Vv1S8RcSC-E
- **Repository:** https://github.com/Doulous-Tee/cloud9-draft-receipts
- **Live demo (synthetic data):** https://doulous-tee.github.io/cloud9-draft-receipts/

## Inspiration

Scouting reports are full of sentences like "they always ban Nocturne". A percentage alone doesn't say how much evidence is behind it, and under Fearless Draft samples get small fast. We wanted a tool that checks each claim against the official record and shows the receipts.

## What it does

- **Scout** builds a prep plan against a chosen opponent: a ban plan ranked by the cautious estimate, our picks that opponents tend to ban, enemy players who rely on a small pool, the opponent's draft-order habits, and what they pick in Fearless Games 3–5.
- **Self-scout** shows our team the way opponents see us, including which champions they ban against us.
- **Claim checker** returns Supported, Contradicted, Not proven or No record for a claim, with every qualifying game listed. The result and the prep plan can be downloaded as a Markdown report.
- **Fearless draft room** simulates a Bo1, Bo3 or Bo5 with the pro draft order and series-wide champion lockouts, and tracks the opponent's ban targets and pool depletion. A live **Next up** panel updates after every ban, pick and undo. It shows whose turn it is, what the opponent did at the same point in past drafts, and our evidence-backed options, with banned, picked and Fearless-locked champions removed.

Every rate shows k of n games, a 90% Wilson interval and a grade (Strong, Suggestive or Thin). Scout and Self-scout default to the current lineup.

From the official data, 2026: "Sentinels ban Nocturne in at least 50% of games" is Supported, 28/43. "Cloud9 takes first pick on red side" is Supported, 31/44, but on blue side it is Contradicted, 11/34. Red drafted first in 139/208 LCS games and 95/231 LEC games.

The draft position matters for the live panel too. In its opening bans, Team Liquid Alienware banned Varus in 14 of 22 games when it drafted second, but 5 of 33 when it drafted first, so the Next up panel only counts games where the opponent held the same draft position.

## How we built it

The app is plain JavaScript with no dependencies. A Python pipeline turns the GRID feeds into one local draft file, checks each draft and infers player roles, which GRID doesn't label. The licensed data stays local; the public demo uses only synthetic data.

The MVP, the GRID pipeline and the Self-scout tab were written by Grok Bot, an AI assistant run by Cliff. Nine Junie sessions in WebStorm 2026.3.1 then built the rest:

1. the Markdown report export,
2. the synthetic-only GitHub Pages build,
3. the current-roster default and the game-by-game Fearless view,
4. the prep plan,
5. the first visual redesign and the draft board,
6. a prep plan cleanup (which introduced a regression),
7. the regression fix, with regression tests,
8. the live Next up panel in the draft room,
9. the receipt-paper and ink-stamp visual identity.

The Node test suite grew from 12 to 47 passing tests over the Junie sessions. It has 49 passing tests now, after review fixes; the separate Python pipeline tests add 4 more.

Between sessions we reviewed Junie's output against the real data, not only the tests. A session 8 review recounted the Next up counts for nine draft states on real data; every count matched, but it found that the counts mixed games where the opponent drafted first with games where it drafted second. We fixed that so the panel counts only games with the same draft position, and added a regression test. A later redeploy showed that the Pages build had not been updated to copy the new panel's file, so the public demo could not load; we added the file and a test that every import in the built site resolves. Session 9 restyled the app as receipt paper: a warm charcoal background, off-white paper cards with torn edges, ink-stamp verdicts in green, red, amber and grey, and an orange accent, replacing the earlier generic blue. A review of that session fixed low-contrast legend stamps, a leftover blue-grey side label and champion names cut short in the draft picker and board, and a later check found that the claim checker's explanation sentence ran off the card on narrower screens, which we fixed too.

The demo video was made with headless Chrome screenshots of the real-data app, an offline text-to-speech voice (Piper) and ffmpeg.

## Challenges we ran into

- **First Selection (2026).** The first draft engine assumed blue always picks first. The data showed red drafting first in many 2026 games, which led to the rule that side and first pick are chosen separately. The engine now models them separately.
- **Roles.** GRID doesn't label roles, so roles are inferred.
- **Rosters.** Player lists mixed former and current players. The current-roster default keeps only games with the team's latest lineup.
- **Data glitches.** Six games seemed to break the Fearless rule. All six list 6 players and the repeated entry is blank; they were already flagged and excluded.
- **A regression from an AI session.** A Junie cleanup left "Protect our picks" empty and gave the Fearless lines the wrong denominator, while all 40 tests still passed. Checking the real screen caught it; the next Junie session fixed it and added regression tests.
- **Like with like.** The first Next up panel mixed games from both draft positions, which can change a tendency a lot (Varus opening bans, 14/22 vs 5/33).

## Accomplishments that we're proud of

- Verdicts that separate "supported", "contradicted" and "not proven".
- A prep plan where every recommendation states its evidence, such as "They picked Ezreal in 9 of 45 games in this sample."
- A live Next up panel that compares like with like and never suggests an unavailable champion.
- Small samples are labelled "n too small" or "Thin".
- A public demo that can't leak the licensed data, with a test that checks it.
- A look that fits the idea: receipt paper and ink stamps instead of a generic dashboard.

## What we learned

- Passing tests don't prove a change is correct: the session 6 regression passed 40 of 40.
- Scope matters. Cloud9 has 141 games in total and 32 with its current lineup, and draft position changes tendencies, so every count needs its scope stated.
- Observed picks show what happened, not why. The tool doesn't claim intent or win rates.

## What's next

- Let the Claim checker choose between all games and the current lineup, so its counts line up with the Scout tab.
- Let the Next up panel break tendencies down by side as well as draft position, once the samples are large enough.
