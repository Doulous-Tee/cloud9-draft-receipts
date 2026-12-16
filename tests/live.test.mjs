import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DRAFT_ORDER, FearlessSeries } from "../web/core/draft.js";
import { liveSuggestions } from "../web/core/live.js";
import { renderLiveSuggestions } from "../web/ui.js";

const TEAMS = ["Us", "Opp"];

function makeGame(number, { patch = "test", incompleteOrder = null } = {}) {
  const firstTeam = "Us";
  const blueTeam = "Us";
  const sideFor = (drafter) => (drafter === "first" ? "blue" : "red");
  const actions = DRAFT_ORDER
    .filter((step) => step.index !== incompleteOrder)
    .map((step) => {
      const side = sideFor(step.drafter);
      let champion = `Game ${number} ${step.index}`;
      if (step.index === 1) champion = "Shared Ban";
      if (step.index === 3) champion = "Current Used";
      if (step.index === 5) champion = "Fearless Lock";
      if (step.index === 6) champion = "Our Signature";
      if (step.index === 7) champion = "Opponent Favorite";
      return { side, type: step.type, champion, order: step.index };
    });
  const players = (team, champion) => ["top", "jungle", "mid", "bot", "support"].map((role) => ({
    name: `${team} ${role}`,
    role,
    champion,
  }));
  return {
    seriesId: `series-${number}`,
    gameNumber: 1,
    patch,
    date: `2026-01-0${number}`,
    tournament: "Synthetic Cup",
    blue: { team: blueTeam, players: players("Us", "Our Signature") },
    red: { team: "Opp", players: players("Opp", "Opponent Favorite") },
    actions,
    winner: "blue",
  };
}

function history(count = 4) {
  return Array.from({ length: count }, (_, index) => makeGame(index + 1, {
    incompleteOrder: index === 1 ? 3 : null,
  }));
}

function startSeries() {
  const series = new FearlessSeries({ bestOf: 5, teamA: TEAMS[0], teamB: TEAMS[1] });
  series.startGame("Us");
  return series;
}

test("live suggestions count complete same-phase records and omit unavailable champions", () => {
  const series = new FearlessSeries({ bestOf: 5, teamA: "Us", teamB: "Opp" });
  series.startGame("Us");
  for (let index = 0; index < DRAFT_ORDER.length; index++) {
    series.act(index === 6 ? "Fearless Lock" : `Prior ${index}`);
  }
  series.finishGame("Us");
  series.startGame("Us");
  series.act("Current Used");

  const suggestions = liveSuggestions(history(), "Us", "Opp", series, { patch: "test", includePast: true });
  const sharedBan = suggestions.opponentLikely.find((row) => row.champion === "Shared Ban");

  assert.deepEqual(suggestions.next, { team: "Opp", action: "ban", index: 1, phase: "opening bans" });
  assert.equal(suggestions.opponentNext.phase, "opening bans");
  assert.equal(sharedBan.k, 3);
  assert.equal(sharedBan.n, 3);
  assert.equal(sharedBan.tooFewGames, true);
  assert.match(sharedBan.description, /3\/3 games/);
  assert.ok(sharedBan.receipts.every((receipt) => receipt.tournament === "Synthetic Cup"));
  assert.ok(!suggestions.opponentLikely.some((row) => ["Fearless Lock", "Current Used"].includes(row.champion)));
});

test("live suggestions use existing recommendation evidence for available options", () => {
  const series = startSeries();
  const suggestions = liveSuggestions(history(6).map((game) => ({ ...game, actions: DRAFT_ORDER.map((step) => ({
    side: step.drafter === "first" ? "blue" : "red",
    type: step.type,
    champion: step.index === 1 ? "Our Signature" : step.index === 6 ? "Our Signature" : step.index === 7 ? "Opponent Favorite" : `Game ${game.seriesId} ${step.index}`,
    order: step.index,
  })) })), "Us", "Opp", series, { patch: "test", includePast: true });

  const signature = suggestions.ourOptions.find((row) => row.champion === "Opponent Favorite");
  assert.ok(suggestions.opponentLikely.length <= 5);
  assert.ok(suggestions.opponentLikely.length > 0);
  assert.ok(suggestions.opponentLikely.every((row) => row.n === 6 && row.tooFewGames === false));
  assert.ok(suggestions.ourOptions.some((row) => row.champion === "Opponent Favorite"));
  assert.ok(signature?.receipts.length > 0);
});

test("Next up panel updates after a pick and undo", () => {
  const series = startSeries();
  for (let index = 0; index < 6; index++) series.act(null);
  const games = history(6).map((game) => ({
    ...game,
    actions: DRAFT_ORDER.map((step) => ({
      side: step.drafter === "first" ? "blue" : "red",
      type: step.type,
      champion: step.index === 1 ? "Our Signature" : step.index === 6 ? "Our Signature" : `Game ${game.seriesId} ${step.index}`,
      order: step.index,
    })),
  }));
  const panel = () => renderLiveSuggestions(liveSuggestions(games, "Us", "Opp", series, { includePast: true }));
  const before = panel();
  const pickSuggestions = liveSuggestions(games, "Us", "Opp", series, { includePast: true });
  const protectedPick = pickSuggestions.ourOptions.find((row) => row.champion === "Our Signature");

  assert.ok(protectedPick?.receipts.length > 0);
  series.act("Our Signature");
  const afterPick = panel();
  series.undo();
  const afterUndo = panel();

  assert.match(before, /Next up · Us · pick/);
  assert.match(afterPick, /Next up · Opp · pick/);
  assert.match(afterUndo, /Next up · Us · pick/);
  assert.notEqual(before, afterPick);
  assert.equal(before, afterUndo);
});

test("Draft room renders the live panel through its action and undo refresh path", async () => {
  const app = await readFile(new URL("../web/app.js", import.meta.url), "utf8");

  assert.match(app, /\$\("d-nextup"\)\.innerHTML = renderLiveSuggestions\(liveSuggestions\(GAMES, us, opp, series, scoutFilters\(\)\)\)/);
  assert.match(app, /function act\(champ\)[\s\S]*?renderDraft\(\);/);
  assert.match(app, /\$\("d-undo"\)\.addEventListener\("click", \(\) => \{[\s\S]*?renderDraft\(\); \}\)/);
});
