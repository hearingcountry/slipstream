/**
 * Whether a race result (winner, podium) may show. Hidden only in spoiler-free mode,
 * and only for the round the user revealed in this view. Lap-based reveal is not implemented.
 */
export function isResultVisible({
  spoilerFree,
  revealedRound,
  round,
}: {
  spoilerFree: boolean;
  revealedRound: number | null;
  round: number;
}): boolean {
  return !spoilerFree || revealedRound === round;
}
