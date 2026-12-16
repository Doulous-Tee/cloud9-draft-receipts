import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DRAFT_ORDER } from "../web/core/draft.js";
import { championHue, championInitials, filterChampions, renderChampionPicker, renderDraftBoard, renderReceiptTable, renderScoutInsights } from "../web/ui.js";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("Scout and Self-scout expose dynamic patch and opt-in past-player filters", async () => {
  const html = await readFile(resolve(projectRoot, "web/index.html"), "utf8");
  const app = await readFile(resolve(projectRoot, "web/app.js"), "utf8");

  for (const prefix of ["scout", "self"]) {
    assert.match(html, new RegExp('id="' + prefix + '-patch"'));
    assert.match(html, new RegExp('id="' + prefix + '-past"'));
    assert.doesNotMatch(html, new RegExp('id="' + prefix + '-past"[^>]*checked'));
    assert.match(app, new RegExp('patch: \\$\\("' + prefix + '-patch"\\)\\.value'));
    assert.match(app, new RegExp('includePast: \\$\\("' + prefix + '-past"\\)\\.checked'));
    assert.match(app, new RegExp('"' + prefix + '-patch"'));
    assert.match(app, new RegExp('"' + prefix + '-past"'));
  }
  assert.match(app, /function fillPatchSelect/);
});

test("Fearless shift renders games 1-5 and guards percentages by each row's sample", async () => {
  const app = await readFile(resolve(projectRoot, "web/app.js"), "utf8");

  assert.match(app, /\[1, 2, 3, 4, 5\]\.map\(\(n\) => fearlessGame/);
  assert.match(app, /Top picks/);
  assert.match(app, /Top bans/);
  assert.match(app, /r\.n < 5 \? "n too small" : pct\(r\.rate\)/);
});

test("Scout exposes the Our team prep plan with expandable evidence and report integration", async () => {
  const html = await readFile(resolve(projectRoot, "web/index.html"), "utf8");
  const app = await readFile(resolve(projectRoot, "web/app.js"), "utf8");
  const style = await readFile(resolve(projectRoot, "web/style.css"), "utf8");

  assert.match(html, /id="scout-our-team"/);
  assert.match(html, /id="scout-plan"/);
  assert.match(app, /fillSelect\(\$\("scout-our-team"\), TEAMS, c9 \? c9\.team : TEAMS\[0\]\.team\)/);
  assert.match(app, /function renderRecommendationPlan/);
  assert.match(app, /<details>/);
  assert.match(app, /90% Wilson/);
  assert.match(app, /formatClaimReport\(lastClaimResult, reportPlan\)/);
  assert.match(app, /recommendations\(GAMES, ourTeam, opponent, scoutFilters\(\)\)/);
  assert.ok(html.indexOf('id="scout-insights"') < html.indexOf('id="scout-plan"'));
  assert.match(app, /Opponent sample: ' \+ sampleSize \+ " games "/);
  assert.match(app, /<details class="recommendation-caveat">/);
  assert.equal((app.match(/Observed picks, not proof he can\\'t play others\./g) || []).length, 1);
  assert.match(style, /\.recommendation-list\s*\{[^}]*list-style:\s*none/);
});

test("draft board keeps five slots per phase in standard order when red drafts first", () => {
  const actions = DRAFT_ORDER.map((step) => ({
    ...step,
    team: step.drafter === "first" ? "Red" : "Blue",
    side: step.drafter === "first" ? "red" : "blue",
    champion: step.index === 0 ? null : "C" + step.index,
  }));
  const board = renderDraftBoard({ blueTeam: "Blue", redTeam: "Red", firstTeam: "Red", actions });
  const phase = (side, name) => {
    const sideContent = board.split('aria-label="' + side + ' side draft board">')[1].split("</section>")[0];
    return sideContent.match(new RegExp('<h5>' + name + '</h5><div class="slots">([\\s\\S]*?)</div></div>'))[1];
  };
  const champions = (markup) => [...markup.matchAll(/title="C(\d+)"/g)].map((match) => Number(match[1]));
  const blueBans = phase("blue", "Bans");
  const redBans = phase("red", "Bans");

  assert.equal((blueBans.match(/class="slot /g) || []).length, 5);
  assert.equal((phase("blue", "Picks").match(/class="slot /g) || []).length, 5);
  assert.deepEqual(champions(blueBans), [1, 3, 5, 12, 14]);
  assert.deepEqual(champions(phase("blue", "Picks")), [7, 8, 11, 16, 19]);
  assert.deepEqual(champions(redBans), [2, 4, 13, 15]);
  assert.match(redBans, /aria-label="red side ban slot 1, skipped"/);
  assert.match(redBans, /slot-skipped">Skipped/);
  assert.deepEqual(champions(phase("red", "Picks")), [6, 9, 10, 17, 18]);
});

test("champion picker filters case-insensitively and identifies unavailable champions", () => {
  const champions = ["Aatrox", "Ahri", "Akali"];
  assert.deepEqual(filterChampions(champions, "AH"), ["Ahri"]);
  const picker = renderChampionPicker(champions, "a", new Map([
    ["Ahri", "Banned this game"],
    ["Akali", "Fearless-locked from an earlier game"],
  ]));

  assert.match(picker, /data-c="Aatrox"/);
  assert.match(picker, /data-c="Ahri" disabled/);
  assert.match(picker, /Banned this game/);
  assert.match(picker, /Fearless-locked from an earlier game/);
  assert.doesNotMatch(renderChampionPicker(champions, "nomatch"), /data-c=/);
  assert.equal(championInitials("Miss Fortune"), "MF");
  assert.equal(championInitials("Aatrox"), "AA");
  assert.equal(championHue("Ahri"), championHue("Ahri"));
});

test("claim receipts start collapsed at ten rows and expand to the full synthetic set", () => {
  const receipts = Array.from({ length: 12 }, (_, index) => ({
    date: "2026-01-" + String(index + 1).padStart(2, "0"),
    tournament: "Synthetic Cup",
    gameNumber: 1,
    side: index % 2 ? "red" : "blue",
    opponent: "Test Team",
    seriesId: "series-" + index,
    hit: index % 2 === 0,
  }));
  const collapsed = renderReceiptTable(receipts);
  const expanded = renderReceiptTable(receipts, true);
  const rowCount = (markup) => [...markup.matchAll(/<tr class="(?:hit|miss)">/g)].length;

  assert.equal(rowCount(collapsed), 10);
  assert.match(collapsed, /Show all 12/);
  assert.match(collapsed, /aria-expanded="false"/);
  assert.match(collapsed, /aria-label="Hit">✓/);
  assert.match(collapsed, /aria-label="Miss">✗/);
  assert.equal(rowCount(expanded), 12);
  assert.match(expanded, /Show fewer/);
  assert.match(expanded, /aria-expanded="true"/);
});

test("Scout insight tiles show champion evidence and a side preference without overstating ties", () => {
  const plan = {
    banPlan: [{ champion: "Ahri", k: 7, n: 9 }],
    protectPlan: [{ champion: "Sejuani", k: 3, n: 8 }],
    firstPickNote: { sideBreakdown: {
      blue: { k: 4, n: 6, rate: 4 / 6 },
      red: { k: 1, n: 5, rate: 1 / 5 },
    } },
  };
  const insights = renderScoutInsights(plan);

  assert.equal((insights.match(/class="card insight-tile"/g) || []).length, 3);
  assert.match(insights, /Top ban target/);
  assert.match(insights, /title="Ahri"/);
  assert.match(insights, /Most-targeted of our picks/);
  assert.match(insights, /title="Sejuani"/);
  assert.match(insights, /Blue side/);
  assert.match(insights, />4\/6</);
});