import { evidence } from "./evidence.js";
import { bansAgainst, championRates, draftPosition, fearlessShift, opponentOf, playerPools, poolDepletion, scoutingGamesOf } from "./tendencies.js";

const MIN_EVIDENCE_GAMES = 5;
const THIN_POOL_SHARE = 0.7;

function reasonWithEvidence(reason, ev) {
  return { ...ev, reason };
}

function opponentSideFilters(filters) {
  const { side, opponent: _opponent, ...rest } = filters;
  return { ...rest, side: side === "blue" ? "red" : side === "red" ? "blue" : null };
}

function unavailableEvidence(reason) {
  return reasonWithEvidence(reason, evidence(0, 0));
}

function banRecommendations(games, opponent, filters) {
  return championRates(games, opponent, "pick", filters)
    .filter((row) => row.n >= MIN_EVIDENCE_GAMES)
    .sort((a, b) => b.low - a.low || b.k - a.k || a.champion.localeCompare(b.champion))
    .slice(0, 5)
    .map((row) => reasonWithEvidence(
      `They picked ${row.champion} in ${row.k} of ${row.n} games in this sample.`,
      row,
    ));
}

function protectRecommendations(ownGames, ourTeam, opponent) {
  if (!ourTeam || !opponent || ourTeam === opponent) return [];

  const filters = { includePast: true };
  const picks = new Map(championRates(ownGames, ourTeam, "pick", filters).map((row) => [row.champion, row]));
  const headToHeadGames = ownGames.filter((game) => opponentOf(game, ourTeam) === opponent && game.actions?.length);
  const headToHeadBans = new Map(bansAgainst(headToHeadGames, ourTeam, filters).map((row) => [row.champion, row]));

  return bansAgainst(ownGames, ourTeam, filters)
    .filter((row) => picks.has(row.champion))
    .sort((a, b) => b.k - a.k || picks.get(b.champion).k - picks.get(a.champion).k || a.champion.localeCompare(b.champion))
    .slice(0, 3)
    .map((row) => {
      const picked = picks.get(row.champion);
      const headToHead = headToHeadBans.get(row.champion) ?? evidence(0, headToHeadGames.length);
      const reason = `Opponents banned ${row.champion} against ${ourTeam} in ${row.k} of ${row.n} draft-record games; we picked it ${picked.k} of ${picked.n} own-team games. This opponent banned it ${headToHead.k} of ${headToHead.n} head-to-head draft-record games. If it is central to our draft, expect another ban, first-pick it or have a backup.`;
      return {
        ...reasonWithEvidence(reason, row),
        picked,
        banEvidence: headToHead,
        scope: "general",
      };
    });
}

function poolRecommendations(games, opponent, filters, sampleSize) {
  const players = playerPools(games, opponent, filters);
  const depletion = new Map(poolDepletion(games, opponent, [], { top: 2, minGames: 1, filters }).map((row) => [row.name, row]));
  return players.map((player) => {
    const observed = depletion.get(player.name);
    const candidates = (observed?.remaining ?? player.champions).slice(0, 2);
    const k = candidates.reduce((sum, row) => sum + row.k, 0);
    const appearanceEvidence = evidence(k, player.games, candidates.flatMap((row) => row.receipts));
    const thin = player.games >= MIN_EVIDENCE_GAMES && appearanceEvidence.rate >= THIN_POOL_SHARE;
    const names = candidates.map((row) => row.champion).join(" and ") || "no recorded picks";
    const reason = player.games < MIN_EVIDENCE_GAMES
      ? `${names} appear in ${k} of ${player.games} appearances; sample too small to judge pool depth.`
      : thin
        ? `Pool looks thin: banning ${names} removes ${Math.round(appearanceEvidence.rate * 100)}% of this player's recent picks.`
        : `${names} appear in ${k} of ${player.games} appearances. Pool looks deep; no single ban removes much.`;
    const item = {
      ...reasonWithEvidence(reason, evidence(k, sampleSize, candidates.flatMap((row) => row.receipts))),
      player: player.name,
      role: player.role,
      thin,
      appearanceEvidence,
      candidates: candidates.map((row) => ({
        ...reasonWithEvidence(
          `${row.champion} was picked in ${row.k} of ${player.games} player appearances.`,
          { ...evidence(row.k, sampleSize, row.receipts), appearanceEvidence: row },
        ),
        champion: row.champion,
      })),
    };
    return item;
  });
}

function firstPickRecommendation(games, opponent, filters, sampleSize) {
  const position = draftPosition(games, opponent, filters);
  const overall = position.overall;
  const firstIsPreferred = overall.k > overall.n / 2;
  const secondIsPreferred = overall.k < overall.n / 2;
  const preferredCount = firstIsPreferred ? overall.k : secondIsPreferred ? overall.n - overall.k : overall.k;
  const preferredOrderEvidence = evidence(preferredCount, sampleSize);
  const knownOrderEvidence = evidence(overall.n, sampleSize);
  const blueGames = evidence(position.blue.n, overall.n);
  const redGames = evidence(position.red.n, overall.n);
  const commonSide = blueGames.k === redGames.k
    ? (blueGames.k ? "blue and red sides equally often" : "no recorded side")
    : `${blueGames.k > redGames.k ? "blue" : "red"} side more often`;
  const order = firstIsPreferred ? "first" : secondIsPreferred ? "second" : "first and second equally often";
  const reason = overall.n
    ? `They drafted ${order} in ${preferredCount} of ${overall.n} games with known order (${overall.n} of ${sampleSize} selected games had a recorded order); they appeared on the ${commonSide}. First-pick rates were ${position.blue.k}/${position.blue.n} on blue and ${position.red.k}/${position.red.n} on red (side/order are observed, not intent).`
    : `No games with known draft order among the ${sampleSize} selected games.`;

  return {
    ...reasonWithEvidence(reason, preferredOrderEvidence),
    knownOrderEvidence,
    orderSubsetEvidence: overall,
    sideBreakdown: {
      overallFirstPick: position.overall,
      blue: position.blue,
      red: position.red,
      blueGames,
      redGames,
    },
  };
}

function fearlessRecommendations(games, opponent, filters) {
  const shift = fearlessShift(games, opponent, { limit: 50, filters });
  return [3, 4, 5].flatMap((gameNumber) => {
    const result = shift[`game${gameNumber}`];
    if (!result.games) return [];
    const picks = result.picks.slice(0, 2).map((row) => reasonWithEvidence(
      `${row.champion} was picked in ${row.k} of ${row.n} Game ${gameNumber} games.`,
      { ...row, gameEvidence: row },
    ));
    const top = result.picks[0] ?? evidence(0, result.games);
    const status = result.games < MIN_EVIDENCE_GAMES ? "n too small" : "late-game picks observed";
    const summary = result.picks.slice(0, 2).map((row) => `${row.champion} (${row.k}/${row.n})`).join(" and ") || "no recorded picks";
    return [{
      ...reasonWithEvidence(
        `Game ${gameNumber}: ${summary}; ${status}.`,
        evidence(top.k, result.games, top.receipts),
      ),
      gameNumber,
      picks,
      gameEvidence: top,
      availabilityNote: "These are picks recorded in that game number, not a guarantee of champion availability.",
    }];
  });
}

/** Build a draft preparation plan exclusively from the app's recorded tendencies. */
export function recommendations(games, ourTeam, opponent, filters = {}) {
  const sampleGames = opponent && ourTeam !== opponent ? scoutingGamesOf(games, opponent, filters) : [];
  const sample = {
    n: sampleGames.length,
    scope: filters.includePast ? "including past players" : `${opponent || "the selected opponent"}'s current lineup`,
  };
  const ownGames = ourTeam && opponent && ourTeam !== opponent ? scoutingGamesOf(games, ourTeam, opponentSideFilters(filters)) : [];
  const protectSample = { n: ownGames.filter((game) => game.actions?.length).length };
  if (!opponent || ourTeam === opponent) {
    const emptyReason = !opponent ? "Choose an opponent to see recommendations." : "Choose a different team as the opponent.";
    return {
      sample,
      protectSample,
      banPlan: [],
      protectPlan: [],
      poolPressure: [],
      firstPickNote: unavailableEvidence(emptyReason),
      fearlessNote: [],
    };
  }

  const sampleFilters = { ...filters, includePast: true };
  return {
    sample,
    protectSample,
    banPlan: banRecommendations(sampleGames, opponent, sampleFilters),
    protectPlan: protectRecommendations(ownGames, ourTeam, opponent),
    poolPressure: poolRecommendations(sampleGames, opponent, sampleFilters, sample.n),
    firstPickNote: firstPickRecommendation(sampleGames, opponent, sampleFilters, sample.n),
    fearlessNote: fearlessRecommendations(sampleGames, opponent, sampleFilters),
  };
}