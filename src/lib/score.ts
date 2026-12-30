/**
 * Every score is shown on one 1 to 10 scale. Shopify leads were scored out of
 * 100, so anything above 10 is divided by 10: 93 becomes 9.3.
 */
export function tenScore(score: number): number {
  return score > 10 ? Math.min(10, Math.round(score) / 10) : score;
}

type Scored = { name: string; score?: number };

/** For sorting: leads without a score rank below all others. */
export function rankScore(score: number | undefined): number {
  return score === undefined ? -Infinity : tenScore(score);
}

/** Most important lead first, then by name. */
export function byImportance(a: Scored, b: Scored): number {
  const ra = rankScore(a.score);
  const rb = rankScore(b.score);
  return ra === rb ? a.name.toLowerCase().localeCompare(b.name.toLowerCase()) : ra > rb ? -1 : 1;
}
