/**
 * Lists were scored on two scales: Shopify leads out of 100, hot leads and YC
 * companies out of 10. Anything up to 10 is read as "out of 10", so a 9 ranks
 * as 90 instead of falling below every score out of 100.
 */
const outOfTen = (score: number) => score >= 0 && score <= 10;

type Scored = { name: string; score?: number };

/** Score on one 0-100 scale; leads without a score rank below all others. */
export function rankScore(score: number | undefined): number {
  if (score === undefined) return -Infinity;
  return outOfTen(score) ? score * 10 : score;
}

/** "9/10" or "93", so a mixed list still reads in order. */
export function formatScore(score: number): string {
  return outOfTen(score) ? `${score}/10` : String(score);
}

/** Most important lead first, then by name. */
export function byImportance(a: Scored, b: Scored): number {
  const ra = rankScore(a.score);
  const rb = rankScore(b.score);
  return ra === rb ? a.name.toLowerCase().localeCompare(b.name.toLowerCase()) : ra > rb ? -1 : 1;
}
