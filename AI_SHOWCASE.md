# AI-Powered Workflow Story (draft)

Status: a draft that gets updated as the build goes on. It describes only what was actually used.

## Tools actually used so far
- **Grok Bot (AI assistant)** wrote most of the code under Cliff Tomkulak's direction:
  - the rules engine, statistics, UI, GRID pipeline and tests
  - reading the official rules and the data documentation
  - checking the draft rules against LoL Esports announcements
- **JetBrains tools:** *not used yet.* The plan is JetBrains Air / Junie (with the hackathon's free AI Ultimate code) and a JetBrains IDE for inspections and review. This section will list exactly what each tool did once it has been used.

## What AI made faster (so far)
- Turning the hackathon data docs into a working pipeline in one session. 1,697 games normalized in about 3 seconds.
- **Catching our own wrong assumptions with the data:**
  - The first draft engine assumed blue always picks first. The real 2026 data showed red drafting first in 240 games. That led to finding Riot's 2026 "First Selection" rule and rewriting the engine around first and second drafter.
  - Player order looked like role order, but Cloud9's own 2026 roster came out with the jungler labelled as bot. So we added role inference and a test for it.
- A headless-Chrome smoke test found a bug that silently stopped the whole app from running (a stray `<\/script>` from a raw-string template).
