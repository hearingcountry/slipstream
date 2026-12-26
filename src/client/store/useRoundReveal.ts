import { isResultVisible } from "@/lib/spoiler-free";
import { useSlipstreamStore } from "./useSlipstreamStore";

/** Whether one round's result may show, and how to reveal it. The reveal is shared by every surface. */
export function useRoundReveal(year: number, round: number): { visible: boolean; reveal: () => void } {
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const revealed = useSlipstreamStore((s) => s.revealedRounds);
  const revealRound = useSlipstreamStore((s) => s.revealRound);
  return { visible: isResultVisible({ spoilerFree, revealed, year, round }), reveal: () => revealRound(year, round) };
}
