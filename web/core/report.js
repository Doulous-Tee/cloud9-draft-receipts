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

function evidenceLines(ev, label = "Evidence") {
  if (!ev) return [];
  return [
    `  - **${markdownText(label)} games:** ${ev.k}/${ev.n}`,
    `  - **90% Wilson interval:** ${Math.round(ev.low * 100)}–${Math.round(ev.high * 100)}%`,
    `  - **Evidence grade:** ${GRADES[ev.grade] || "Unknown"}`,
  ];
}

function planItem(item, label = "Evidence") {
  return [
    `- ${markdownText(item.reason)}`,
    ...evidenceLines(item, label),
  ];
}

function formatRecommendationPlan(plan) {
  if (!plan) return [];
  const lines = [
    "## Draft recommendations",
    "",
    `**Our team:** ${markdownText(plan.ourTeam)}  `,
    `**Opponent:** ${markdownText(plan.opponent)}`,
    ...(plan.sample ? [`**Shared sample:** ${plan.sample.n} games ${markdownText(plan.sample.scope)}`] : []),
    "",
    "### Ban plan",
    "",
  ];
  if (plan.banPlan.length) {
    for (const row of plan.banPlan) lines.push(...planItem(row), "");
  } else lines.push("No qualifying ban recommendations (at least five games required).", "");

  lines.push("### Protect plan", "");
  if (plan.protectPlan.length) {
    for (const row of plan.protectPlan) {
      lines.push(...planItem(row, "Ban evidence"));
      lines.push(...evidenceLines(row.banEvidence, row.scope === "head-to-head" ? "Head-to-head ban evidence" : "Historical opponent-ban evidence"));
      lines.push(...evidenceLines(row.sampleBanEvidence, "Bans in selected opponent sample"));
      lines.push(...evidenceLines(row.picked, "Our pick evidence"), "");
    }
  } else lines.push("No recorded opponent bans against our picked champions.", "");

  lines.push("### Opponent pool pressure", "");
  if (plan.poolPressure.length) {
    lines.push("Pool caveat: observed picks, not proof he can't play others.", "");
    for (const row of plan.poolPressure) {
      lines.push(`- **${markdownText(row.role || "Unknown role")} · ${markdownText(row.player)}:** ${markdownText(row.reason)}`);
      lines.push(...evidenceLines(row), "");
      lines.push(...evidenceLines(row.appearanceEvidence, "Player appearances"));
      for (const candidate of row.candidates) {
        lines.push(`  - ${markdownText(candidate.reason)}`);
        lines.push(...evidenceLines(candidate, "Shared-sample pick evidence"));
        lines.push(...evidenceLines(candidate.appearanceEvidence, "Player pick evidence"));
      }
      lines.push("");
    }
  } else lines.push("No player-pool records.", "");

  lines.push("### Draft position", "", ...planItem(plan.firstPickNote), "");
  lines.push(...evidenceLines(plan.firstPickNote.knownOrderEvidence, "Known-order games in shared sample"));
  lines.push(...evidenceLines(plan.firstPickNote.orderSubsetEvidence, "First-pick rate among known-order games"));
  if (plan.firstPickNote.sideBreakdown) {
    lines.push("- Side first-pick evidence:");
    lines.push(...evidenceLines(plan.firstPickNote.sideBreakdown.overallFirstPick, "Overall first pick"));
    lines.push(...evidenceLines(plan.firstPickNote.sideBreakdown.blue, "Blue-side first pick"));
    lines.push(...evidenceLines(plan.firstPickNote.sideBreakdown.red, "Red-side first pick"));
    lines.push(...evidenceLines(plan.firstPickNote.sideBreakdown.blueGames, "Blue-side games"));
    lines.push(...evidenceLines(plan.firstPickNote.sideBreakdown.redGames, "Red-side games"), "");
  }

  lines.push("### Fearless: Games 3–5", "");
  if (plan.fearlessNote.length) {
    for (const row of plan.fearlessNote) {
      lines.push(`- **Game ${row.gameNumber}:** ${markdownText(row.reason)}`);
      lines.push(...evidenceLines(row));
      lines.push(...evidenceLines(row.gameEvidence, "Game-number pick evidence"));
      for (const pick of row.picks) {
        lines.push(`  - ${markdownText(pick.reason)}`);
        lines.push(...evidenceLines(pick, "Shared-sample pick evidence"));
        lines.push(...evidenceLines(pick.gameEvidence, "Game-number pick evidence"));
      }
      lines.push("");
    }
  } else lines.push("No recorded Game 3–5 picks.", "");
  lines.push("Recommendations describe observed draft tendencies, not win rates or guaranteed availability.", "");
  return lines;
}

/** Format a claim check result as a standalone Markdown report. */
export function formatClaimReport(result, recommendationPlan = null) {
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
    ...formatRecommendationPlan(recommendationPlan),
  ].join("\n");
}