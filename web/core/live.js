import { DRAFT_ORDER } from "./draft.js";
import { evidence, describe } from "./evidence.js";
import { recommendations } from "./recommend.js";
import { scoutingGamesOf } from "./tendencies.js";

const PHASES = Object.freeze([
  { name: "opening bans", start: 0, end: 5 },
  { name: "first picks", start: 6, end: 11 },
  { name: "closing bans", start: 12, end: 15 },
  { name: "final picks", start: 16, end: 19 },
]);

function phaseAt(index) {
  return PHASES.find((phase) => index >= phase.start && index <= phase.end) ?? null;
}

function seriesTurn(state, index) {
  const current = state?.current;
  const step = DRAFT_ORDER[index];
  if (!current || !step) return null;
  const team = step.drafter === "first"
    ? current.firstTeam
    : current.secondTeam ?? state.teams?.find((candidate) => candidate !== current.firstTeam);
  const phase = phaseAt(index);
  return team && phase ? { team, action: step.type, index, phase: phase.name, drafter: step.drafter } : null;
}

function nextTurn(state, team) {
  const start = state?.current?.actions?.length ?? DRAFT_ORDER.length;
  for (let index = start; index < DRAFT_ORDER.length; index++) {
    const turn = seriesTurn(state, index);
    if (turn?.team === team) return turn;
  }
  return null;
}

function unavailableChampions(state) {
  const unavailable = new Set();
  const current = state?.current;
  const locked = current?.locked ?? state?.lockedChampions?.() ?? state?.fearlessUnavailable ?? [];
  for (const champion of locked) unavailable.add(champion);
  for (const action of current?.actions ?? []) if (action.champion) unavailable.add(action.champion);
  return unavailable;
}

function phaseActions(game, phase) {
  if (!Array.isArray(game.actions)) return null;
  const byOrder = new Map();
  for (const action of game.actions) {
    const order = action.order;
    if (!Number.isInteger(order) || order < 0 || order >= DRAFT_ORDER.length) continue;
    if (byOrder.has(order)) byOrder.set(order, null);
    else byOrder.set(order, action);
  }

  const firstPick = byOrder.get(6);
  if (!firstPick || firstPick.type !== "pick" || !["blue", "red"].includes(firstPick.side)) return null;
  const otherSide = firstPick.side === "blue" ? "red" : "blue";
  const actions = [];
  for (let index = phase.start; index <= phase.end; index++) {
    const action = byOrder.get(index);
    const step = DRAFT_ORDER[index];
    const expectedSide = step.drafter === "first" ? firstPick.side : otherSide;
    if (!action || action.type !== step.type || action.side !== expectedSide) return null;
    actions.push(action);
  }
  return { actions, firstSide: firstPick.side };
}

function opponentTendencies(games, opponent, turn, unavailable, filters) {
  if (!turn) return [];
  const phase = phaseAt(turn.index);
  if (!phase) return [];
  const pool = scoutingGamesOf(games, opponent, filters);
  const hits = new Map();
  let n = 0;
  for (const game of pool) {
    const record = phaseActions(game, phase);
    if (!record) continue;
    const side = game.blue.team === opponent ? "blue" : game.red.team === opponent ? "red" : null;
    if (!side) continue;
    // Only compare like with like: first and second drafters ban and pick differently, so count
    // only games where the opponent held the same draft position it holds in this draft.
    const drafter = side === record.firstSide ? "first" : "second";
    if (turn.drafter && drafter !== turn.drafter) continue;
    n++;
    const actions = record.actions;
    const champions = new Set(actions
      .filter((action) => action.side === side && action.type === turn.action && action.champion)
      .map((action) => action.champion));
    for (const champion of champions) {
      if (!hits.has(champion)) hits.set(champion, []);
      hits.get(champion).push({
        seriesId: game.seriesId,
        gameNumber: game.gameNumber,
        date: game.date,
        opponent: side === "blue" ? game.red.team : game.blue.team,
        tournament: game.tournament,
      });
    }
  }

  return [...hits.entries()]
    .filter(([champion]) => !unavailable.has(champion))
    .map(([champion, receipts]) => {
      const ev = evidence(receipts.length, n, receipts);
      return { champion, ...ev, description: describe(ev), tooFewGames: ev.n < 5 };
    })
    .sort((a, b) => b.low - a.low || b.k - a.k || a.champion.localeCompare(b.champion))
    .slice(0, 5);
}

function recommendationOptions(plan, turn, unavailable) {
  if (!turn) return [];
  const source = turn.action === "ban"
    ? plan.banPlan
    : [
      ...plan.protectPlan,
      // Pool-pressure candidates are the opponent's champions: as our pick they deny that player's pool.
      ...plan.poolPressure.flatMap((item) => (item.candidates ?? []).map((candidate) => ({
        ...candidate,
        reason: "Deny pick vs " + item.player + (item.role ? " (" + item.role + ")" : "") + ": " + (candidate.reason ?? ""),
      }))),
    ];
  const seen = new Set();
  return source.filter((item) => {
    if (!item.champion || unavailable.has(item.champion) || seen.has(item.champion)) return false;
    seen.add(item.champion);
    return true;
  });
}

/** Build evidence-backed suggestions for the next action and each team's next turn. */
export function liveSuggestions(games, ourTeam, opponent, state, filters = {}) {
  const next = state?.nextAction?.() ?? seriesTurn(state, state?.current?.actions?.length ?? DRAFT_ORDER.length);
  const opponentTurn = nextTurn(state, opponent);
  const ourTurn = nextTurn(state, ourTeam);
  const unavailable = unavailableChampions(state);
  const plan = recommendations(games, ourTeam, opponent, filters);
  return {
    next: next ? { team: next.team, action: next.type ?? next.action, index: next.index, phase: phaseAt(next.index)?.name } : null,
    opponentNext: opponentTurn,
    ourNext: ourTurn,
    opponentLikely: opponentTendencies(games, opponent, opponentTurn, unavailable, filters),
    ourOptions: recommendationOptions(plan, ourTurn, unavailable),
  };
}
