/** What a number of choices between two options can and cannot show. Used wherever Ludic compares two things. */

/** The chance of k or more hits in n tries, when each try hits with chance p. */
export function chanceOfAtLeast(k, n, p = 0.5) {
  if (k <= 0) return 1;
  if (k > n) return 0;
  let logTerm = n * Math.log(1 - p); // zero hits
  let sum = 0;
  for (let i = 0; i <= n; i += 1) {
    if (i >= k) sum += Math.exp(logTerm);
    logTerm += Math.log((n - i) / (i + 1)) + Math.log(p / (1 - p));
  }
  return Math.min(1, sum);
}

/** The fewest hits out of n that luck alone reaches less often than `alpha`, or null when n is too small for any result. */
export function hitsNeeded(n, { alpha = 0.05, p = 0.5 } = {}) {
  for (let k = 0; k <= n; k += 1) if (chanceOfAtLeast(k, n, p) <= alpha) return k;
  return null;
}

/** The range that the true share plausibly lies in (95%, Clopper-Pearson), as [low, high]. */
export function shareRange(k, n, alpha = 0.05) {
  if (!n) return [0, 1];
  const solve = (isLow) => {
    let [low, high] = [0, 1];
    for (let i = 0; i < 60; i += 1) {
      const mid = (low + high) / 2;
      const tooLow = isLow ? chanceOfAtLeast(k, n, mid) < alpha / 2 : 1 - chanceOfAtLeast(k + 1, n, mid) > alpha / 2;
      if (tooLow) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  };
  return [k === 0 ? 0 : solve(true), k === n ? 1 : solve(false)].map((x) => Number(x.toFixed(3)));
}

/**
 * Which of two options was chosen more, or null when the votes cannot show it.
 * Looks at both directions, because nobody said beforehand which option would win.
 */
export function winnerOf(a, b, alpha = 0.05) {
  const n = a + b;
  if (!n || a === b) return null;
  return 2 * chanceOfAtLeast(Math.max(a, b), n) <= alpha ? (a > b ? "a" : "b") : null;
}
