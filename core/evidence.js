// Evidence helpers: every rate shown in the app carries its sample size and uncertainty.

/** z-score for a two-sided 90% interval. */
export const Z90 = 1.6448536269514722;

/**
 * Wilson score interval for k successes out of n trials.
 * Returns {low, high} in [0, 1]. n = 0 gives the uninformative [0, 1].
 */
export function wilson(k, n, z = Z90) {
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 0 || n < 0 || k > n) {
    throw new RangeError("wilson: need integers 0 <= k <= n, got k=" + k + ", n=" + n);
  }
  if (n === 0) return { low: 0, high: 1 };
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/**
 * Grade how strongly the record supports a tendency.
 *  - "strong":     at least 8 games and the 90% lower bound is >= 40%
 *  - "suggestive": at least 4 games and the 90% lower bound is >= 15%
 *  - "thin":       anything else (too few games or too weak a signal)
 */
export function grade(k, n) {
  const { low } = wilson(k, n);
  if (n >= 8 && low >= 0.4) return "strong";
  if (n >= 4 && low >= 0.15) return "suggestive";
  return "thin";
}

/** Bundle a k/n stat with everything the UI needs to show its evidence. */
export function evidence(k, n, receipts = []) {
  const { low, high } = wilson(k, n);
  const dates = receipts.map((r) => r.date).filter(Boolean).sort();
  return {
    k,
    n,
    rate: n === 0 ? 0 : k / n,
    low,
    high,
    grade: grade(k, n),
    lastSeen: dates.length ? dates[dates.length - 1] : null,
    receipts,
  };
}

export function pct(x) {
  return Math.round(x * 100) + "%";
}

/** Human summary, e.g. "7/9 games (78%, 90% CI 51-92%)". */
export function describe(ev) {
  return ev.k + "/" + ev.n + " games (" + pct(ev.rate) + ", 90% CI " +
    Math.round(ev.low * 100) + "-" + Math.round(ev.high * 100) + "%)";
}
