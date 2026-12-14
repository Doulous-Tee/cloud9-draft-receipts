# Cloud9 × JetBrains "Sky's The Limit" 2026: build plan

Entrant: Cliff Tomkulak (individual, BC, Canada). Deadline **Jan 12, 2027, 11:00 AM PST**. Built with AI assistance, disclosed in the README.

## Category: 2 (LoL), Macro Scouting & Draft Management
- Prizes: Best $6,000 + GDC trip/ticket, JetBrains pack, GRID package. Runner-up $2,000. Also the $1,000 Best AI-Powered Workflow Story bonus (an \`AI_SHOWCASE.md\` in the repo counts).
- Why this one: a Fearless Draft rules engine and the statistics are pure logic. That means it can be tested, it can be shown working end to end in a 3-minute video, and it doesn't depend on map art (Cat 1 would need original minimaps and heavy telemetry inference). Cloud9's LoL head coach (Christian Rivera) is a judge, so a tool a coach would really use scores on Impact. Cat 3 games attract the most hobby entries, so its odds look worse.

## Concept: "Receipts: Fearless Draft Scout"
Scouting reports are full of claims like "they always first-pick X" or "their mid lives on Y". Most tools just print a percentage, and 4/5 looks the same as 40/50. Receipts **checks every tendency against the record before you draft around it**:
1. **Evidence-graded tendencies.** Every bans, picks or comfort-pool stat shows k/n, a 90% Wilson interval, when it was last seen, and a grade (Strong / Suggestive / Thin). This is the brief's "show the evidence behind tendencies", built into the tool.
2. **Claim checker.** A coach builds a claim (team + bans/picks/first-picks + champion + "at least X% of games", with optional side and game-number filters). The verdict is Supported / Not enough evidence / Contradicted, with the receipts listed (series, date, game, opponent).
3. **Fearless Draft Room.** A pro draft order simulator across a Bo3/Bo5 that locks every champion picked in earlier games for both teams. Beside it, a live **pool-depletion** panel shows what share of each opponent player's historical picks is already gone, and their best remaining comfort picks, each with evidence.
4. **Fearless shift view.** What an opponent picks in Game 1 compared with Game 2 and later (the brief's "how does their draft shift in Game 3/4/5").
5. **Ban targets.** Their most-played champions that are still available, ranked, with the evidence shown. The claims stay honest: no invented win-rate deltas.

## Stack
- Data: the official GRID starter repo (cloud9esports/stl-hackathon-2026-grid-starter), LoL feeds plus \`meta/\` CSVs. The licence covers **registered participants only**, and the data must never be committed or hosted. A Python 3 pipeline (stdlib + \`zstandard\`) normalizes the drafts into an ignored \`derived/\` folder on the user's machine.
- App: a static web app (vanilla ES modules, no build step) with all logic in \`web/core/*.js\`, tested with \`node --test\`. It loads \`derived/drafts.json\` when present and otherwise a committed **synthetic demo dataset** (fictional teams), which can be hosted on GitHub Pages for judges with no licence issue.
- JetBrains tools (required, and judged under "Technological Implementation"): run the free IntelliJ IDEA/PyCharm inspections and formatter headlessly on the box. Junie gets used once Cliff's free hackathon AI code arrives. Commit the \`.idea\`/\`.junie\` folders as evidence, and describe only what was really used.

## Demo video (<3 min, no copyrighted music or third-party marks beyond what's needed)
A screen recording with captions: problem (0:00–0:20) → the claim checker refuting a "they always ban X" myth (0:20–0:50) → evidence-graded tendencies for the opponent (0:50–1:20) → a Fearless Bo5 played to Game 4 with pool depletion and ban targets updating (1:20–2:20) → how it was built (JetBrains + AI) (2:20–2:50). Recording a browser on the box with ffmpeg + Xvfb, voice via text-to-speech or captions only.

## Only Cliff can do these
1. **Now (2 min):** create a free Devpost account and click "Join Hackathon" at cloud9.devpost.com. This makes him a licensed "Participant", which is needed before the GRID data can legally be used. It also triggers the free JetBrains codes (emailed within 5 business days).
2. **When the codes arrive (5 min):** redeem the All Products Pack and AI Ultimate codes on his JetBrains account, then approve one Junie sign-in link so the box can use Junie under his free licence.
3. **About Jan 8 (10 min):** create a public GitHub repo (or approve pushing to one), upload the YouTube demo video publicly, and review the entry.
4. **Before Jan 12, 11 AM PST (5 min):** press Submit on Devpost.
