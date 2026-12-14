// Fearless Draft rules engine: pro tournament draft order plus series-wide champion lockouts.
//
// Rules sources (checked Dec 2026):
//  - Fearless Draft: "champions picked in previous games of a best-of-series become unavailable for both
//    teams in subsequent games" (LoL Esports, "Fearless Draft Takes Over 2025"). Bans do not lock.
//    No official deciding-game reset was found, so resetFinalGame defaults to false.
//  - 2026 "First Selection": side (blue/red) and draft order (first/second) are chosen separately
//    (LoL Esports, "Season Start 2026"). So the order below is written in terms of the FIRST and
//    SECOND drafter, not blue and red. In 2025 the blue side always drafted first.
//  - The 20-step order (6 bans, 6 picks, 4 bans, 4 picks) matches every complete draft in the official
//    GRID data for the 2025-2026 LCK, LEC, LCS and LTA (see pipeline tests / METHODOLOGY.md).

/** Pro draft order (20 actions) by drafter: "first" = the team with first pick. */
export const DRAFT_ORDER = Object.freeze([
  ["first", "ban"], ["second", "ban"], ["first", "ban"], ["second", "ban"], ["first", "ban"], ["second", "ban"],
  ["first", "pick"], ["second", "pick"], ["second", "pick"], ["first", "pick"], ["first", "pick"], ["second", "pick"],
  ["second", "ban"], ["first", "ban"], ["second", "ban"], ["first", "ban"],
  ["second", "pick"], ["first", "pick"], ["first", "pick"], ["second", "pick"],
].map(([drafter, type], i) => Object.freeze({ index: i, drafter, type })));

export class DraftError extends Error {}

/**
 * A Fearless series. Champions picked in a completed game are locked for BOTH teams
 * in every later game of the series. Bans never lock.
 * Option resetFinalGame: if true, the deciding game of the series (e.g. game 5 of a Bo5)
 * re-opens every champion. This is NOT in the official rules; it exists for custom scrim formats.
 */
export class FearlessSeries {
  constructor({ bestOf = 5, teamA = "Team A", teamB = "Team B", resetFinalGame = false } = {}) {
    if (![1, 3, 5].includes(bestOf)) throw new DraftError("bestOf must be 1, 3 or 5");
    if (teamA === teamB) throw new DraftError("teams must differ");
    this.bestOf = bestOf;
    this.teams = [teamA, teamB];
    this.resetFinalGame = resetFinalGame;
    this.games = []; // completed: {blueTeam, redTeam, firstTeam, actions, winner}
    this.current = null;
  }

  get winsNeeded() { return Math.ceil(this.bestOf / 2); }

  wins(team) { return this.games.filter((g) => g.winner === team).length; }

  get isOver() { return this.teams.some((t) => this.wins(t) >= this.winsNeeded); }

  get gameNumber() { return this.games.length + (this.current ? 1 : 0); }

  /** Champions locked for the game about to be (or being) drafted. */
  lockedChampions() {
    const next = this.games.length + 1;
    if (this.resetFinalGame && next === this.bestOf) return new Set();
    const locked = new Set();
    for (const g of this.games) for (const a of g.actions) if (a.type === "pick" && a.champion) locked.add(a.champion);
    return locked;
  }

  /**
   * Start the next game. blueTeam plays blue side; firstTeam drafts first (defaults to blueTeam,
   * which is the 2025 rule; under 2026 First Selection they can differ).
   */
  startGame(blueTeam, firstTeam = blueTeam) {
    if (this.isOver) throw new DraftError("series is over");
    if (this.current) throw new DraftError("finish the current game first");
    if (!this.teams.includes(blueTeam)) throw new DraftError("unknown team " + blueTeam);
    if (!this.teams.includes(firstTeam)) throw new DraftError("unknown team " + firstTeam);
    const redTeam = this.teams.find((t) => t !== blueTeam);
    const secondTeam = this.teams.find((t) => t !== firstTeam);
    this.current = { blueTeam, redTeam, firstTeam, secondTeam, actions: [], locked: this.lockedChampions() };
    return this.current;
  }

  /** The next required action ({index, drafter, type, team, side}), or null when the draft is complete. */
  nextAction() {
    if (!this.current) return null;
    const step = DRAFT_ORDER[this.current.actions.length];
    if (!step) return null;
    const team = step.drafter === "first" ? this.current.firstTeam : this.current.secondTeam;
    return { ...step, team, side: team === this.current.blueTeam ? "blue" : "red" };
  }

  /** Why a champion can't be used right now, or null if it can. */
  unavailableReason(champion) {
    if (!this.current) return "no game in progress";
    if (this.current.locked.has(champion)) return "fearless-locked (picked earlier in the series)";
    if (this.current.actions.some((a) => a.champion === champion)) return "already used in this draft";
    return null;
  }

  /** Apply the next draft action. Pass champion = null for a skipped (empty) ban. */
  act(champion) {
    const step = this.nextAction();
    if (!step) throw new DraftError("draft is complete");
    if (champion === null) {
      if (step.type !== "ban") throw new DraftError("only bans can be skipped");
    } else {
      const why = this.unavailableReason(champion);
      if (why) throw new DraftError(champion + " is unavailable: " + why);
    }
    const action = { ...step, champion };
    this.current.actions.push(action);
    return action;
  }

  undo() {
    if (!this.current || this.current.actions.length === 0) throw new DraftError("nothing to undo");
    return this.current.actions.pop();
  }

  finishGame(winner) {
    if (!this.current) throw new DraftError("no game in progress");
    if (this.nextAction()) throw new DraftError("draft is not complete");
    if (!this.teams.includes(winner)) throw new DraftError("unknown winner " + winner);
    const { blueTeam, redTeam, firstTeam, actions } = this.current;
    this.games.push({ blueTeam, redTeam, firstTeam, actions, winner });
    this.current = null;
  }

  picksBy(team) {
    const all = [...this.games, ...(this.current ? [this.current] : [])];
    return all.flatMap((g) => g.actions.filter((a) => a.type === "pick" && a.team === team).map((a) => a.champion));
  }
}
