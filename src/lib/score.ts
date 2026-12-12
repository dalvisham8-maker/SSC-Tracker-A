// Mirrors public.score_band() in the database, which is the source of truth.
export type ScoreBand = 'critical' | 'weak' | 'satisfactory' | 'strong'

export function scoreBand(percentage: number): ScoreBand {
  if (percentage < 40) return 'critical'
  if (percentage < 60) return 'weak'
  if (percentage < 80) return 'satisfactory'
  return 'strong'
}

export const BAND_LABEL: Record<ScoreBand, string> = {
  critical: 'RED - CRITICAL',
  weak: 'AMBER - WEAK',
  satisfactory: 'GREEN - SATISFACTORY',
  strong: 'STRONG',
}
