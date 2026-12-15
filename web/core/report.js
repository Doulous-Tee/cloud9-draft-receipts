import { claimText } from "./claims.js";

const VERDICTS = {
  supported: "Supported",
  contradicted: "Contradicted",
  unproven: "Not proven",
  "no-record": "No record",
};

const GRADES = { strong: "Strong", suggestive: "Suggestive", thin: "Thin" };

function markdownText(value) {
  return String(value ?? "").replace(/[\r\n]+/g, " ").replace(/[\\`*_{}\[\]()#+.!|<>~]/g, "\\$&");
}

/** Format a claim check result as a standalone Markdown report. */
export function formatClaimReport(result) {
  const { claim, verdict, evidence: ev, receipts } = result;
  const label = VERDICTS[verdict] || "Unknown";
  const interval = Math.round(ev.low * 100) + "–" + Math.round(ev.high * 100) + "%";
  const intervalNote = ev.n === 0 ? " (no qualifying games; uninformative)" : "";
  const games = receipts.length
    ? receipts.map((r) => "| " + [r.date, r.tournament, "Game " + r.gameNumber, r.side, r.opponent, r.seriesId, r.hit ? "Hit" : "Miss"].map(markdownText).join(" | ") + " |").join("\n")
    : "No qualifying games.\n";

  return [
    "# Claim verdict report",
    "",
    "**Claim:** " + markdownText(claimText(claim)),
    "**Verdict:** " + label,
    "",
    "## Evidence",
    "",
    "- **Games:** " + ev.k + "/" + ev.n,
    "- **90% Wilson interval:** " + interval + intervalNote,
    "- **Evidence grade:** " + (GRADES[ev.grade] || "Unknown"),
    "",
    "## Proof games",
    "",
    ...(receipts.length ? [
      "| Date | Event | Game | Side | Opponent | Series | Result |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      games,
    ] : [games.trimEnd()]),
    "",
  ].join("\n");
}