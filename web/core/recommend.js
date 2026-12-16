import { evidence } from "./evidence.js";
import { championRates, draftPosition, fearlessShift, ourPicksTargeted, playerPools, poolDepletion } from "./tendencies.js";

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
      `They picked ${row.champion} in ${row.k} of ${row.n} games (current lineup).`,
      row,
    ));
}

function protectRecommendations(games, ourTeam, opponent, filters) {
  if (!ourTeam || !opponent || ourTeam === opponent) return [];

  const ownFilters = opponentSideFilters(filters);
  const headToHead = ourPicksTargeted(games, ourTeam, {
    limit: Number.MAX_SAFE_INTEGER,
    filters: { ...ownFilters, opponent },
  });
  const headToHeadGames = headToHead[0]?.bannedAgainst.n ?? 0;
  const useHeadToHead = headToHeadGames >= MIN_EVIDENCE_GAMES;
  const source = useHeadToHead ? headToHead : ourPicksTargeted(games, ourTeam, {
    limit: Number.MAX_SAFE_INTEGER,
    filters: ownFilters,
  });
  const label = useHeadToHead ? `This opponent banned` : "Opponents banned";

  return source
    .filter((row) => row.picked.k > 0 && row.bannedAgainst.k > 0)
    .sort((a, b) => b.bannedAgainst.k - a.bannedAgainst.k || b.picked.k - a.picked.k || a.champion.localeCompare(b.champion))
    .slice(0, 3)
    .map((row) => ({
      ...reasonWithEvidence(
        `${label} ${row.champion} against ${ourTeam} in ${row.bannedAgainst.k} of ${row.bannedAgainst.n} games; we picked it ${row.picked.k} times. If it is central to our draft, expect another ban, first-pick it or have a backup.`,
        row.bannedAgainst,
      ),
      champion: row.champion,
      picked: row.picked,
      scope: useHeadToHead ? "head-to-head" : "general",
    }));
}

function poolRecommendations(games, opponent, filters) {
  const players = playerPools(games, opponent, filters);
  const depletion = new Map(poolDepletion(games, opponent, [], { top: 2, minGames: 1, filters }).map((row) => [row.name, row]));
  return players.map((player) => {
    const observed = depletion.get(player.name);
    const candidates = (observed?.remaining ?? player.champions).slice(0, 2);
    const k = candidates.reduce((sum, row) => sum + row.k, 0);
    const ev = evidence(k, player.games, candidates.flatMap((row) => row.receipts));
    const thin = player.games >= MIN_EVIDENCE_GAMES && ev.rate >= THIN_POOL_SHARE;
    const names = candidates.map((row) => row.champion).join(" and ") || "no recorded picks";
    const thinLabel = player.games < MIN_EVIDENCE_GAMES
      ? "Sample is too small to classify the pool as thin"
      : thin
        ? `Observed pool is thin by the top-two threshold (at least ${THIN_POOL_SHARE * 100}% of games)`
        : `Top-two concentration is below the ${THIN_POOL_SHARE * 100}% thin-pool threshold`;
    const item = {
      ...reasonWithEvidence(`${thinLabel}: ${names} account for ${k} of ${player.games} games; these are observed picks, not proof they cannot play alternatives.`, ev),
      player: player.name,
      role: player.role,
      thin,
      candidates: candidates.map((row) => reasonWithEvidence(
        `Consider banning ${row.champion}; they picked it ${row.k} of ${row.n} games.`,
        row,
      )),
    };
    return item;
  });
}

function firstPickRecommendation(games, opponent, filters) {
  const position = draftPosition(games, opponent, filters);
  const overall = position.overall;
  const firstIsPreferred = overall.k > overall.n / 2;
  const secondIsPreferred = overall.k < overall.n / 2;
  const preferredCount = firstIsPreferred ? overall.k : secondIsPreferred ? overall.n - overall.k : overall.k;
  const preferredOrderEvidence = evidence(preferredCount, overall.n);
  const blueGames = evidence(position.blue.n, overall.n);
  const redGames = evidence(position.red.n, overall.n);
  const commonSide = blueGames.k === redGames.k
    ? (blueGames.k ? "blue and red sides equally often" : "no recorded side")
    : `${blueGames.k > redGames.k ? "blue" : "red"} side more often`;
  const order = firstIsPreferred ? "first" : secondIsPreferred ? "second" : "first and second equally often";
  const reason = overall.n
    ? `In games with known pick order, they appeared on the ${commonSide}; they drafted ${order} in ${preferredCount} of ${overall.n} games. First-pick rates were ${position.blue.k}/${position.blue.n} on blue and ${position.red.k}/${position.red.n} on red (side/order are observed, not intent).`
    : "No games with known draft order under these filters.";

  return {
    ...reasonWithEvidence(reason, preferredOrderEvidence),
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
      `Observed ${row.champion} picked in Game ${gameNumber} in ${row.k} of ${row.n} games.`,
      row,
    ));
    const top = result.picks[0] ?? evidence(0, result.games);
    const status = result.games < MIN_EVIDENCE_GAMES ? "n too small" : "observed late-game picks";
    const names = picks.map((row) => row.champion).join(" and ") || "no pick records";
    return [{
      ...reasonWithEvidence(
        `Game ${gameNumber}: ${status}; ${names} were observed after earlier series games. These are picks recorded in that game number, not a guarantee of champion availability.`,
        { ...top, n: result.games },
      ),
      gameNumber,
      picks,
    }];
  });
}

/** Build a draft preparation plan exclusively from the app's recorded tendencies. */
export function recommendations(games, ourTeam, opponent, filters = {}) {
  if (!opponent || ourTeam === opponent) {
    const emptyReason = !opponent ? "Choose an opponent to see recommendations." : "Choose a different team as the opponent.";
    return {
      banPlan: [],
      protectPlan: [],
      poolPressure: [],
      firstPickNote: unavailableEvidence(emptyReason),
      fearlessNote: [],
    };
  }

  return {
    banPlan: banRecommendations(games, opponent, filters),
    protectPlan: protectRecommendations(games, ourTeam, opponent, filters),
    poolPressure: poolRecommendations(games, opponent, filters),
    firstPickNote: firstPickRecommendation(games, opponent, filters),
    fearlessNote: fearlessRecommendations(games, opponent, filters),
  };
}