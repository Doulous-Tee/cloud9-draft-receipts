// Fearless Draft rules engine: pro tournament draft order plus series-wide champion lockouts.

/** Standard pro draft order (20 actions). */
export const DRAFT_ORDER = Object.freeze([
  ["blue", "ban"], ["red", "ban"], ["blue", "ban"], ["red", "ban"], ["blue", "ban"], ["red", "ban"],
  ["blue", "pick"], ["red", "pick"], ["red", "pick"], ["blue", "pick"], ["blue", "pick"], ["red", "pick"],
  ["red", "ban"], ["blue", "ban"], ["red", "ban"], ["blue", "ban"],
  ["red", "pick"], ["blue", "pick"], ["blue", "pick"], ["red", "pick"],
].map(([side, type], i) => Object.freeze({ index: i, side, type })));

export class DraftError extends Error {}

/**
 * A Fearless series. Champions picked in a completed game are locked for BOTH teams
 * in every later game of the series. Bans never lock.
 * Option resetFinalGame: if true, the deciding game of the series (e.g. game 5 of a Bo5)
 * re-opens every champion. Leagues have differed here, so it is configurable and off by default.
 */
export class FearlessSeries {
  constructor({ bestOf = 5, teamA = "Team A", teamB = "Team B", resetFinalGame = false } = {}) {
    if (![1, 3, 5].includes(bestOf)) throw new DraftError("bestOf must be 1, 3 or 5");
    if (teamA === teamB) throw new DraftError("teams must differ");
    this.bestOf = bestOf;
    this.teams = [teamA, teamB];
    this.resetFinalGame = resetFinalGame;
    this.games = []; // completed: {blueTeam, redTeam, actions, winner}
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
    for (const g of this.games) for (const a of g.actions) if (a.type === "pick") locked.add(a.champion);
    return locked;
  }

  startGame(blueTeam) {
    if (this.isOver) throw new DraftError("series is over");
    if (this.current) throw new DraftError("finish the current game first");
    if (!this.teams.includes(blueTeam)) throw new DraftError("unknown team " + blueTeam);
    const redTeam = this.teams.find((t) => t !== blueTeam);
    this.current = { blueTeam, redTeam, actions: [], locked: this.lockedChampions() };
    return this.current;
  }

  /** The next required action, or null when the draft is complete. */
  nextAction() {
    if (!this.current) return null;
    return DRAFT_ORDER[this.current.actions.length] ?? null;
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
    const team = step.side === "blue" ? this.current.blueTeam : this.current.redTeam;
    const action = { ...step, team, champion };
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
    const { blueTeam, redTeam, actions } = this.current;
    this.games.push({ blueTeam, redTeam, actions, winner });
    this.current = null;
  }

  picksBy(team) {
    const all = [...this.games, ...(this.current ? [this.current] : [])];
    return all.flatMap((g) => g.actions.filter((a) => a.type === "pick" && a.team === team).map((a) => a.champion));
  }
}
