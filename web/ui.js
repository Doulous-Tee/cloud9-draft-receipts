import { DRAFT_ORDER } from "./core/draft.js";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

export function championInitials(name) {
  const words = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "??";
  const letters = words.length > 1
    ? words.slice(0, 2).map((word) => Array.from(word)[0])
    : Array.from(words[0]).slice(0, 2);
  return letters.join("").toLocaleUpperCase().slice(0, 2).padEnd(2, "?");
}

export function championHue(name) {
  let hash = 2166136261;
  for (const character of String(name ?? "")) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 360;
}

export function championChip(name, className = "") {
  const champion = String(name ?? "");
  return '<span class="champion-chip ' + esc(className) + '" style="--champion-hue:' + championHue(champion) + '" title="' + esc(champion) + '">' +
    '<span class="champion-initials" aria-hidden="true">' + esc(championInitials(champion)) + "</span><span>" + esc(champion) + "</span></span>";
}

function sideNameFor(drafter, firstTeam, blueTeam) {
  return drafter === "first" ? (firstTeam === blueTeam ? "blue" : "red") : (firstTeam === blueTeam ? "red" : "blue");
}

function slotMarkup(side, type, action, isNext, index) {
  const typeLabel = type === "ban" ? "Ban" : "Pick";
  const number = index + 1;
  const skipped = action && action.champion == null;
  const contents = action
    ? (skipped ? '<span class="slot-skipped">Skipped</span>' : championChip(action.champion))
    : '<span class="slot-placeholder">' + typeLabel + " " + number + "</span>";
  return '<div class="slot ' + type + (action ? " filled" : "") + (skipped ? " skipped" : "") + (isNext ? " next" : "") + '" aria-label="' +
    side + " side " + typeLabel.toLowerCase() + " slot " + number + (action ? skipped ? ", skipped" : ", " + esc(action.champion) : ", empty") + '">' +
    '<span class="slot-number">' + typeLabel + " " + number + "</span>" + contents + "</div>";
}

export function renderDraftBoard({ blueTeam, redTeam, firstTeam, actions = [], nextAction = null }) {
  return ["blue", "red"].map((side) => {
    const team = side === "blue" ? blueTeam : redTeam;
    const slots = (type) => {
      const steps = DRAFT_ORDER.filter((step) => step.type === type && sideNameFor(step.drafter, firstTeam, blueTeam) === side);
      return '<div class="draft-phase"><h5>' + (type === "ban" ? "Bans" : "Picks") + '</h5><div class="slots">' +
        steps.map((step, index) => {
          const action = actions[step.index];
          return slotMarkup(side, type, action, nextAction?.index === step.index, index);
        }).join("") + "</div></div>";
    };
    const firstTag = team && firstTeam === team ? ' <small class="fp">FIRST PICK</small>' : "";
    return '<section class="side ' + side + '" aria-label="' + side + ' side draft board"><h4>' + side.toUpperCase() + " · " + esc(team || "Awaiting teams") + firstTag +
      "</h4>" + slots("ban") + slots("pick") + "</section>";
  }).join("");
}

export function filterChampions(champions, query = "") {
  const term = String(query).trim().toLocaleLowerCase();
  return champions.filter((champion) => champion.toLocaleLowerCase().includes(term));
}

export function renderChampionPicker(champions, query = "", unavailable = new Map()) {
  const matches = filterChampions(champions, query);
  if (!matches.length) return '<div class="empty">No champions match this search.</div>';
  return matches.map((champion) => {
    const reason = unavailable instanceof Map ? unavailable.get(champion) : unavailable[champion];
    const disabled = Boolean(reason);
    return '<button type="button" class="champ' + (disabled ? " unavailable" : "") + '" data-c="' + esc(champion) + '"' +
      (disabled ? " disabled" : "") + ' title="' + esc(reason || "Available") + '" aria-label="' + esc("Choose " + champion + (reason ? ", unavailable: " + reason : "")) + '">' +
      championChip(champion) + (disabled ? '<span class="champ-status">' + esc(reason) + "</span>" : "") + "</button>";
  }).join("");
}

function insightTile(title, value, count, champion = null) {
  return '<article class="card insight-tile"><h3>' + esc(title) + '</h3><div class="insight-value">' +
    (champion ? championChip(champion) : esc(value)) + '</div><div class="insight-count">' + esc(count) + "</div></article>";
}

export function renderScoutInsights(plan) {
  const topBan = plan.banPlan[0];
  const mostTargeted = plan.protectPlan[0];
  const blue = plan.firstPickNote.sideBreakdown?.blue;
  const red = plan.firstPickNote.sideBreakdown?.red;
  let sideValue = "No record";
  let sideCount = "0/0";
  if (blue && red && (blue.n || red.n)) {
    const blueRate = blue.n ? blue.rate : -1;
    const redRate = red.n ? red.rate : -1;
    sideValue = blueRate === redRate ? "No side preference" : (blueRate > redRate ? "Blue side" : "Red side");
    sideCount = blueRate === redRate
      ? blue.k + "/" + blue.n + " blue · " + red.k + "/" + red.n + " red"
      : (blueRate > redRate ? blue.k + "/" + blue.n : red.k + "/" + red.n);
  }
  return insightTile("Top ban target", topBan?.champion || "No qualifying target", topBan ? topBan.k + "/" + topBan.n : "0/0", topBan?.champion) +
    insightTile("Most-targeted of our picks", mostTargeted?.champion || "No record", mostTargeted ? mostTargeted.k + "/" + mostTargeted.n : "0/0", mostTargeted?.champion) +
    insightTile("Preferred first-pick side", sideValue, sideCount);
}

function receiptRow(receipt) {
  const result = receipt.hit ? "Hit" : "Miss";
  return '<tr class="' + (receipt.hit ? "hit" : "miss") + '"><td><span class="result-mark" aria-label="' + result + '">' + (receipt.hit ? "✓" : "✗") + "</span></td><td>" +
    esc(receipt.date) + "</td><td>" + esc(receipt.tournament) + "</td><td>G" +
    esc(receipt.gameNumber) + "</td><td>" + esc(receipt.side) + "</td><td>" + esc(receipt.opponent) + "</td><td>" + esc(receipt.seriesId) + "</td></tr>";
}

export function renderReceiptTable(receipts, expanded = false) {
  if (!receipts.length) return "";
  const rows = expanded ? receipts : receipts.slice(0, 10);
  const toggle = receipts.length > 10
    ? '<button type="button" class="receipt-toggle" data-receipts-toggle aria-expanded="' + Boolean(expanded) + '" aria-controls="claim-receipts">' +
      (expanded ? "Show fewer" : "Show all " + receipts.length) + "</button>"
    : "";
  return '<div class="card receipt-card"><div class="receipt-heading"><h3>Receipts: ' + receipts.length + ' qualifying games</h3>' + toggle +
    '</div><div class="table-scroll" id="claim-receipts"><table><thead><tr><th>Result</th><th>Date</th><th>Event</th><th>Game</th><th>Side</th><th>Opponent</th><th>Series</th></tr></thead><tbody>' +
    rows.map(receiptRow).join("") + "</tbody></table></div></div>";
}