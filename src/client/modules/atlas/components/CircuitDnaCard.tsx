import { useEffect, useMemo, useState } from "react";
import type { CircuitEraPolePoint } from "@shared/types";
import { Activity } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { DataOriginBadge, type DataOrigin } from "@/components/ui/data-origin-badge";
import { api } from "@/lib/api";
import { formatNumber, t, type Locale, type MessageKey } from "@/lib/i18n";
import { formatLapTime } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { buildCircuitDna, type CircuitDnaId, type CircuitDnaRow } from "../lib/circuit-dna";
import { loadLapSample, type LapSample } from "../lib/circuit-dna-lap";
import { formatAltitude } from "./atlas-utils";

/** Where each row's numbers come from. Altitude is whole metres from a community dataset, so it is an estimate. */
const ORIGIN: Record<CircuitDnaId, DataOrigin> = {
  pole: "official",
  topSpeed: "official",
  braking: "calculated",
  corners: "official",
  lapElevation: "estimated",
  elevation: "estimated",
  overtakes: "calculated",
  pitLane: "official",
  weather: "official",
};

function seasonsLabel(row: CircuitDnaRow): string | null {
  if (row.firstSeason == null || row.lastSeason == null) return null;
  return row.firstSeason === row.lastSeason ? String(row.firstSeason) : `${row.firstSeason}–${row.lastSeason}`;
}

function rowCopy(row: CircuitDnaRow, locale: Locale): { label: string; value: string; detail: Array<string | null> } {
  const num = (n: number, digits = 0) => formatNumber(n, digits, locale);
  const races = t(row.sample === 1 ? "dna.races.one" : "dna.races.other", locale, { n: row.sample });
  const key = (k: string) => `dna.row.${k}` as MessageKey;
  const label = t(key(row.id), locale);
  const d = row.detail;
  switch (row.id) {
    case "pole":
      return { label, value: formatLapTime(row.headline, locale), detail: [seasonsLabel(row), races] };
    case "topSpeed":
      return { label, value: `${num(row.headline)} km/${locale === "id" ? "j" : "h"}`, detail: [t(key("topSpeed.detail"), locale, { n: num(d ?? row.headline) }), seasonsLabel(row), races] };
    case "braking":
      return {
        label,
        value: num(row.headline, Number.isInteger(row.headline) ? 0 : 1),
        detail: [d == null ? null : t(key("braking.detail"), locale, { n: num(d) }), seasonsLabel(row), races],
      };
    case "corners": {
      const [low, medium, high] = row.parts ?? [0, 0, 0];
      const layout = seasonsLabel(row);
      return {
        label,
        value: num(row.headline),
        detail: [
          t(key("corners.detail"), locale, { low, medium, high, pct: num(d ?? 0) }),
          layout && t(key("corners.layout"), locale, { year: layout }),
          races,
        ],
      };
    }
    case "lapElevation":
      return { label, value: `${num(row.headline)} m`, detail: [d == null ? null : t(key("lapElevation.detail"), locale, { n: num(d) }), seasonsLabel(row), races] };
    case "elevation":
      return { label, value: formatAltitude(row.headline, locale), detail: [t(key("elevation.detail"), locale)] };
    case "overtakes":
      return { label, value: num(row.headline, Number.isInteger(row.headline) ? 0 : 1), detail: [t(key("overtakes.detail"), locale, { n: d ?? 0 }), seasonsLabel(row), races] };
    case "pitLane":
      return { label, value: `${num(row.headline, 1)} s`, detail: [t(key("pitLane.detail"), locale, { n: d ?? 0 }), seasonsLabel(row), races] };
    case "weather":
      return {
        label,
        value: `${num(row.headline)} °C`,
        detail: [d ? t(key("weather.wet"), locale, { n: d, total: row.sample }) : t(key("weather.dry"), locale), seasonsLabel(row), races],
      };
  }
}

/** Reads the lap files only once the card is on screen (the Layout tab), and again on retry. */
function useLapSample(points: CircuitEraPolePoint[]): { sample: LapSample | null; retry: () => void } {
  const [state, setState] = useState<{ points: CircuitEraPolePoint[]; sample: LapSample } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadLapSample(points, api).then((sample) => live && setState({ points, sample }));
    return () => {
      live = false;
    };
  }, [points, attempt]);
  // A result for another circuit is not shown while the new one loads
  return { sample: state?.points === points ? state.sample : null, retry: () => setAttempt((n) => n + 1) };
}

export function CircuitDnaCard({ points, altitudeM }: { points: CircuitEraPolePoint[]; altitudeM: number | null }) {
  const locale = useSlipstreamStore((s) => s.language);
  const { sample, retry } = useLapSample(points);
  const dna = useMemo(() => buildCircuitDna(points, altitudeM, sample), [points, altitudeM, sample]);
  const canRetry = dna.gaps.some((g) => g.status === "unchecked");

  return (
    <section className="rounded-xl border border-white/[0.08] bg-surface-sunken p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
        <Activity className="h-3.5 w-3.5 text-cyan-400" />
        <h3>{t("dna.title", locale)}</h3>
      </div>
      <p className="mt-0.5 text-xs text-zinc-400">{t("dna.intro", locale)}</p>

      <ul className="mt-2 divide-y divide-white/[0.06]">
        {dna.rows.map((row) => {
          const copy = rowCopy(row, locale);
          return (
            <li key={row.id} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-medium text-zinc-300">
                  <span>{copy.label}</span>
                  <DataOriginBadge origin={ORIGIN[row.id]} />
                </div>
                <div className="mt-0.5 text-xs text-zinc-400">{copy.detail.filter(Boolean).join(" · ")}</div>
              </div>
              <div className="shrink-0 font-mono text-sm font-semibold tabular-nums text-zinc-100">{copy.value}</div>
            </li>
          );
        })}
        {dna.gaps.map((gap) => (
          <li key={gap.id} className="flex items-start justify-between gap-3 py-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-medium text-zinc-300">
                <span>{t(`dna.row.${gap.id}` as MessageKey, locale)}</span>
                <DataOriginBadge origin={gap.status === "none" ? "unavailable" : "unknown"} />
              </div>
              <div className="mt-0.5 text-xs text-zinc-400">{t(`dna.gap.${gap.reason}` as MessageKey, locale)}</div>
            </div>
            <div className="shrink-0 text-xs text-zinc-400">{t(gap.status === "none" ? "dna.noData" : "dna.unchecked", locale)}</div>
          </li>
        ))}
      </ul>

      {dna.lapPending && <p className="mt-2 text-xs text-zinc-400" role="status">{t("dna.pending", locale)}</p>}
      {canRetry && (
        <Button type="button" variant="outline" size="sm" className="data-touch-target mt-2" onClick={retry}>
          {t("dna.retry", locale)}
        </Button>
      )}
      <p className="mt-2 border-t border-white/[0.06] pt-2 text-xs text-zinc-400">{t("dna.lapNote", locale)}</p>
    </section>
  );
}
