import { useMemo, useState } from "react";
import { Wrench } from "@/components/ui/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataOriginBadge } from "@/components/ui/data-origin-badge";
import { formatNumber, t, type MessageKey } from "@/lib/i18n";
import { isResultVisible } from "@/lib/spoiler-free";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { ParsedLap } from "./race-utils";
import type { CircuitPaceModel, StrategyStint } from "@/modules/race/lib/pit-strategy-sim";
import { findStrategistMoments, simulateChoice, type StrategistChoice } from "@/modules/race/lib/strategist";

/** E03: choose pit or stay out at a real SC, VSC or red flag, then see the real call and the simulated one side by side. */
export function StrategistCard({
  model,
  laps,
  driverCode,
  actualStints,
  driverMaxLap,
}: {
  model: CircuitPaceModel;
  laps: ParsedLap[];
  driverCode: string;
  actualStints: StrategyStint[];
  driverMaxLap: number;
}) {
  const locale = useSlipstreamStore((s) => s.language);
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const [momentIdx, setMomentIdx] = useState(0);
  const [choice, setChoice] = useState<StrategistChoice | null>(null);
  const [revealed, setRevealed] = useState(false);

  const moments = useMemo(
    () => findStrategistMoments(model.lapConditions, actualStints, driverMaxLap),
    [model, actualStints, driverMaxLap],
  );
  const moment = moments[momentIdx] ?? moments[0];
  const sim = useMemo(
    () => (moment && choice ? simulateChoice(model, laps, driverCode, actualStints, moment, choice) : null),
    [model, laps, driverCode, actualStints, moment, choice],
  );
  const cName = (c: string) => t(`strategist.compound.${c}` as MessageKey, locale);
  const label = (m: NonNullable<typeof moment>) =>
    t("strategist.window", locale, { condition: t(`strategist.cond.${m.condition}` as MessageKey, locale), start: m.startLap, end: m.endLap });
  const positionsVisible = isResultVisible({ spoilerFree, revealedRound: revealed ? 0 : null, round: 0 });

  return (
    <Card className="border-white/[0.08] bg-surface-raised/95">
      <CardHeader className="pb-2">
        <div className="space-y-0.5">
          <CardTitle className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-amber-400" />
            {t("strategist.title", locale)}
          </CardTitle>
          <CardDescription>{t("strategist.intro", locale)}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!moment ? (
          <p className="text-sm text-zinc-400">{t("strategist.none", locale)}</p>
        ) : (
          <>
            {moments.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {moments.map((m, i) => (
                  <Button
                    key={`${m.condition}-${m.startLap}`}
                    type="button"
                    size="sm"
                    variant={m === moment ? "default" : "outline"}
                    aria-pressed={m === moment}
                    className="min-h-11 sm:min-h-0"
                    onClick={() => { setMomentIdx(i); setChoice(null); }}
                  >
                    {label(m)}
                  </Button>
                ))}
              </div>
            )}
            <div>
              <Badge variant="mono" className="text-xs">{label(moment)}</Badge>
              <p className="mt-2 text-sm text-zinc-200">
                {t("strategist.situation", locale, { driver: driverCode, compound: cName(moment.compound), age: moment.tyreAge })}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(["pit", "stay"] as const).map((c) => (
                <Button
                  key={c}
                  type="button"
                  variant={choice === c ? "default" : "outline"}
                  aria-pressed={choice === c}
                  className="min-h-11"
                  onClick={() => setChoice(c)}
                >
                  {c === "pit" ? t("strategist.pit", locale, { lap: moment.decisionLap }) : t("strategist.stay", locale)}
                </Button>
              ))}
            </div>

            {sim && choice && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <section aria-label={t("strategist.actual.title", locale)} className="space-y-1.5 rounded-lg border border-white/[0.07] p-3">
                  <h4 className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-zinc-300">
                    <DataOriginBadge origin="calculated" />
                    {t("strategist.actual.title", locale)}
                  </h4>
                  <p className="text-sm text-zinc-100">
                    {moment.actual === "pit"
                      ? t("strategist.actual.pit", locale, { lap: moment.actualPitLap ?? moment.decisionLap })
                      : t("strategist.actual.stay", locale, { start: moment.startLap, end: moment.endLap })}
                  </p>
                </section>
                <section aria-label={t("strategist.sim.title", locale)} className="space-y-1.5 rounded-lg border border-white/[0.07] p-3">
                  <h4 className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-zinc-300">
                    <DataOriginBadge origin="simulated" />
                    {t("strategist.sim.title", locale)}
                  </h4>
                  <p className="text-sm text-zinc-100">
                    {choice === moment.actual
                      ? t("strategist.sim.same", locale)
                      : t(sim.result.totalDeltaSec < 0 ? "strategist.sim.faster" : "strategist.sim.slower", locale, {
                          sec: formatNumber(Math.abs(sim.result.totalDeltaSec), 1, locale),
                        })}
                  </p>
                  {sim.nextCompound && choice !== moment.actual && (
                    <p className="text-xs text-zinc-400">{t("strategist.sim.newTyre", locale, { compound: cName(sim.nextCompound) })}</p>
                  )}
                  {!sim.result.fiaTwoCompoundValid && !sim.result.hasWetLaps && (
                    <p className="text-xs text-amber-300">{t("strategist.sim.ruleBroken", locale)}</p>
                  )}
                  {choice !== moment.actual && sim.result.predictedFinishPosition != null && sim.result.actualFinishPosition != null && (
                    positionsVisible ? (
                      <p className="text-xs text-zinc-300">
                        {t("strategist.sim.position", locale, { sim: sim.result.predictedFinishPosition, real: sim.result.actualFinishPosition })}
                      </p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        {t("strategist.sim.positionHidden", locale)}
                        <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => setRevealed(true)}>
                          {t("race.reveal", locale)}
                        </Button>
                      </div>
                    )
                  )}
                </section>
              </div>
            )}
            {sim && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-500">{t("strategist.sim.caveat", locale)}</p>
                <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => setChoice(null)}>
                  {t("strategist.again", locale)}
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
