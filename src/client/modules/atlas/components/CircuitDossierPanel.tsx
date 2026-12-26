import { getCircuitPhoto } from "@/lib/photos";
import { PhotoCredit } from "@/components/ui/photo-credit";
import { useMemo } from "react";
import { Link } from "react-router";
import {
  Activity,
  ArrowRight,
  Calendar,
  Compass,
  ExternalLink,
  FileCheck2,
  Flag,
  Gauge,
  History,
  MapPin,
  Mountain,
  Route,
  Timer,
  Trophy,
  Zap,
} from "@/components/ui/icons";
import { hasLapData } from "@shared/f1-constants";
import type { CircuitAtlasEntry, CircuitEraPolePoint } from "@shared/types";
import { COMPOUND_COLORS, getTextSafeConstructorColor, normalizeHexColor } from "@shared/f1-constants";
import type { EChartsOption } from "@/lib/echarts";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { EChartBox } from "@/components/charts/EChartBox";
import { Badge } from "@/components/ui/badge";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn, formatDateShort, formatDelta, formatLapTime, localizeTimeText } from "@/lib/utils";
import { GeoJsonCircuitPreview } from "./GeoJsonCircuitPreview";
import { CircuitDnaCard } from "./CircuitDnaCard";
import { ShareCardPanel } from "@/components/share/ShareCardPanel";
import { compoundName, formatNumber, t, type Locale } from "@/lib/i18n";
import type { ShareCardRow } from "@/lib/share-card";
import {
  contractStatusLabel,
  escapeHtml,
  formatAltitude,
  formatCircuitTypeLabel,
  formatCountryLabel,
  formatDirectionLabel,
  getContractStatusMeta,
  getRegulationEra,
  hexToRgba,
  isSafeHttpUrl,
} from "./atlas-utils";

export interface CircuitDossierPanelProps {
  seasonYear: number;
  entry: CircuitAtlasEntry;
  geoJson: GeoJSON.FeatureCollection | null;
  geoJsonLoading?: boolean;
  contractsAttribution?: string;
  className?: string;
}

interface ValidPolePoint extends CircuitEraPolePoint {
  poleSec: number;
  axisLabel: string;
}

function SpecTile({
  label,
  value,
  icon,
  highlightClass,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  highlightClass?: string;
}) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-surface-raised px-2.5 py-2">
      <div className="flex items-center justify-between gap-1 text-xs font-medium text-zinc-500">
        <span className="truncate">{label}</span>
        <span className="shrink-0 text-zinc-500">{icon}</span>
      </div>
      <div
        className={cn(
          "mt-1 truncate font-mono text-xs font-semibold tabular-nums text-zinc-100",
          highlightClass,
        )}
      >
        {value}
      </div>
    </div>
  );
}

function CompoundPill({
  role,
  spec,
  locale,
}: {
  role: "HARD" | "MEDIUM" | "SOFT";
  spec: string;
  locale: Locale;
}) {
  const palette = COMPOUND_COLORS[role] ?? COMPOUND_COLORS.UNKNOWN;
  // The compound hue is authored for a filled chip; lifted variants keep it
  // legible as 9–12 px text on the dark dossier surface (WCAG AA).
  const textColor = getTextSafeConstructorColor(palette.bg, "#11141d");
  return (
    <div className="flex min-w-0 flex-1 flex-col items-start gap-1 rounded-lg border border-white/[0.08] bg-surface-raised px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 font-mono text-xs font-bold"
          style={{
            borderColor: palette.bg,
            color: textColor,
            backgroundColor: hexToRgba(palette.bg, 0.12),
          }}
        >
          {palette.short}
        </span>
        <span className="text-xs font-semibold capitalize text-zinc-400">
          {compoundName(role, locale)}
        </span>
      </div>
      <span
        className="font-mono text-xs font-bold tabular-nums"
        style={{ color: role === "HARD" ? "#f4f4f5" : textColor }}
      >
        {spec}
      </span>
    </div>
  );
}

/** Facts for the circuit share card: only values the atlas already holds. */
function circuitFacts(entry: CircuitAtlasEntry, locale: Locale): ShareCardRow[] {
  const facts: ShareCardRow[] = [];
  if (entry.lengthKm != null) facts.push({ label: t("share.circuit.length", locale), value: `${formatNumber(entry.lengthKm, 3, locale)} km` });
  if (entry.turns != null) facts.push({ label: t("share.circuit.turns", locale), value: String(entry.turns) });
  if (entry.openedYear != null) facts.push({ label: t("share.circuit.opened", locale), value: String(entry.openedYear) });
  return facts;
}

export function CircuitDossierPanel({
  seasonYear,
  entry,
  geoJson,
  geoJsonLoading = false,
  contractsAttribution,
  className,
}: CircuitDossierPanelProps) {
  const setRound = useSlipstreamStore((s) => s.setRound);
  const setSession = useSlipstreamStore((s) => s.setSession);
  const locale = useSlipstreamStore((s) => s.language);

  const lapData = hasLapData(seasonYear);
  const contractMeta = getContractStatusMeta(entry.contract);
  const photo = getCircuitPhoto(entry.circuitId);
  const accentColor = entry.winnerTeamColor
    ? normalizeHexColor(entry.winnerTeamColor, contractMeta.color)
    : contractMeta.color;

  const locationLabel = [entry.placeName, formatCountryLabel(entry.countryId, locale)]
    .filter(Boolean)
    .join(" · ");

  // Sort multi-era pole evolution chronologically and extract valid lap times
  const polePoints = useMemo<ValidPolePoint[]>(() => {
    const validSorted = [...(entry.eraEvolution ?? [])]
      .filter((pt) => pt.poleMillis != null && Number.isFinite(pt.poleMillis) && pt.poleMillis > 0)
      .sort((a, b) => a.year - b.year || a.round - b.round);

    const yearCounts = new Map<number, number>();
    for (const pt of validSorted) {
      yearCounts.set(pt.year, (yearCounts.get(pt.year) ?? 0) + 1);
    }

    return validSorted.map((pt) => ({
      ...pt,
      poleSec: (pt.poleMillis as number) / 1000,
      axisLabel:
        (yearCounts.get(pt.year) ?? 0) > 1
          ? `${pt.year} R${pt.round}`
          : String(pt.year),
    }));
  }, [entry.eraEvolution]);

  // Era delta summary (latest vs previous season at this circuit)
  const eraDeltaSummary = useMemo(() => {
    if (polePoints.length < 2) return null;
    const latest = polePoints[polePoints.length - 1];
    const prev = polePoints[polePoints.length - 2];
    const deltaSec = latest.poleSec - prev.poleSec;
    return {
      fromYear: prev.year,
      toYear: latest.year,
      deltaSec,
    };
  }, [polePoints]);

  // Distinct eras present in pole evolution for compact legend
  const presentEras = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getRegulationEra>>();
    for (const pt of polePoints) {
      const era = getRegulationEra(pt.year, locale);
      if (!map.has(era.id)) map.set(era.id, era);
    }
    return Array.from(map.values());
  }, [polePoints, locale]);

  // Build ECharts Multi-Era Pole Lap Evolution option
  const eraChartOption = useMemo<EChartsOption>(() => {
    if (polePoints.length === 0) return {};

    const xLabels = polePoints.map((p) => p.axisLabel);
    const secs = polePoints.map((p) => p.poleSec);
    const minSec = Math.min(...secs);
    const maxSec = Math.max(...secs);
    const span = Math.max(maxSec - minSec, 1.2);
    const yMin = Math.max(0, minSec - span * 0.24);
    const yMax = maxSec + span * 0.32;

    // Identify regulation boundary vertical markLines (e.g., 2022 Ground Effect, 2026 Active Aero)
    const eraBoundaryLines: Array<Record<string, unknown>> = [];
    for (let i = 1; i < polePoints.length; i++) {
      const prevEra = getRegulationEra(polePoints[i - 1].year, locale);
      const currEra = getRegulationEra(polePoints[i].year, locale);
      if (prevEra.id !== currEra.id) {
        eraBoundaryLines.push({
          xAxis: polePoints[i].axisLabel,
          lineStyle: {
            color: hexToRgba(currEra.color, 0.55),
            type: "dashed",
            width: 1,
          },
          label: {
            show: true,
            formatter: currEra.shortLabel,
            position: "insideEndTop",
            color: currEra.color,
            fontSize: 9,
            fontFamily: '"Chakra Petch", sans-serif',
            padding: [0, 3],
          },
        });
      }
    }

    const scatterData = polePoints.map((pt) => {
      const era = getRegulationEra(pt.year, locale);
      const ptColor = pt.poleTeamColor
        ? normalizeHexColor(pt.poleTeamColor, era.color)
        : era.color;
      const isCurrentYear = pt.year === seasonYear && pt.round === entry.round;
      return {
        value: [pt.axisLabel, pt.poleSec],
        pointMeta: pt,
        eraLabel: era.label,
        eraColor: era.color,
        teamColor: ptColor,
        symbolSize: isCurrentYear ? 11 : 8.5,
        itemStyle: {
          color: ptColor,
          borderColor: isCurrentYear ? "#ffffff" : "#0b0d13",
          borderWidth: isCurrentYear ? 2 : 1.5,
          shadowBlur: isCurrentYear ? 12 : 6,
          shadowColor: hexToRgba(ptColor, 0.65),
        },
        label: {
          show: true,
          position: "top" as const,
          distance: 6,
          formatter: pt.poleDriverCode ?? "",
          color: isCurrentYear ? "#ffffff" : "#cbd5e1",
          fontFamily: '"Chakra Petch", sans-serif',
          fontSize: 10,
          fontWeight: isCurrentYear ? 700 : 600,
        },
      };
    });

    return {
      animationDuration: 450,
      grid: {
        top: 26,
        right: 16,
        bottom: 24,
        left: 66,
      },
      tooltip: {
        trigger: "axis",
        axisPointer: {
          type: "line",
          lineStyle: { color: "rgba(255,255,255,0.18)", type: "dashed" },
        },
        formatter: (params: unknown) => {
          const items = Array.isArray(params) ? params : [params];
          const scatterItem =
            items.find(
              (it) =>
                (it as { seriesType?: string }).seriesType === "scatter",
            ) ?? items[0];
          const raw = scatterItem as {
            data?: {
              pointMeta?: ValidPolePoint;
              eraLabel?: string;
              eraColor?: string;
              teamColor?: string;
            };
            dataIndex?: number;
          };
          const pt = raw?.data?.pointMeta ?? polePoints[raw?.dataIndex ?? 0];
          if (!pt) return "";

          const era = getRegulationEra(pt.year, locale);
          const teamColor = pt.poleTeamColor
            ? normalizeHexColor(pt.poleTeamColor, era.color)
            : era.color;
          const idx = polePoints.findIndex(
            (p) => p.year === pt.year && p.round === pt.round,
          );
          const prev = idx > 0 ? polePoints[idx - 1] : null;
          const deltaHtml = prev
            ? (() => {
                const d = pt.poleSec - prev.poleSec;
                const dColor = d < 0 ? "#34d399" : d > 0 ? "#fbbf24" : "#94a3b8";
                return `<div style="display:flex;justify-content:space-between;gap:12px;margin-top:3px"><span style="color:#8b93a7">vs ${escapeHtml(prev.axisLabel)}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:600;color:${dColor}">${escapeHtml(formatDelta(d, 3, locale))}</span></div>`;
              })()
            : "";

          const winnerHtml = pt.winnerDriverCode
            ? `<div style="display:flex;justify-content:space-between;gap:12px;margin-top:3px"><span style="color:#8b93a7">${escapeHtml(t("atlas.dossier.chart.raceWinner", locale))}</span><span style="font-family:'Chakra Petch',sans-serif;color:#e2e8f0"><span style="display:inline-block;width:6px;height:6px;border-radius:99px;background:${escapeHtml(normalizeHexColor(pt.winnerTeamColor))};margin-right:4px"></span>${escapeHtml(pt.winnerDriverCode)}</span></div>`
            : "";

          return [
            `<div style="min-width:175px">`,
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:4px">`,
            `<span style="font-family:'Chakra Petch',sans-serif;font-size:11px;font-weight:700;color:#fff">${pt.year} · R${String(pt.round).padStart(2, "0")}</span>`,
            `<span style="font-family:'Chakra Petch',sans-serif;font-size:9px;color:${era.color};border:1px solid ${hexToRgba(era.color, 0.35)};background:${hexToRgba(era.color, 0.12)};border-radius:4px;padding:0 4px">${escapeHtml(era.shortLabel)}</span>`,
            `</div>`,
            `<div style="display:flex;justify-content:space-between;gap:12px">`,
            `<span style="color:#8b93a7">${escapeHtml(t("atlas.dossier.chart.poleLap", locale))}</span>`,
            `<span style="font-family:'Chakra Petch',sans-serif;font-weight:700;color:#fff">${escapeHtml(formatLapTime(pt.poleSec, locale))}</span>`,
            `</div>`,
            pt.poleDriverCode
              ? `<div style="display:flex;justify-content:space-between;gap:12px;margin-top:3px"><span style="color:#8b93a7">${escapeHtml(t("atlas.dossier.chart.poleSitter", locale))}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:700;color:#fff"><span style="display:inline-block;width:6px;height:6px;border-radius:99px;background:${escapeHtml(teamColor)};margin-right:4px"></span>${escapeHtml(pt.poleDriverCode)}</span></div>`
              : "",
            deltaHtml,
            winnerHtml,
            `</div>`,
          ].join("");
        },
      },
      xAxis: {
        type: "category",
        data: xLabels,
        boundaryGap: true,
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
        axisLabel: {
          color: "#94a3b8",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      yAxis: {
        type: "value",
        min: yMin,
        max: yMax,
        splitNumber: 4,
        axisLabel: {
          color: "#8b93a7",
          fontSize: 10,
          fontFamily: '"Chakra Petch", sans-serif',
          formatter: (val: number) => formatLapTime(val, locale),
        },
        splitLine: {
          lineStyle: { color: "rgba(255,255,255,0.05)" },
        },
      },
      series: [
        {
          name: t("atlas.dossier.chart.polePace", locale),
          type: "line",
          smooth: 0.22,
          showSymbol: false,
          data: polePoints.map((p) => p.poleSec),
          lineStyle: {
            width: 2,
            color: "rgba(226, 232, 240, 0.55)",
          },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: hexToRgba(accentColor, 0.18) },
                { offset: 1, color: "rgba(8, 9, 12, 0)" },
              ],
            },
          },
          markLine:
            eraBoundaryLines.length > 0
              ? {
                  symbol: ["none", "none"],
                  silent: true,
                  animation: false,
                  data: eraBoundaryLines,
                }
              : undefined,
        },
        {
          name: t("atlas.dossier.chart.poleBenchmark", locale),
          type: "scatter",
          labelLayout: { hideOverlap: true },
          z: 5,
          data: scatterData,
        },
      ],
    };
  }, [polePoints, seasonYear, entry.round, accentColor, locale]);

  const altitudeHighlight =
    entry.altitudeM != null
      ? entry.altitudeM >= 700
        ? "text-amber-300"
        : entry.altitudeM < 0
          ? "text-cyan-300"
          : undefined
      : undefined;

  const contractYearsLeft =
    entry.contract?.expiry != null ? entry.contract.expiry - seasonYear : null;

  return (
    <Card className={cn("relative overflow-hidden", className)}>
      {/* Top team/status hairline accent */}
      <div
        className="h-[2.5px] w-full"
        style={{ backgroundColor: accentColor }}
      />

      <CardContent className="space-y-4 p-4 sm:p-5">
        {/* 1. Circuit Identity & Round Header */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="primary" className="text-xs">
                R{String(entry.round).padStart(2, "0")} · {formatDateShort(entry.date, locale)}
              </Badge>
              {entry.hasSprint && (
                <Badge variant="warning" className="text-xs">
                  <Zap className="h-2.5 w-2.5" />
                  {t("atlas.dossier.sprint", locale)}
                </Badge>
              )}
              {entry.contract && (
                <Badge
                  className={cn(
                    "text-xs",
                    contractMeta.badgeClass,
                  )}
                >
                  {contractStatusLabel(contractMeta.key, locale)}
                </Badge>
              )}
            </div>
            <span className="text-xs text-zinc-500">
              {t("atlas.dossier.gp", locale, { year: seasonYear })}
            </span>
          </div>

          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-white leading-snug">
              {entry.name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400">
              {locationLabel && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0 text-red-400" />
                  <span>{locationLabel}</span>
                </span>
              )}
              <span className="text-zinc-600">·</span>
              <span className="truncate text-zinc-300">{entry.shortName}</span>
            </div>
          </div>

          {/* Compact Weekend Outcome Strip (if raced) */}
          {(entry.winnerDriverCode || entry.poleDriverCode || entry.fastestLapTime) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {entry.winnerDriverCode && (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-surface-raised px-2 py-0.5 text-xs">
                  <Trophy className="h-3 w-3 text-amber-400" />
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: normalizeHexColor(entry.winnerTeamColor) }}
                  />
                  <span className="font-mono font-bold text-white">
                    {entry.winnerDriverCode}
                  </span>
                </span>
              )}
              {entry.poleDriverCode && (
                <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-surface-raised px-2 py-0.5 text-xs">
                  <Zap className="h-3 w-3 text-purple-400" />
                  <span className="text-zinc-400">{t("atlas.dossier.pole", locale)}</span>
                  <span className="font-mono font-bold text-zinc-100">
                    {entry.poleDriverCode}
                  </span>
                </span>
              )}
              {entry.fastestLapTime && (
                <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-surface-raised px-2 py-0.5 font-mono text-xs tabular-nums text-zinc-200">
                  <Timer className="h-3 w-3 text-purple-400" />
                  {localizeTimeText(entry.fastestLapTime, locale)}
                </span>
              )}
              {entry.overtakesCount != null && (
                <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-surface-raised px-2 py-0.5 font-mono text-xs tabular-nums text-emerald-300">
                  {t("atlas.dossier.passes", locale, { n: entry.overtakesCount })}
                </span>
              )}
            </div>
          )}
        </div>

        <Tabs defaultValue="layout" className="gap-3">
          <TabsList className="flex w-full">
            <TabsTrigger value="layout" className="flex-1 px-2">{t("atlas.dossier.tab.layout", locale)}</TabsTrigger>
            {lapData && <TabsTrigger value="contract" className="flex-1 px-2">{t("atlas.dossier.tab.contract", locale)}</TabsTrigger>}
            <TabsTrigger value="poles" className="flex-1 px-2">{t("atlas.dossier.tab.poles", locale)}</TabsTrigger>
          </TabsList>

          <TabsContent value="layout" className="space-y-4">
          {photo && (
            <img src={photo.large} srcSet={`${photo.small} 640w, ${photo.large} 1280w`} sizes="(min-width: 1280px) 420px, 100vw"
              alt={t("atlas.dossier.photoAlt", locale, { name: entry.name })} loading="lazy" className="aspect-video w-full rounded-lg object-cover" />
          )}
          {photo && <PhotoCredit photo={photo} recent={!hasLapData(seasonYear)} />}
          {/* 2. Real GeoJSON Circuit Vector Preview (with F1DB SVG fallback) */}
          <GeoJsonCircuitPreview
            entry={entry}
            geoJson={geoJson}
            geoJsonLoading={geoJsonLoading}
            accentColor={accentColor}
          />

          {/* 3. Specs Grid (Length, Turns, Altitude, Opened, Type, Direction) */}
          <div className="grid grid-cols-3 gap-2">
            <SpecTile
              label={t("atlas.dossier.spec.length", locale)}
              value={entry.lengthKm != null ? `${formatNumber(entry.lengthKm, 3, locale)} km` : "—"}
              icon={<Route className="h-3 w-3" />}
            />
            <SpecTile
              label={t("atlas.dossier.spec.turns", locale)}
              value={entry.turns != null ? String(entry.turns) : "—"}
              icon={<Gauge className="h-3 w-3" />}
            />
            <SpecTile
              label={t("atlas.dossier.spec.altitude", locale)}
              value={formatAltitude(entry.altitudeM, locale)}
              icon={<Mountain className="h-3 w-3" />}
              highlightClass={altitudeHighlight}
            />
            <SpecTile
              label={t("atlas.dossier.spec.opened", locale)}
              value={entry.openedYear != null ? String(entry.openedYear) : "—"}
              icon={<Calendar className="h-3 w-3" />}
            />
            <SpecTile
              label={t("atlas.dossier.spec.type", locale)}
              value={formatCircuitTypeLabel(entry.circuitType, locale)}
              icon={<Flag className="h-3 w-3" />}
            />
            <SpecTile
              label={t("atlas.dossier.spec.direction", locale)}
              value={formatDirectionLabel(entry.direction, locale)}
              icon={<Compass className="h-3 w-3" />}
            />
          </div>

          {/* 4. Circuit DNA: summary across every season at this venue */}
          <CircuitDnaCard points={entry.eraEvolution} altitudeM={entry.altitudeM} />
          </TabsContent>

          <TabsContent value="contract" className="space-y-4">
          {/* 4. Contract Status Card (TracingInsights/circuit-contracts) */}
          <div className="rounded-xl border border-white/[0.08] bg-surface-sunken p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
                  <FileCheck2 className="h-3.5 w-3.5" style={{ color: contractMeta.color }} />
                  <span>{t("atlas.dossier.contractTitle", locale)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    className={cn(
                      "text-xs font-bold",
                      contractMeta.badgeClass,
                    )}
                  >
                    {contractStatusLabel(contractMeta.key, locale)}
                  </Badge>
                  {entry.contract?.type && (
                    <span className="font-mono text-xs text-zinc-400">
                      {entry.contract.type}
                    </span>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-xs font-medium text-zinc-500">
                  {t("atlas.dossier.contractUntil", locale)}
                </div>
                <div className="font-mono text-xl font-bold leading-tight tabular-nums text-white">
                  {entry.contract?.expiry != null ? entry.contract.expiry : "—"}
                </div>
                {contractYearsLeft != null && contractYearsLeft >= 0 && (
                  <div className="font-mono text-xs tabular-nums text-zinc-500">
                    {contractYearsLeft === 0
                      ? t("atlas.dossier.expiresThisYear", locale)
                      : t(contractYearsLeft === 1 ? "atlas.dossier.yearsLeft.one" : "atlas.dossier.yearsLeft.other", locale, { n: contractYearsLeft })}
                  </div>
                )}
              </div>
            </div>

            {entry.contract?.notes ? (
              <p className="mt-2.5 border-t border-white/[0.06] pt-2 text-xs leading-relaxed text-zinc-300">
                {entry.contract.notes}
              </p>
            ) : !entry.contract ? (
              <p className="mt-2 border-t border-white/[0.06] pt-2 text-xs text-zinc-500">
                {t("atlas.dossier.noContract", locale)}
              </p>
            ) : null}

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] pt-2 text-xs text-zinc-500">
              <span className="truncate">
                {contractsAttribution || "Wikipedia contributors (CC BY-SA 4.0)"}
              </span>
              {isSafeHttpUrl(entry.contract?.sourceUrl) && (
                <a
                  href={entry.contract.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 shrink-0 items-center gap-1 font-medium text-zinc-300 transition hover:text-white sm:min-h-0"
                >
                  <span>{t("atlas.dossier.source", locale)}</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </div>
          </div>

          {/* 5. Pirelli C1-C6 Compound Allocation Pills */}
          {entry.pirelliAllocation && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-400">
                  {t("atlas.dossier.tyreAllocation", locale)}
                </span>
                <div className="flex items-center gap-2 text-xs font-mono text-zinc-500">
                  {entry.pirelliAllocation.era && (
                    <span>{entry.pirelliAllocation.era}</span>
                  )}
                  {isSafeHttpUrl(entry.pirelliAllocation.sourceUrl) && (
                    <a
                      href={entry.pirelliAllocation.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-9 items-center gap-0.5 text-zinc-400 hover:text-zinc-200 sm:min-h-0"
                    >
                      {t("atlas.dossier.spec", locale)}
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <CompoundPill role="HARD" spec={entry.pirelliAllocation.hard} locale={locale} />
                <CompoundPill role="MEDIUM" spec={entry.pirelliAllocation.medium} locale={locale} />
                <CompoundPill role="SOFT" spec={entry.pirelliAllocation.soft} locale={locale} />
              </div>
            </div>
          )}
          </TabsContent>

          <TabsContent value="poles">
          {/* Multi-era pole lap evolution */}
          <div className="rounded-xl border border-white/[0.08] bg-surface-sunken p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                  <History className="h-3.5 w-3.5 text-cyan-400" />
                  <span>{t("atlas.dossier.polesTitle", locale)}</span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-500">
                  <GlossaryTerm term="Pole position">Pole</GlossaryTerm>{t("atlas.dossier.polesDesc", locale)} {polePoints.length > 9 && t("atlas.dossier.layoutsChanged", locale)}
                </p>
              </div>

              {eraDeltaSummary && (
                <span
                  className={cn(
                    "rounded-md border px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums",
                    eraDeltaSummary.deltaSec < 0
                      ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/12 text-amber-300",
                  )}
                >
                  {eraDeltaSummary.fromYear}→{eraDeltaSummary.toYear}:{" "}
                  {formatDelta(eraDeltaSummary.deltaSec, 3, locale)}
                </span>
              )}
            </div>

            {presentEras.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
                {presentEras.map((era) => (
                  <span key={era.id} className="inline-flex items-center gap-1">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: era.color }}
                    />
                    {era.shortLabel}
                  </span>
                ))}
              </div>
            )}

            {polePoints.length > 0 ? (
              <div className="mt-1.5">
                <EChartBox
                  option={eraChartOption}
                  height={188}
                  exportName={`slipstream-pole-evolution-${entry.circuitId}`}
                />
              </div>
            ) : (
              <div className="mt-3 flex h-[120px] flex-col items-center justify-center rounded-lg border border-dashed border-white/[0.08] bg-surface-sunken px-4 text-center">
                <Timer className="h-4 w-4 text-zinc-600" />
                <p className="mt-1.5 text-xs font-medium text-zinc-400">
                  {t("atlas.dossier.noPoles", locale)}
                </p>
                <p className="mt-0.5 font-mono text-xs text-zinc-600">
                  {t("atlas.dossier.noPolesDetail", locale)}
                </p>
              </div>
            )}
          </div>
          </TabsContent>
        </Tabs>

        {/* Actions stay visible under every tab */}
        <div className="grid grid-cols-1 gap-2 pt-0.5 sm:grid-cols-2">
          <Link
            to={`/${seasonYear}/race/${entry.round}`}
            onClick={() => setRound(entry.round)}
            className="block"
          >
            <Button className="h-9 w-full justify-between px-3 font-display text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Flag className="h-3.5 w-3.5" />
                {t("atlas.dossier.openWeekend", locale)}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>

          {lapData && <Link
            to={`/${seasonYear}/race/${entry.round}/telemetry?session=Qualifying`}
            onClick={() => {
              setRound(entry.round);
              setSession("Qualifying");
            }}
            className="block"
          >
            <Button
              variant="secondary"
              className="h-9 w-full justify-between px-3 font-display text-xs font-semibold"
            >
              <span className="inline-flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5 text-cyan-400" />
                {t("atlas.dossier.crossEra", locale)}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
            </Button>
          </Link>}

        </div>
        <ShareCardPanel
          cards={[{
            kind: "circuit",
            title: entry.fullName || entry.name,
            subtitle: [entry.placeName, formatCountryLabel(entry.countryId, locale)].filter(Boolean).join(" · ") || entry.shortName,
            facts: circuitFacts(entry, locale),
          }]}
          resultVisible
          fileBase={`slipstream-circuit-${entry.circuitId}`}
        />
      </CardContent>
    </Card>
  );
}
