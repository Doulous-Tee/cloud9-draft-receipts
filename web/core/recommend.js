import { evidence } from "./evidence.js";
import { bansAgainst, championRates, draftPosition, fearlessShift, opponentOf, ourPicksTargeted, playerPools, poolDepletion, scoutingGamesOf } from "./tendencies.js";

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

function protectRecommendations(games, sampleGames, ourTeam, opponent, filters, sampleSize) {
  if (!ourTeam || !opponent || ourTeam === opponent) return [];

  const ownFilters = opponentSideFilters(filters);
  const headToHeadDraftGames = sampleGames.filter((game) => opponentOf(game, opponent) === ourTeam && game.actions?.length);
  const useHeadToHead = headToHeadDraftGames.length >= MIN_EVIDENCE_GAMES;
  const source = ourPicksTargeted(games, ourTeam, {
    limit: Number.MAX_SAFE_INTEGER,
    filters: useHeadToHead ? { ...ownFilters, opponent } : ownFilters,
  });
  const sampleBans = new Map(bansAgainst(sampleGames, ourTeam, { includePast: true }).map((row) => [row.champion, row]));

  return source
    .filter((row) => row.picked.k > 0 && row.bannedAgainst.k > 0)
    .sort((a, b) => b.bannedAgainst.k - a.bannedAgainst.k || b.picked.k - a.picked.k || a.champion.localeCompare(b.champion))
    .slice(0, 3)
    .map((row) => {
      const sampleBan = sampleBans.get(row.champion) ?? evidence(0, headToHeadDraftGames.length);
      const historicalBan = row.bannedAgainst;
      const k = sampleBan.k;
      const reason = useHeadToHead
        ? `This opponent banned ${row.champion} in ${sampleBan.k} of ${sampleBan.n} head-to-head draft-record games; we picked it ${row.picked.k} of ${row.picked.n} own-team games. If it is central to our draft, expect another ban, first-pick it or have a backup.`
        : `Opponents banned ${row.champion} in ${historicalBan.k} of ${historicalBan.n} games in our filtered history; we picked it ${row.picked.k} of ${row.picked.n} own-team games. This opponent banned it ${sampleBan.k} of ${sampleBan.n} head-to-head draft-record games. If it is central to our draft, expect another ban, first-pick it or have a backup.`;
      return {
        ...reasonWithEvidence(reason, evidence(k, sampleSize, sampleBan.receipts)),
        champion: row.champion,
        picked: row.picked,
        banEvidence: useHeadToHead ? sampleBan : historicalBan,
        sampleBanEvidence: sampleBan,
        scope: useHeadToHead ? "head-to-head" : "general",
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

function fearlessRecommendations(games, opponent, filters, sampleSize) {
  const shift = fearlessShift(games, opponent, { limit: 50, filters });
  return [3, 4, 5].flatMap((gameNumber) => {
    const result = shift[`game${gameNumber}`];
    if (!result.games) return [];
    const picks = result.picks.slice(0, 2).map((row) => reasonWithEvidence(
      `${row.champion} was picked in ${row.k} of ${row.n} Game ${gameNumber} games.`,
      { ...evidence(row.k, sampleSize, row.receipts), gameEvidence: row },
    ));
    const top = result.picks[0] ?? evidence(0, result.games);
    const status = result.games < MIN_EVIDENCE_GAMES ? "n too small" : "late-game picks observed";
    const summary = result.picks.slice(0, 2).map((row) => `${row.champion} (${row.k}/${row.n})`).join(" and ") || "no recorded picks";
    return [{
      ...reasonWithEvidence(
        `Game ${gameNumber}: ${summary}; ${status}.`,
        evidence(top.k, sampleSize, top.receipts),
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
  if (!opponent || ourTeam === opponent) {
    const emptyReason = !opponent ? "Choose an opponent to see recommendations." : "Choose a different team as the opponent.";
    return {
      sample,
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
    banPlan: banRecommendations(sampleGames, opponent, sampleFilters),
    protectPlan: protectRecommendations(games, sampleGames, ourTeam, opponent, filters, sample.n),
    poolPressure: poolRecommendations(sampleGames, opponent, sampleFilters, sample.n),
    firstPickNote: firstPickRecommendation(sampleGames, opponent, sampleFilters, sample.n),
    fearlessNote: fearlessRecommendations(sampleGames, opponent, sampleFilters, sample.n),
  };
}