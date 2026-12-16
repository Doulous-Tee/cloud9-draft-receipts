# AI-Powered Workflow Story

This file describes how Draft Receipts was built and which tools did what. Every statement below can be checked against the git history (`git log`), the commit diffs, the test suite (`npm test`) or the screenshots in `docs/junie/`.

## Who wrote what

- **Grok Bot, an AI assistant run by Cliff**, wrote the first three commits under Cliff's direction:
  - `b70971e` (Dec 14, 2026): the MVP, with the Fearless draft engine, evidence statistics, claim checker, web UI and synthetic demo data.
  - `45dd0e5` (Dec 14): the GRID data pipeline with checks and role inference, the 2026 First Selection draft model, `draftsFirst` claims, and the first drafts of `METHODOLOGY.md` and this file.
  - `92dc3b3` (Dec 15): the Self-scout tab (champions opponents ban against us) and the explanation of the Fearless repeat glitches.
- **Junie in WebStorm** built the nine feature commits after that (sessions 1–9, listed below). Grok Bot wrote the prompts for those sessions, reviewed the results, ran the tests and checked the screens on real data, and made the commits.

## JetBrains tools used

- **WebStorm 2026.3.1** (build 263.8311.213). The WebStorm project files are committed in `.idea/` (`.idea/workspace.xml` and `.idea/shelf/` are git-ignored).
- **Junie**, JetBrains' AI coding agent, run from the Agent Sessions panel in WebStorm. The bundled **Air** plugin (`com.intellij.air`) is installed with this WebStorm build.
- The screenshots show Junie's Agent Sessions panel. The small terminal window in `junie-tests.png` shows `npm test` output.

## Session by session

Test counts are for `npm test` (Node's built-in test runner). I re-ran the suite at every commit to get them. The separate Python pipeline tests (`python3 -m unittest tests/test_pipeline.py`, 4 tests) were not changed by any Junie session.

| Session | Commit | What Junie built | `npm test` after |
|---|---|---|---|
| Before Junie | `92dc3b3` | (Grok Bot) | 12 passed |
| 1 | `038f181` | Claim checker Markdown report export | 17 passed |
| 2 | `fcfb2e2` | Static GitHub Pages demo build on synthetic data only | 19 passed |
| 3 | `09f66ab` | Current-roster default, patch filter, past-players toggle, Fearless split by Game 1–5 | 25 passed |
| 4 | `8dd62f3` | Evidence-based prep plan | 33 passed |
| 5 | `6beb94e` | Visual polish and Draft Receipts branding | 37 passed |
| 6 | `3b530eb` | Prep plan cleanup (introduced a regression) | 40 passed |
| 7 | `f985c20` | Regression fix with regression tests | 43 passed |
| 8 | `f55f93c` | Live draft help: Next up panel in the Fearless draft room | 47 passed |
| Review fix (Grok Bot) | `04baad9` | Session 8 counts limited to the same draft position; deny-pick labels | 48 passed |
| Review fix (Grok Bot) | `e33d545` | Pages build was missing `core/live.js`; import-resolution test | 49 passed |
| 9 | `beecaaf` | Visual identity: receipt paper and ink-stamp verdicts, no generic blue | 49 passed |
| Review fix (Grok Bot) | `97fb636` | Session 9 contrast, side label and truncated champion names | 49 passed |

### Session 1: claim checker Markdown report (`038f181`, Dec 15, 2026)

- **Asked:** a Markdown export of the claim check currently on screen, including the verdict, sample count, 90% Wilson interval, evidence grade and the qualifying games.
- **Built:** `web/core/report.js` (`formatClaimReport`), which escapes Markdown in the report text and writes "No qualifying games." when there is no record. It also added a **Download Markdown report** button (`#c-download`) to the Claim checker tab, `tests/report.test.js`, and changed the `npm test` script so it also runs `tests/*.test.js`.
- **Screenshots:**
  - ![Junie session 1: Markdown report](junie/junie-session.png)
  - ![Junie session 1: npm test, 17 passed](junie/junie-tests.png)

### Session 2: synthetic-only GitHub Pages build (`fcfb2e2`, Dec 16, 2026)

- **Asked:** make the app deployable as a static GitHub Pages demo that uses only the synthetic demo data, because the licensed GRID data must not be hosted.
- **Built:** `scripts/build-pages.mjs` (the `npm run build:pages` script), which copies the web app and `web/demo/drafts.json` into `site/`, labels the page "SYNTHETIC demo data" and refuses to overwrite an output folder it didn't create. The list of data files the app tries to load moved into `web/data-sources.js` (local: real data first, then demo) and `web/demo/data-sources.js` (Pages build: demo only). `tests/pages.test.js` builds the site in a temporary folder that contains a fake `derived/drafts.json` marker and checks that neither the marker nor any `derived` path ends up in the output. The README gained a section on deploying the demo.
- **Screenshot:** ![Junie session 2: Pages build](junie/junie-session-2.png)

### Session 3: current roster, patch filter, Fearless by game number (`09f66ab`)

- **Asked:** fix roster filtering and show the Fearless scout game by game.
- **Built:** `currentRoster()` in `web/core/tendencies.js`, which picks, for each role, the player who most recently played it for the team. Scout and Self-scout now default to games with that current lineup, and an **Include past players** checkbox brings back the full history. A **Patch** filter was added to both tabs. The Fearless shift now shows Games 1–5 separately, with picks and bans, and shows "n too small" instead of a percentage when there are fewer than five observations. `scripts/findings.mjs` was updated to print each game number.
- **Screenshot:** ![Junie session 3: roster and Fearless split](junie/junie-session-3.png)

  (`docs/junie/junie-tests-3.png` is byte-for-byte the same file as `junie-session-3.png`, so it is not separate evidence.)

### Session 4: evidence-based prep plan (`8dd62f3`)

- **Asked:** add evidence-backed draft recommendations.
- **Built:** `web/core/recommend.js`, which produces a **Prep plan** on the Scout tab with: a ban plan (the opponent's most-picked champions, ranked by the 90% Wilson lower bound, only when the sample has at least 5 games), a protect plan (our picks that opponents ban against us), opponent pool pressure, a draft-position note and Fearless notes. It added an **Our team** selector that defaults to Cloud9, and put the plan into the Markdown report under "Draft recommendations". New tests went into `tests/recommend.test.mjs`.
- **Screenshot:** ![Junie session 4: prep plan](junie/junie-session-4.png)

### Session 5: visual polish (`6beb94e`)

- **Asked:** polish the Draft Receipts UI and add draft board tests.
- **Built:** the Draft Receipts name and tagline ("Scouting claims, checked against real games"), headline insight tiles on Scout, a blue/red draft board with a searchable champion picker in the Fearless draft room, and claim receipts that start collapsed. It added `web/ui.js` for these pieces, rewrote much of `web/style.css`, added UI tests, and added `ui.js` and `recommend.js` to the Pages build file list.
- **Screenshot:** ![Junie session 5: visual polish](junie/junie-session-5.png)

### Session 6: prep plan cleanup, and the regression it introduced (`3b530eb`)

- **Asked:** make the prep plan clearer, with one shared sample and plainer wording.
- **Built:** the plan header states one opponent sample (for example "45 games with FlyQuest's current lineup"), the pool and Fearless lines were rewritten in plain language, doubled list bullets were removed, and the insight tiles moved above the plan.
- **The regression:** the session 6 change also tied the **Protect our picks** section to the opponent's sample. Re-running the committed session 6 code (`3b530eb`) for Cloud9 Kia against FlyQuest on the real data gives an **empty** protect plan. The current code, and the code before session 6, lists Cassiopeia banned against Cloud9 Kia in 14 of 32 draft-record games. The Fearless Games 3–5 evidence also used the opponent's whole sample as the denominator: the Game 3 line read "3/45", although FlyQuest had 11 Game 3 games in that sample. All 40 tests still passed, so the tests did not catch either problem. They were found by checking the real Scout screen.
- **Screenshot:** ![Junie session 6: prep plan cleanup](junie/junie-session-6.png)

### Session 7: regression fix with regression tests (`f985c20`)

- **Asked:** (1) compute the protect plan on our own team's sample, with a label such as "Protect our picks (based on 32 Cloud9 Kia games)", keeping the shared opponent sample only for the opponent-derived sections; (2) fix the Fearless Games 3–5 denominator.
- **Built:** the protect plan now uses our team's filtered games with draft records and shows that count in its heading. The Fearless lines use each game number's own count. Regression tests were added in `tests/recommend.test.mjs`, including "protection uses our filtered roster and draft records even without head-to-head games" and "Fearless chips and exported evidence use each game-number sample". After the fix, Cloud9 Kia vs FlyQuest shows Cassiopeia 14/32 in Protect our picks, and the Game 3 line reads 3/11.
- **Screenshot:** ![Junie session 7: regression fix](junie/junie-session-7.png)

### Session 8: live draft help (`f55f93c`), and a review fix (`04baad9`)

- **Built by Junie:** `web/core/live.js` with `liveSuggestions()`, and a **Next up** panel in the Fearless draft room. After every ban, pick or undo it shows whose turn is next, what the opponent did in the same draft phase in past games (k/n, grade, receipts), and our options from the prep plan, leaving out champions that are banned, picked or Fearless-locked. Junie also changed `tests/recommend.test.mjs` to find the `esc` and `GRADE` lines by name instead of by line number (the same two lines; no assertion changed). 47 tests passed.
- **Review:** a separate script recounted the opponent's k/n for nine draft states on the real data (Cloud9 Kia vs Team Liquid Alienware and vs FlyQuest, Game 1 opening bans, mid-draft picks, closing bans, Game 3 of a Fearless series, and a single-patch filter). Every count matched, no unavailable champion appeared, and the "Too few games" flag appeared exactly when n < 5. The review also found that the counts mixed games where the opponent drafted first with games where it drafted second. That matters: Team Liquid Alienware banned Varus in its opening bans in 14 of 22 games as the second drafter but 5 of 33 as the first drafter.
- **Fixed by Grok Bot (`04baad9`):** the panel now counts only games where the opponent held the same draft position as in the current draft, and says so in its heading. Our pick options that come from the opponent's champion pools are labelled "Deny pick vs (player)". A regression test was added (48 tests).
- **Fixed by Grok Bot (`e33d545`):** after redeploying, the public demo returned 404 for `core/live.js`, because the Pages build copies a fixed file list that session 8 did not update, so the demo page could not load. The file was added to the build, and a new test checks that every import in the built site points at a built file (49 tests).
- **Screenshot:** ![Junie session 8: live draft help](junie/junie-session-8.png)

### Session 9: receipt-paper visual identity (`beecaaf`), and review fixes (`97fb636`)

- **Why:** Cliff said the earlier design used too many generic shades of blue and asked for something that stands out and fits the product. Draft Receipts is about receipts, so Junie restyled the app as receipt paper: a warm charcoal background, off-white paper cards with torn top and bottom edges, a monospace face for numbers, ink-stamp verdicts and grades in green, red, amber and grey, and an orange accent for the active tab and focus outline.
- **Built by Junie:** changes to `web/style.css` and one line of `web/ui.js` (the draft board side headings). 49 tests passed.
- **Review:** screenshots of all four tabs on the real data at 1920x1080, plus a computed-style check for blue colours and for text contrast. The stamps on paper are readable (5:1 or better), and the torn edges render as an even zigzag.
- **Fixed by Grok Bot (`97fb636`):** the legend stamps on the dark Scout toolbar had 2.5–2.8:1 contrast and now sit on paper; the BLUE side label was blue-grey and is now ink with a dashed underline; unavailable champions in the picker and names in the draft board slots were cut short ("Caitl...", "Cassi...") and now show in full. `.gitignore` now excludes `pages-session9-*/` folders; none was found on the box.
- **Screenshot:** ![Junie session 9: visual identity](junie/junie-session-9.png)

## What this shows, and what it doesn't

- Junie sessions added features and tests, and the suite grew from 12 to 47 passing tests (49 after the session 8 review fixes, and still 49 after session 9 and its review fixes).
- Junie output was not accepted on test results alone. Session 6 shows why: its tests passed while the screen showed a wrong, empty section. Checking the real screen, then asking for a fix with regression tests, is what caught and closed it.
- The screenshots show each session's summary and changed-file list. They don't show the full prompts or every edit, so the per-session descriptions above are based on the commit diffs.
