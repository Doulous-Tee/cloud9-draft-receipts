// Claim checker: test a scouting claim against the record before drafting around it.
import { evidence, describe, pct } from "./evidence.js";
import { gamesOf, teamActions, firstAction, sideOf, opponentOf, draftedFirst } from "./tendencies.js";

export const VERBS = Object.freeze({
  bans: "bans",
  picks: "picks",
  firstPicks: "first-picks (when drafting first)",
  draftsFirst: "takes first pick",
});

/**
 * claim = { team, verb: "bans"|"picks"|"firstPicks", champion, threshold (0-1),
 *           side?: "blue"|"red", minGame?: number, maxGame?: number, since?: "YYYY-MM-DD" }
 * Verdicts:
 *   "supported"     the 90% lower bound clears the threshold
 *   "contradicted"  the 90% upper bound is below the threshold
 *   "unproven"      the record can't settle it either way (usually too few games)
 *   "no-record"     no qualifying games at all
 */
export function checkClaim(games, claim) {
  const { team, verb, champion, threshold = 0.5 } = claim;
  if (!VERBS[verb]) throw new RangeError("unknown verb " + verb);
  if (!(threshold > 0 && threshold <= 1)) throw new RangeError("threshold must be in (0, 1]");
  const filters = { side: claim.side || null, minGame: claim.minGame || 1, maxGame: claim.maxGame || 99, since: claim.since || null };
  let pool = gamesOf(games, team, filters);
  if (verb === "bans" || verb === "draftsFirst") pool = pool.filter((g) => g.actions && g.actions.length);
  if (verb === "firstPicks") pool = pool.filter((g) => draftedFirst(g, team) === true); // only games where they had the opening pick
  const receipts = pool.map((g) => {
    let hit;
    if (verb === "bans") hit = teamActions(g, team, "ban").includes(champion);
    else if (verb === "picks") hit = teamActions(g, team, "pick").includes(champion);
    else if (verb === "draftsFirst") hit = draftedFirst(g, team) === true;
    else hit = firstAction(g, team, "pick") === champion;
    return { seriesId: g.seriesId, gameNumber: g.gameNumber, date: g.date, side: sideOf(g, team), opponent: opponentOf(g, team), tournament: g.tournament, hit };
  });
  const hits = receipts.filter((r) => r.hit);
  const ev = evidence(hits.length, receipts.length, hits);
  let verdict;
  if (receipts.length === 0) verdict = "no-record";
  else if (ev.low >= threshold) verdict = "supported";
  else if (ev.high < threshold) verdict = "contradicted";
  else verdict = "unproven";
  return { claim, verdict, evidence: ev, receipts, summary: summarize(claim, verdict, ev) };
}

export function claimText(c) {
  const parts = [c.team, VERBS[c.verb], c.verb === "draftsFirst" ? null : c.champion, "in at least " + pct(c.threshold ?? 0.5) + " of games"].filter(Boolean);
  if (c.side) parts.push("on " + c.side + " side");
  if (c.minGame > 1) parts.push("from game " + c.minGame + " of a series");
  if (c.since) parts.push("since " + c.since);
  return parts.join(" ");
}

function summarize(claim, verdict, ev) {
  const t = '"' + claimText(claim) + '"';
  const th = pct(claim.threshold ?? 0.5);
  switch (verdict) {
    case "supported": return t + ": SUPPORTED. " + describe(ev) + ". Even the cautious estimate clears " + th + ".";
    case "contradicted": return t + ": CONTRADICTED. " + describe(ev) + ". Even the generous estimate stays under " + th + ".";
    case "unproven": return t + ": NOT PROVEN. " + describe(ev) + ". The record is too thin to settle it; don't build a draft around it yet.";
    default: return t + ": NO RECORD. No qualifying games in the data.";
  }
}
