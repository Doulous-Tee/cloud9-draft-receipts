// Turn normalized draft records into evidence-backed opponent tendencies.
import { evidence } from "./evidence.js";

/*
Normalized game record (produced by pipeline/build_drafts.py or the demo generator):
{
  seriesId, gameNumber, date: "YYYY-MM-DD", tournament,
  blue: { team, players: [{ name, role, champion }] },
  red:  { team, players: [...] },
  actions: [{ side: "blue"|"red", type: "ban"|"pick", champion, order }],   // may be empty if unknown
  winner: "blue" | "red" | null
}
*/

export function sideOf(game, team) {
  if (game.blue.team === team) return "blue";
  if (game.red.team === team) return "red";
  return null;
}

export function opponentOf(game, team) {
  const s = sideOf(game, team);
  return s === "blue" ? game.red.team : s === "red" ? game.blue.team : null;
}

function receipt(game, team) {
  return { seriesId: game.seriesId, gameNumber: game.gameNumber, date: game.date, opponent: opponentOf(game, team), tournament: game.tournament };
}

/** Games the team played, optionally filtered by side, opponent, game number in series and date. */
export function gamesOf(games, team, { side = null, opponent = null, minGame = 1, maxGame = 99, since = null, patch = null } = {}) {
  return games.filter((g) => {
    const s = sideOf(g, team);
    if (!s) return false;
    if (opponent && opponentOf(g, team) !== opponent) return false;
    if (side && s !== side) return false;
    if (g.gameNumber < minGame || g.gameNumber > maxGame) return false;
    if (since && g.date < since) return false;
    if (patch && String(g.patch ?? "") !== String(patch)) return false;
    return true;
  });
}

const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];

function normalizedRole(role) {
  const value = String(role ?? "").trim().toLowerCase();
  return ROLE_ORDER.includes(value) ? value : null;
}

/** Infer one current player per role from each player's latest date in that role. */
export function currentRoster(games, team) {
  const latestByPlayerRole = new Map();
  for (const g of games) {
    const side = sideOf(g, team);
    if (!side) continue;
    for (const player of g[side].players || []) {
      const role = normalizedRole(player.role);
      if (!role || !player.name) continue;
      const key = role + "\0" + player.name;
      const previous = latestByPlayerRole.get(key);
      if (!previous || String(g.date ?? "") > previous.date) {
        latestByPlayerRole.set(key, { name: player.name, role, date: String(g.date ?? "") });
      }
    }
  }

  const roster = new Map();
  for (const candidate of latestByPlayerRole.values()) {
    const previous = roster.get(candidate.role);
    if (!previous || candidate.date > previous.date ||
      (candidate.date === previous.date && candidate.name < previous.name)) {
      roster.set(candidate.role, candidate);
    }
  }
  return new Map([...roster].map(([role, player]) => [role, player.name]));
}

function latestRoleByPlayer(games, team) {
  const latest = new Map();
  for (const g of games) {
    const side = sideOf(g, team);
    if (!side) continue;
    for (const player of g[side].players || []) {
      if (!player.name) continue;
      const role = normalizedRole(player.role) || player.role || null;
      const date = String(g.date ?? "");
      const previous = latest.get(player.name);
      const roleOrder = (r) => {
        const index = ROLE_ORDER.indexOf(normalizedRole(r));
        return index < 0 ? ROLE_ORDER.length : index;
      };
      if (!previous || date > previous.date || (date === previous.date && roleOrder(role) < roleOrder(previous.role))) {
        latest.set(player.name, { role, date });
      }
    }
  }
  return latest;
}

export function scoutingGamesOf(games, team, filters = {}) {
  const pool = gamesOf(games, team, filters);
  if (filters.includePast) return pool;
  const roster = currentRoster(games, team);
  if (roster.size !== ROLE_ORDER.length) return [];
  return pool.filter((g) => {
    const side = sideOf(g, team);
    const lineup = new Map((g[side].players || []).map((p) => [normalizedRole(p.role), p.name]));
    return [...roster].every(([role, name]) => lineup.get(role) === name);
  });
}

export function teamActions(game, team, type) {
  const s = sideOf(game, team);
  if (type === "pick" && (!game.actions || game.actions.length === 0)) {
    return game[s].players.map((p) => p.champion);
  }
  return (game.actions || []).filter((a) => a.side === s && a.type === type && a.champion).map((a) => a.champion);
}

/** True if the team made the opening pick of the game (i.e. drafted first). Null if the draft is unknown. */
export function draftedFirst(game, team) {
  const picks = (game.actions || []).filter((a) => a.type === "pick");
  if (!picks.length) return null;
  const first = picks.reduce((m, a) => (a.order < m.order ? a : m));
  return first.side === sideOf(game, team);
}

/** First action of the given type by the team in that game (e.g. their first pick). */
export function firstAction(game, team, type) {
  const s = sideOf(game, team);
  const a = (game.actions || []).filter((x) => x.side === s && x.type === type && x.champion).sort((x, y) => x.order - y.order)[0];
  return a ? a.champion : null;
}

/**
 * Rate of games in which the team performed {type} on each champion.
 * type: "ban" | "pick" | "firstPick". Returns rows sorted by count, each with evidence.
 */
export function championRates(games, team, type, filters = {}) {
  // "firstPick" = the opening pick of the draft, so only games where this team drafted first count.
  const pool = scoutingGamesOf(games, team, filters).filter((g) =>
    type === "pick" || (type === "firstPick" ? draftedFirst(g, team) === true : g.actions && g.actions.length));
  const hits = new Map();
  for (const g of pool) {
    const champs = type === "firstPick" ? [firstAction(g, team, "pick")].filter(Boolean) : teamActions(g, team, type);
    for (const c of new Set(champs)) {
      if (!hits.has(c)) hits.set(c, []);
      hits.get(c).push(receipt(g, team));
    }
  }
  return [...hits.entries()]
    .map(([champion, rs]) => ({ champion, ...evidence(rs.length, pool.length, rs) }))
    .sort((a, b) => b.k - a.k || a.champion.localeCompare(b.champion));
}

/** Each player's champion pool on this team: {name, role, games, champions:[{champion, ...evidence}]} */
export function playerPools(games, team, filters = {}) {
  const pool = gamesOf(games, team, filters);
  const roster = filters.includePast ? null : currentRoster(games, team);
  const currentRoleByName = roster ? new Map([...roster].map(([role, name]) => [name, role])) : null;
  const historicalRoles = filters.includePast ? latestRoleByPlayer(games, team) : null;
  const players = new Map();
  for (const g of pool) {
    for (const p of g[sideOf(g, team)].players) {
      const role = filters.includePast ? (historicalRoles.get(p.name)?.role ?? p.role ?? null) : currentRoleByName.get(p.name);
      if (!filters.includePast && !role) continue;
      if (!players.has(p.name)) players.set(p.name, { name: p.name, role, games: 0, byChamp: new Map() });
      const rec = players.get(p.name);
      rec.games += 1;
      if (!rec.byChamp.has(p.champion)) rec.byChamp.set(p.champion, []);
      rec.byChamp.get(p.champion).push(receipt(g, team));
    }
  }
  return [...players.values()]
    .map((p) => ({
      name: p.name,
      role: p.role,
      games: p.games,
      champions: [...p.byChamp.entries()]
        .map(([champion, rs]) => ({ champion, ...evidence(rs.length, p.games, rs) }))
        .sort((a, b) => b.k - a.k || a.champion.localeCompare(b.champion)),
    }))
    .sort((a, b) => (ROLE_ORDER.indexOf(a.role) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(a.role)) -
      (ROLE_ORDER.indexOf(b.role) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(b.role)) || b.games - a.games);
}

/**
 * Fearless pool depletion: for each opponent player, the share of their historical games
 * spent on champions that are now locked, and their best remaining comfort picks.
 */
export function poolDepletion(games, team, locked, { top = 3, minGames = 3, filters = {} } = {}) {
  const lockedSet = new Set(locked);
  return playerPools(games, team, filters)
    .filter((p) => p.games >= minGames)
    .map((p) => {
      const lockedGames = p.champions.filter((c) => lockedSet.has(c.champion)).reduce((s, c) => s + c.k, 0);
      return {
        name: p.name,
        role: p.role,
        games: p.games,
        depletion: evidence(lockedGames, p.games),
        remaining: p.champions.filter((c) => !lockedSet.has(c.champion)).slice(0, top),
        lockedComfort: p.champions.filter((c) => lockedSet.has(c.champion)).slice(0, top),
      };
    });
}

/**
 * Ban targets: the opponent's most relied-on champions that are still available
 * (not locked and not already used in this draft), ranked by the cautious (lower-bound)
 * share of the player's games, so thin samples don't outrank solid ones.
 */
export function banTargets(games, team, unavailable, { limit = 5, filters = {} } = {}) {
  const gone = new Set(unavailable);
  const rows = [];
  for (const p of playerPools(games, team, filters)) {
    for (const c of p.champions) {
      if (gone.has(c.champion)) continue;
      rows.push({ player: p.name, role: p.role, ...c });
    }
  }
  return rows.sort((a, b) => b.low - a.low || b.k - a.k || a.champion.localeCompare(b.champion)).slice(0, limit);
}

/** Compare a team's picks and bans in each game number of the Fearless series. */
export function fearlessShift(games, team, { limit = 6, filters = {} } = {}) {
  const gameFilters = (gameNumber) => ({
    ...filters,
    minGame: Math.max(filters.minGame ?? 1, gameNumber),
    maxGame: Math.min(filters.maxGame ?? 99, gameNumber),
  });
  const result = {};
  for (let gameNumber = 1; gameNumber <= 5; gameNumber++) {
    const gameFilter = gameFilters(gameNumber);
    result["game" + gameNumber] = {
      games: scoutingGamesOf(games, team, gameFilter).length,
      picks: championRates(games, team, "pick", gameFilter).slice(0, limit),
      bans: championRates(games, team, "ban", gameFilter).slice(0, limit),
    };
  }
  const laterFilters = { ...filters, minGame: Math.max(filters.minGame ?? 1, 2) };
  result.later = {
    games: scoutingGamesOf(games, team, laterFilters).length,
    picks: championRates(games, team, "pick", laterFilters).slice(0, limit),
    bans: championRates(games, team, "ban", laterFilters).slice(0, limit),
  };
  return result;
}

/** How often the team drafts first, overall and per side (2026 First Selection makes this a choice). */
export function draftPosition(games, team, filters = {}) {
  const known = scoutingGamesOf(games, team, filters).filter((g) => draftedFirst(g, team) !== null);
  const row = (gs) => {
    const hits = gs.filter((g) => draftedFirst(g, team));
    return evidence(hits.length, gs.length, hits.map((g) => receipt(g, team)));
  };
  return {
    overall: row(known),
    blue: row(known.filter((g) => sideOf(g, team) === "blue")),
    red: row(known.filter((g) => sideOf(g, team) === "red")),
  };
}

/**
 * Champions the OPPONENT banned in the team's games ("banned against us").
 * n = the team's games with a draft record. Each row also carries:
 *  - pickedByUs: how often the team itself picked that champion (k over the same n)
 *  - bannedByUs: how often the team itself banned it
 * so a coach can tell "they take away our pick" from "they ban a meta champion we'd never play".
 */
export function bansAgainst(games, team, filters = {}) {
  const pool = scoutingGamesOf(games, team, filters).filter((g) => g.actions && g.actions.length);
  const hits = new Map();
  const picked = new Map();
  const own = new Map();
  for (const g of pool) {
    const s = sideOf(g, team);
    const opp = s === "blue" ? "red" : "blue";
    for (const c of new Set((g.actions || []).filter((a) => a.side === opp && a.type === "ban" && a.champion).map((a) => a.champion))) {
      if (!hits.has(c)) hits.set(c, []);
      hits.get(c).push(receipt(g, team));
    }
    for (const c of new Set(teamActions(g, team, "pick"))) picked.set(c, (picked.get(c) || 0) + 1);
    for (const c of new Set(teamActions(g, team, "ban"))) own.set(c, (own.get(c) || 0) + 1);
  }
  return [...hits.entries()]
    .map(([champion, rs]) => ({
      champion,
      ...evidence(rs.length, pool.length, rs),
      pickedByUs: evidence(picked.get(champion) || 0, pool.length),
      bannedByUs: evidence(own.get(champion) || 0, pool.length),
    }))
    .sort((a, b) => b.k - a.k || a.champion.localeCompare(b.champion));
}

/**
 * Self-scout: the team's most-played champions, each with how often opponents banned
 * it against them, so the team sees which of its picks opponents plan around.
 */
export function ourPicksTargeted(games, team, { limit = 8, filters = {} } = {}) {
  const against = new Map(bansAgainst(games, team, filters).map((r) => [r.champion, r]));
  const pool = scoutingGamesOf(games, team, filters).filter((g) => g.actions && g.actions.length);
  return championRates(games, team, "pick", filters).slice(0, limit).map((p) => {
    const a = against.get(p.champion);
    const bannedAgainst = a ? evidence(a.k, pool.length, a.receipts) : evidence(0, pool.length);
    return { champion: p.champion, picked: p, bannedAgainst, denied: p.k + bannedAgainst.k };
  });
}

export function teamsIn(games) {
  const counts = new Map();
  for (const g of games) for (const t of [g.blue.team, g.red.team]) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([team, n]) => ({ team, games: n }));
}

export function championsIn(games) {
  const s = new Set();
  for (const g of games) {
    for (const side of ["blue", "red"]) for (const p of g[side].players) s.add(p.champion);
    for (const a of g.actions || []) if (a.champion) s.add(a.champion);
  }
  return [...s].sort();
}
