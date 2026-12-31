import { getTeamPhoto } from "@/lib/team-photos";
import { PhotoCredit } from "@/components/ui/photo-credit";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { ColumnDef } from "@tanstack/react-table";
import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Award,
  Calendar,
  Crown,
  Flag,
  GitCompareArrows,
  Globe,
  MapPin,
  Radio,
  RefreshCw,
  Search,
  TrendingUp,
  Trophy,
  UserX,
} from "@/components/ui/icons";
import type {
  CrossSeasonCompareResponse,
  DriverDossierResponse,
  DriverPenaltyPointsEntry,
  DriverSeasonProfile,
} from "@shared/types";
import { getConstructorColor, hasLapData } from "@shared/f1-constants";
import { RevealGate } from "@/components/ui/reveal-gate";
import { lastRound } from "@/lib/spoiler-free";
import { api } from "@/lib/api";
import type { EChartsOption } from "@/lib/echarts";
import { useIsMobile, usePrefersReducedMotion } from "@/hooks/useViewport";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { EChartBox } from "@/components/charts/EChartBox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { DriverAvatar, TeamCarRender } from "@/components/ui/driver-avatar";
import { FollowDriverButton } from "../components/FollowDriverButton";
import { Combobox } from "@/components/ui/combobox";
import type { SelectOption } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatNumber, intlLocale, t, type Locale, type MessageKey } from "@/lib/i18n";
import {
  escapeHtml,
  formatCountryName,
  formatDateOfBirth,
  formatPointsValue,
  formatSeasonSpan,
  getEraLabel,
  hexToRgba,
} from "@/modules/compare";

const CIRCUITS_COLLAPSED = 10;

type CircuitMasteryRow = DriverDossierResponse["circuitStats"][number];
type AvailableDriver = CrossSeasonCompareResponse["availableDrivers"][number];

function DossierSkeleton() {
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 p-5 space-y-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <Skeleton className="h-20 w-20 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-56" />
              <Skeleton className="h-4 w-44" />
            </div>
          </div>
          <div className="space-y-2 md:items-end flex flex-col">
            <Skeleton className="h-14 w-56" />
            <Skeleton className="h-9 w-40" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-52 rounded-xl" />
        ))}
      </div>

      <Skeleton className="h-[340px] w-full rounded-xl" />
      <Skeleton className="h-[380px] w-full rounded-xl" />
    </div>
  );
}

function getRankBadgeClass(pos: number | null): string {
  if (pos === 1) return "border-amber-400/40 bg-amber-400/15 text-amber-300";
  if (pos === 2) return "border-zinc-300/30 bg-zinc-300/12 text-zinc-200";
  if (pos === 3) return "border-orange-400/35 bg-orange-400/15 text-orange-300";
  return "border-white/10 bg-white/[0.05] text-zinc-300";
}

function CareerStatTile({
  label,
  value,
  prefix,
  decimals = 0,
  highlight = false,
  accentColor,
  locale,
}: {
  label: string;
  value: number | null;
  prefix?: string;
  decimals?: number;
  highlight?: boolean;
  accentColor?: string;
  locale: Locale;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col justify-between overflow-hidden rounded-lg border px-3 py-2.5",
        highlight
          ? "border-amber-400/30 bg-amber-400/[0.07]"
          : "border-white/[0.07] bg-surface-sunken/85",
      )}
    >
      {highlight && (
        <div
          className="absolute inset-x-0 top-0 h-[2px]"
          style={{ backgroundColor: accentColor ?? "#FACC15" }}
        />
      )}
      <span className="text-xs font-semibold text-zinc-400">
        {label}
      </span>
      <div
        className={cn(
          "mt-1.5 font-mono text-xl font-bold leading-none tabular-nums sm:text-2xl",
          highlight ? "text-amber-300" : "text-white",
        )}
      >
        {value != null && Number.isFinite(value) ? (
          <NumberFlow
            value={value}
            locales={intlLocale(locale)}
            prefix={prefix}
            format={{
              maximumFractionDigits: decimals,
              useGrouping: false,
            }}
            className="tabular-nums"
            willChange
          />
        ) : (
          <span className="text-zinc-500">—</span>
        )}
      </div>
    </div>
  );
}

export function DriverDossierPage() {
  const { driverId = "" } = useParams<{ driverId: string }>();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const prefersReducedMotion = usePrefersReducedMotion();
  const selectedSeason = useSlipstreamStore((s) => s.selectedSeason);
  const setSeason = useSlipstreamStore((s) => s.setSeason);
  const setRound = useSlipstreamStore((s) => s.setRound);
  const locale = useSlipstreamStore((s) => s.language);

  const [dossier, setDossier] = useState<DriverDossierResponse | null>(null);
  const [penaltyList, setPenaltyList] = useState<DriverPenaltyPointsEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isNotFound, setIsNotFound] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [circuitFilter, setCircuitFilter] = useState("");
  const [showAllCircuits, setShowAllCircuits] = useState(false);
  const [showAllSeasons, setShowAllSeasons] = useState(false);
  const [availableDrivers, setAvailableDrivers] = useState<AvailableDriver[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .compareDrivers({})
      .then((res) => {
        if (!cancelled && Array.isArray(res.availableDrivers)) {
          setAvailableDrivers(res.availableDrivers);
        }
      })
      .catch(() => {
        // Silent background fetch for quick-switcher; degrade gracefully
      });
    api
      .getPenaltyPoints()
      .then((res) => {
        if (!cancelled && Array.isArray(res.drivers)) {
          setPenaltyList(res.drivers);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!driverId) {
      setIsNotFound(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setIsNotFound(false);

    api
      .getDriverDossier(driverId)
      .then((res) => {
        if (cancelled) return;
        setDossier(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : t("dossier.error.fallback", locale);
        const notFound =
          message.includes("404") || message.toLowerCase().includes("not found");
        setIsNotFound(notFound);
        setError(message);
        setDossier(null);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [driverId, retryCount]);

  // Chronological seasons (oldest -> newest, e.g. 2021 -> 2026)
  const seasonsAsc = useMemo<DriverSeasonProfile[]>(() => {
    if (!dossier) return [];
    return [...dossier.seasons].sort((a, b) => a.seasonYear - b.seasonYear);
  }, [dossier]);

  const latestSeason =
    seasonsAsc.length > 0 ? seasonsAsc[seasonsAsc.length - 1] : null;
  const teamPhoto = latestSeason ? getTeamPhoto(latestSeason.seasonYear, latestSeason.constructorId) : null;
  const prevSeason =
    seasonsAsc.length >= 2 ? seasonsAsc[seasonsAsc.length - 2] : latestSeason;

  const accentColor = latestSeason
    ? getConstructorColor(latestSeason.constructorId, latestSeason.teamColor)
    : "#e10600";

  const driverSwitchOptions = useMemo<SelectOption[]>(() => {
    if (availableDrivers.length === 0) return [];
    const sorted = [...availableDrivers].sort((a, b) =>
      Math.max(...b.seasons) - Math.max(...a.seasons) || a.driverName.localeCompare(b.driverName),
    );
    const opts: SelectOption[] = sorted.map((d) => ({
      value: d.driverId,
      label: d.driverName,
      sublabel: `${d.driverCode} · ${formatSeasonSpan(d.seasons)}`,
      dotColor: getConstructorColor(null, d.latestTeamColor),
    }));
    if (dossier && !opts.some((o) => o.value === dossier.driver.driverId)) {
      opts.unshift({
        value: dossier.driver.driverId,
        label: dossier.driver.fullName,
        sublabel: dossier.driver.code,
        dotColor: accentColor,
      });
    }
    return opts;
  }, [accentColor, availableDrivers, dossier]);

  const handleQuickSwitchDriver = useCallback(
    (nextDriverId: string) => {
      if (!nextDriverId || nextDriverId === driverId) return;
      setCircuitFilter("");
      setShowAllCircuits(false);
      navigate(`/drivers/${encodeURIComponent(nextDriverId)}`);
    },
    [driverId, navigate],
  );

  const compareUrl = useMemo(() => {
    if (!dossier || !latestSeason) return "/compare";
    const id = dossier.driver.driverId;
    if (seasonsAsc.length >= 2 && prevSeason) {
      return `/compare?driverA=${encodeURIComponent(id)}&yearA=${prevSeason.seasonYear}&driverB=${encodeURIComponent(id)}&yearB=${latestSeason.seasonYear}`;
    }
    const rivalId =
      id === "max-verstappen" ? "lando-norris" : "max-verstappen";
    const rivalYear = hasLapData(latestSeason.seasonYear) ? latestSeason.seasonYear : 2025;
    return `/compare?driverA=${encodeURIComponent(id)}&yearA=${latestSeason.seasonYear}&driverB=${encodeURIComponent(rivalId)}&yearB=${rivalYear}`;
  }, [dossier, latestSeason, prevSeason, seasonsAsc.length]);

  const trajectoryOption = useMemo<EChartsOption>(() => {
    const years = seasonsAsc.map((s) => String(s.seasonYear));
    const pointsData = seasonsAsc.map((s) => {
      const teamCol = getConstructorColor(s.constructorId, s.teamColor);
      return {
        value: s.points,
        itemStyle: {
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: teamCol },
              { offset: 1, color: hexToRgba(teamCol, 0.35) },
            ],
          },
          borderColor: teamCol,
          borderWidth: 1,
          borderRadius: [6, 6, 0, 0],
        },
      };
    });

    const positions = seasonsAsc.map((s) => s.finalPosition);
    const validPositions = positions.filter((p): p is number => p != null && p > 0);
    const maxPos = validPositions.length > 0 ? Math.max(...validPositions) : 20;
    const posAxisMax = Math.max(10, Math.ceil((maxPos + 1) / 2) * 2);

    const positionData = seasonsAsc.map((s) => {
      const teamCol = getConstructorColor(s.constructorId, s.teamColor);
      return {
        value: s.finalPosition,
        itemStyle: {
          color: "#0e1016",
          borderColor: s.finalPosition === 1 ? "#FACC15" : teamCol,
          borderWidth: 2.5,
        },
      };
    });

    return {
      animation: !prefersReducedMotion,
      animationDuration: 500,
      grid: {
        top: 34,
        left: isMobile ? 42 : 52,
        right: isMobile ? 40 : 54,
        bottom: 32,
      },
      tooltip: {
        trigger: "axis",
        confine: true,
        axisPointer: {
          type: "shadow",
          shadowStyle: { color: "rgba(255,255,255,0.035)" },
        },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [];
          const first = list[0] as { dataIndex?: number } | undefined;
          const idx = first?.dataIndex ?? 0;
          const s = seasonsAsc[idx];
          if (!s) return "";
          const col = getConstructorColor(s.constructorId, s.teamColor);
          const rankLabel =
            s.finalPosition != null ? `P${s.finalPosition}` : "—";
          return `
            <div style="min-width:215px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid rgba(255,255,255,0.08);">
                <span style="font-family:'Chakra Petch',sans-serif;font-size:12px;font-weight:700;color:#fff;">
                  ${t("dossier.season", locale, { year: s.seasonYear })}
                </span>
                <span style="font-family:'Chakra Petch',sans-serif;font-size:11px;font-weight:700;color:${s.finalPosition === 1 ? "#FACC15" : col};">
                  WDC ${rankLabel}
                </span>
              </div>
              <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;font-size:11px;color:#d4d4d8;">
                <span style="width:8px;height:8px;border-radius:999px;background:${col};display:inline-block;"></span>
                <span>${escapeHtml(s.teamName)}</span>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 14px;font-family:'Chakra Petch',sans-serif;font-size:11px;font-variant-numeric:tabular-nums;">
                <span style="color:#94a3b8;">${t("dossier.stat.points", locale)}</span>
                <span style="text-align:right;font-weight:700;color:#fff;">${formatPointsValue(s.points, locale)}</span>
                <span style="color:#94a3b8;">${t("dossier.tip.wins", locale)}</span>
                <span style="text-align:right;color:#e4e4e7;">${s.wins} / ${s.podiums}</span>
                <span style="color:#94a3b8;">${t("dossier.tip.poles", locale)}</span>
                <span style="text-align:right;color:#e4e4e7;">${s.poles} / ${s.fastestLaps}</span>
                <span style="color:#94a3b8;">${t("dossier.tip.avg", locale)}</span>
                <span style="text-align:right;color:#e4e4e7;">${s.avgQualiPos != null ? `P${formatNumber(s.avgQualiPos, 1, locale)}` : "—"} / ${s.avgFinishPos != null ? `P${formatNumber(s.avgFinishPos, 1, locale)}` : "—"}</span>
              </div>
            </div>
          `;
        },
      },
      xAxis: {
        type: "category",
        data: years,
        axisLabel: {
          color: "#cbd5e1",
          fontSize: 11,
          fontWeight: 600,
          fontFamily: '"Chakra Petch", sans-serif',
        },
      },
      yAxis: [
        {
          type: "value",
          name: t("dossier.trajectory.axisPoints", locale),
          min: 0,
          nameTextStyle: {
            color: "#8b93a7",
            fontSize: 10,
            fontFamily: '"Chakra Petch", sans-serif',
          },
          splitLine: { lineStyle: { color: "rgba(255, 255, 255, 0.05)" } },
        },
        {
          type: "value",
          name: t("dossier.trajectory.axisWdc", locale),
          inverse: true,
          min: 1,
          max: posAxisMax,
          interval: posAxisMax <= 12 ? 2 : 4,
          nameTextStyle: {
            color: "#FACC15",
            fontSize: 10,
            fontFamily: '"Chakra Petch", sans-serif',
          },
          axisLabel: {
            color: "#FACC15",
            fontSize: 10,
            fontFamily: '"Chakra Petch", sans-serif',
            formatter: (v: number) => `P${Math.round(v)}`,
          },
          splitLine: { show: false },
        },
      ],
      labelLayout: {
        moveOverlap: "shiftY",
      },
      series: [
        {
          name: "Points",
          type: "bar",
          yAxisIndex: 0,
          barMaxWidth: 46,
          data: pointsData,
          labelLayout: { hideOverlap: true },
          label: {
            show: true,
            position: "insideBottom",
            distance: 6,
            color: "#f8fafc",
            textShadowColor: "rgba(0,0,0,0.8)",
            textShadowBlur: 4,
            fontFamily: '"Chakra Petch", sans-serif',
            fontSize: 10,
            fontWeight: 700,
            formatter: (p: { value?: unknown }) =>
              typeof p.value === "number" && p.value > 0 ? formatPointsValue(p.value, locale) : "",
          },
        },
        {
          name: "Championship Position",
          type: "line",
          yAxisIndex: 1,
          smooth: 0.2,
          symbol: "circle",
          symbolSize: 9,
          lineStyle: {
            color: "#FACC15",
            width: 2.5,
          },
          itemStyle: {
            color: "#FACC15",
          },
          label: {
            show: true,
            position: "top",
            distance: 8,
            color: "#FACC15",
            backgroundColor: "rgba(10, 12, 17, 0.9)",
            borderColor: "rgba(250, 204, 21, 0.32)",
            borderWidth: 1,
            borderRadius: 4,
            padding: [2, 5],
            fontFamily: '"Chakra Petch", sans-serif',
            fontSize: 10,
            fontWeight: 700,
            formatter: (p: { value?: unknown }) =>
              typeof p.value === "number" ? `P${p.value}` : "",
          },
          data: positionData,
        },
      ],
    };
  }, [isMobile, locale, prefersReducedMotion, seasonsAsc]);

  const filteredCircuits = useMemo<CircuitMasteryRow[]>(() => {
    const all = [...(dossier?.circuitStats ?? [])].sort((a, b) => b.totalPoints - a.totalPoints);
    const q = circuitFilter.trim().toLowerCase();
    // The filter always searches every circuit; the top-10 cut only applies to the unfiltered list.
    if (!q) return showAllCircuits ? all : all.slice(0, CIRCUITS_COLLAPSED);
    return all.filter(
      (c) =>
        c.circuitName.toLowerCase().includes(q) ||
        c.circuitId.toLowerCase().includes(q),
    );
  }, [circuitFilter, dossier?.circuitStats, showAllCircuits]);

  const maxCircuitPoints = useMemo(
    () =>
      (dossier?.circuitStats ?? []).reduce(
        (m, c) => Math.max(m, c.totalPoints),
        0,
      ),
    [dossier?.circuitStats],
  );

  const handleCircuitRowClick = useCallback(
    (row: CircuitMasteryRow) => {
      setSeason(row.latestYear);
      setRound(row.latestRound);
      navigate(`/${row.latestYear}/race/${row.latestRound}`);
    },
    [navigate, setRound, setSeason],
  );

  const circuitColumns = useMemo<ColumnDef<CircuitMasteryRow, unknown>[]>(
    () => [
      {
        id: "circuitName",
        accessorKey: "circuitName",
        header: t("dossier.col.circuit", locale),
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div className="min-w-[160px]">
              <div className="font-display text-xs font-semibold text-zinc-100">
                {c.circuitName}
              </div>
              <div className="font-mono text-xs text-zinc-500">
                {t("dossier.col.latest", locale, { year: c.latestYear, round: String(c.latestRound).padStart(2, "0") })}
              </div>
            </div>
          );
        },
      },
      {
        id: "starts",
        accessorKey: "starts",
        header: t("dossier.stat.starts", locale),
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-zinc-300">
            {row.original.starts}
          </span>
        ),
      },
      {
        id: "wins",
        accessorKey: "wins",
        header: t("dossier.stat.wins", locale),
        cell: ({ row }) => {
          const w = row.original.wins;
          return w > 0 ? (
            <span className="inline-flex items-center gap-1 rounded border border-amber-400/35 bg-amber-400/15 px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums text-amber-300">
              <Trophy className="h-2.5 w-2.5" />
              {w}
            </span>
          ) : (
            <span className="font-mono tabular-nums text-zinc-600">0</span>
          );
        },
      },
      {
        id: "podiums",
        accessorKey: "podiums",
        header: t("dossier.stat.podiums", locale),
        cell: ({ row }) => {
          const p = row.original.podiums;
          return (
            <span
              className={cn(
                "font-mono tabular-nums",
                p > 0 ? "font-semibold text-emerald-300" : "text-zinc-600",
              )}
            >
              {p}
            </span>
          );
        },
      },
      {
        id: "poles",
        accessorKey: "poles",
        header: t("dossier.stat.poles", locale),
        cell: ({ row }) => {
          const p = row.original.poles;
          return p > 0 ? (
            <span className="inline-flex items-center rounded border border-purple-500/35 bg-purple-500/15 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-purple-300">
              {p}
            </span>
          ) : (
            <span className="font-mono tabular-nums text-zinc-600">0</span>
          );
        },
      },
      {
        id: "bestFinish",
        accessorFn: (row) => row.bestFinish ?? 999,
        header: t("dossier.col.bestFinish", locale),
        cell: ({ row }) => {
          const bf = row.original.bestFinish;
          if (bf == null) return <span className="font-mono text-zinc-600">—</span>;
          return (
            <span
              className={cn(
                "inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums",
                getRankBadgeClass(bf),
              )}
            >
              P{bf}
            </span>
          );
        },
      },
      {
        id: "avgFinish",
        accessorFn: (row) => row.avgFinish ?? 999,
        header: t("dossier.col.avgFinish", locale),
        cell: ({ row }) => {
          const af = row.original.avgFinish;
          return af != null ? (
            <span className="font-mono tabular-nums text-zinc-200">
              P{formatNumber(af, 2, locale)}
            </span>
          ) : (
            <span className="font-mono text-zinc-600">—</span>
          );
        },
      },
      {
        id: "totalPoints",
        accessorKey: "totalPoints",
        header: t("dossier.col.totalPoints", locale),
        cell: ({ row }) => {
          const pts = row.original.totalPoints;
          const pct =
            maxCircuitPoints > 0
              ? Math.max(4, Math.round((pts / maxCircuitPoints) * 100))
              : 0;
          return (
            <div className="flex items-center gap-2.5 min-w-[110px]">
              <span className="w-11 font-mono font-bold tabular-nums text-white">
                {formatPointsValue(pts, locale)}
              </span>
              <div className="hidden h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06] sm:block">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${pts > 0 ? pct : 0}%`,
                    backgroundColor: accentColor,
                  }}
                />
              </div>
            </div>
          );
        },
      },
      {
        id: "weekendLink",
        enableSorting: false,
        header: "",
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1 font-mono text-xs text-zinc-400">
            <span>
              {row.original.latestYear} R{String(row.original.latestRound).padStart(2, "0")}
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 text-zinc-500" />
          </span>
        ),
      },
    ],
    [accentColor, locale, maxCircuitPoints],
  );

  // Loading state
  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-7 w-36" />
        </div>
        <DossierSkeleton />
      </div>
    );
  }

  // 404 / Not Found fallback
  if (isNotFound || !dossier) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <Card className="overflow-hidden border-white/[0.1]">
          <div className="h-[2.5px] w-full bg-gradient-to-r from-brand via-red-500/40 to-transparent" />
          <CardContent className="flex flex-col items-center py-10 text-center space-y-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/10 text-red-400">
              {isNotFound ? (
                <UserX className="h-7 w-7" />
              ) : (
                <AlertCircle className="h-7 w-7" />
              )}
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-bold text-white">
                {isNotFound ? t("dossier.notFound.title", locale) : t("dossier.error.title", locale)}
              </h1>
              <p className="max-w-md text-xs text-zinc-400">
                {isNotFound
                  ? t("dossier.notFound.body", locale, { id: driverId })
                  : (locale === "en" ? error : null) ?? t("dossier.error.body", locale)}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {!isNotFound && (
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={() => setRetryCount((c) => c + 1)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t("dossier.retry", locale)}
                </Button>
              )}
              <Link
                to={`/${selectedSeason}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/12 bg-surface-raised px-3 text-xs font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t("dossier.season", locale, { year: selectedSeason })}
              </Link>
              <Link
                to="/compare"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-medium text-white transition hover:bg-[#ff1e17]"
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                {t("dossier.eraCompare", locale)}
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { driver, careerTotals } = dossier;
  const countryName = formatCountryName(driver.nationalityCountryId, locale);
  const dobInfo = formatDateOfBirth(driver.dateOfBirth, locale);
  const isCurrent = latestSeason != null && latestSeason.seasonYear >= new Date().getUTCFullYear();
  const firstYear = seasonsAsc[0]?.seasonYear;
  const lastYear = latestSeason?.seasonYear;
  const careerTotalsLabel =
    firstYear != null && lastYear != null
      ? firstYear === lastYear
        ? t("dossier.totals.single", locale, { year: firstYear })
        : t("dossier.totals.range", locale, { from: firstYear, to: lastYear })
      : t("dossier.totals", locale);
  const plural = (n: number, key: string) => t(`${key}.${n === 1 ? "one" : "other"}` as MessageKey, locale, { n });
  const careerSummary = (() => {
    const first = driver.fullName.split(" ").slice(-1)[0];
    const parts: string[] = [];
    if (careerTotals.championships > 0)
      parts.push(plural(careerTotals.championships, "dossier.summary.titles"));
    parts.push(plural(careerTotals.wins, "dossier.summary.wins"));
    parts.push(plural(careerTotals.podiums, "dossier.summary.podiums"));
    const span =
      careerTotals.seasonsSynced === 1
        ? t("dossier.summary.span.one", locale)
        : t("dossier.summary.span.other", locale, { n: careerTotals.seasonsSynced });
    const now = latestSeason
      ? t(isCurrent ? "dossier.summary.now.current" : "dossier.summary.now.past", locale, {
          year: latestSeason.seasonYear,
          name: first,
          team: latestSeason.teamName,
          finish: latestSeason.finalPosition ? t("dossier.summary.finish", locale, { pos: latestSeason.finalPosition }) : "",
        })
      : "";
    const list = parts.length > 1
      ? `${parts.slice(0, -1).join(", ")}${t("dossier.summary.and", locale)}${parts[parts.length - 1]}`
      : parts[0];
    return t("dossier.summary.intro", locale, {
      name: first,
      stats: list,
      starts: plural(careerTotals.starts, "dossier.summary.starts"),
      span,
    }) + now;
  })();
  const circuitsWonCount = dossier.circuitStats.filter((c) => c.wins > 0).length;

  // A 20-season career is a very long scroll on a phone: start with the latest six.
  const hiddenSeasons = isMobile && !showAllSeasons && seasonsAsc.length > 9 ? seasonsAsc.length - 6 : 0;

  const timelineGridClass =
    seasonsAsc.length <= 2
      ? "grid-cols-1 sm:grid-cols-2"
      : seasonsAsc.length === 3
        ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
        : seasonsAsc.length === 4
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6";

  return (
    <div className="space-y-5">
      {/* Top Breadcrumb Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            to={`/${latestSeason?.seasonYear ?? selectedSeason}`}
            onClick={() => {
              if (latestSeason) setSeason(latestSeason.seasonYear);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-surface-raised px-2.5 py-1 text-zinc-300 transition hover:border-white/20 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t("dossier.season", locale, { year: latestSeason?.seasonYear ?? selectedSeason })}</span>
          </Link>
          <span className="text-zinc-600">/</span>
          <span className="font-mono text-xs text-zinc-400">
            {t("dossier.profile", locale, { code: driver.code })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {driverSwitchOptions.length > 0 && (
            <Combobox
              ariaLabel={t("dossier.switch", locale)}
              searchPlaceholder={t("dossier.searchDrivers", locale)}
              value={driver.driverId}
              onValueChange={handleQuickSwitchDriver}
              options={driverSwitchOptions}
              className="h-8 min-h-[32px] sm:h-7 sm:min-h-0 w-[195px] sm:w-[225px] text-xs"
            />
          )}
          {firstYear != null && lastYear != null && (
            <Badge variant="mono" className="text-xs">
              {firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}`} ·{" "}
              {plural(careerTotals.seasonsSynced, "dossier.seasonCount")}
            </Badge>
          )}
        </div>
      </div>

      {/* Hero Career Banner */}
      <Card className="relative overflow-hidden">
        <div
          className="h-[3px] w-full"
          style={{
            background: `linear-gradient(90deg, ${accentColor} 0%, ${hexToRgba(accentColor, 0.3)} 60%, transparent 100%)`,
          }}
        />
        <div
          className="pointer-events-none absolute -left-16 -top-16 h-64 w-80 rounded-full blur-3xl"
          style={{ backgroundColor: hexToRgba(accentColor, 0.17) }}
        />
        <div
          className="pointer-events-none absolute -right-12 top-0 h-56 w-72 rounded-full blur-3xl"
          style={{ backgroundColor: hexToRgba(accentColor, 0.1) }}
        />

        {teamPhoto && latestSeason && (
          <img src={teamPhoto.large} srcSet={`${teamPhoto.small} 640w, ${teamPhoto.large} 1280w`} sizes="100vw"
            alt={t("dossier.photo.alt", locale, { team: latestSeason.teamName, year: latestSeason.seasonYear })} className="aspect-video w-full object-cover sm:aspect-auto sm:h-64" />
        )}

        <CardContent className="relative space-y-5 p-4 sm:p-6">
          {teamPhoto && <PhotoCredit photo={teamPhoto} />}
          {/* Identity + Car + Compare CTA */}
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative shrink-0 self-start sm:self-center">
                <DriverAvatar
                  key={`${latestSeason?.seasonYear ?? 2026}-${driver.driverId}`}
                  year={latestSeason?.seasonYear ?? selectedSeason}
                  code={driver.code}
                  name={driver.fullName}
                  teamColor={accentColor}
                  driverImagePath={latestSeason?.driverImagePath}
                  headshotUrl={latestSeason?.headshotUrl}
                  size="xl"
                  className="h-16 w-16 sm:h-20 sm:w-20 ring-2 ring-white/10"
                />
                {careerTotals.championships > 0 && (
                  <span
                    title={t("dossier.champion.title", locale, { n: careerTotals.championships })}
                    className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full border border-amber-400/50 bg-[#15120a] text-amber-400 shadow-lg"
                  >
                    <Crown className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>

              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center rounded px-2 py-0.5 font-mono text-xs font-bold tracking-wider"
                    style={{
                      backgroundColor: hexToRgba(accentColor, 0.18),
                      color: accentColor,
                      border: `1px solid ${hexToRgba(accentColor, 0.38)}`,
                    }}
                  >
                    {driver.code}
                  </span>
                  {(driver.permanentNumber ?? latestSeason?.driverNumber) != null && (
                    <span className="font-mono text-sm font-bold tabular-nums text-zinc-400">
                      #{driver.permanentNumber ?? latestSeason?.driverNumber}
                    </span>
                  )}
                  {latestSeason && (
                    <Badge variant="outline" className="font-mono text-xs">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: accentColor }}
                      />
                      {latestSeason.teamName} ({latestSeason.seasonYear})
                    </Badge>
                  )}
                </div>

                <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {driver.fullName}
                </h1>
                <p className="max-w-xl text-sm leading-snug text-zinc-300">{careerSummary}</p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                  {countryName && (
                    <span className="inline-flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-zinc-500" />
                      {countryName}
                    </span>
                  )}
                  {dobInfo && (
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums">
                      <Calendar className="h-3.5 w-3.5 text-zinc-500" />
                      {dobInfo.formatted}
                      {isCurrent && dobInfo.age != null ? t("dossier.age", locale, { n: dobInfo.age }) : ""}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Latest Car Livery + Compare Seasons CTA */}
            <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-end">
              {latestSeason?.carImagePath && (
                <div className="relative flex h-16 items-center justify-center rounded-xl border border-white/[0.06] bg-surface-sunken/75 px-4 sm:w-64">
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-8 opacity-65"
                    style={{
                      background: `radial-gradient(ellipse 70% 100% at 50% 100%, ${hexToRgba(accentColor, 0.24)}, transparent 75%)`,
                    }}
                  />
                  <TeamCarRender
                    key={`${latestSeason.seasonYear}-${latestSeason.constructorId}`}
                    year={latestSeason.seasonYear}
                    teamName={latestSeason.teamName}
                    carImagePath={latestSeason.carImagePath}
                    className="relative max-h-14 w-auto max-w-[230px] object-contain drop-shadow-[0_8px_14px_rgba(0,0,0,0.8)]"
                  />
                </div>
              )}

              <Link
                to={compareUrl}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-xs font-semibold text-white shadow-md shadow-red-950/50 transition-all hover:bg-[#ff1e17] hover:shadow-[0_0_20px_rgba(225,6,0,0.4)]"
              >
                <GitCompareArrows className="h-4 w-4" />
                <span>
                  {seasonsAsc.length >= 2 ? t("dossier.compareSeasons", locale) : t("dossier.compareDriver", locale)}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              {latestSeason && hasLapData(latestSeason.seasonYear) && (
                <Link
                  to={`/radio?driver=${encodeURIComponent(driver.driverId)}`}
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/15 bg-surface-raised px-4 text-xs font-semibold text-zinc-100 hover:border-white/30 hover:text-white"
                >
                  <Radio className="h-4 w-4" />
                  {t("dossier.radio", locale)}
                </Link>
              )}
              <FollowDriverButton driverId={driver.driverId} />
            </div>
          </div>

          {/* Totals and season cards include the newest season's last round, so spoiler-free mode holds them back (P06). */}
          <RevealGate year={latestSeason?.seasonYear ?? 0} round={latestSeason ? lastRound(latestSeason.progression) : null}>
          {/* Animated Career Totals Stat Strip */}
          <div className="space-y-2">
            <h2 className="text-xs font-semibold text-zinc-400">
              {careerTotalsLabel}
            </h2>
            <NumberFlowGroup>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                <CareerStatTile
                  label={t("dossier.stat.titles", locale)}
                  locale={locale}
                  value={careerTotals.championships}
                  highlight={careerTotals.championships > 0}
                  accentColor="#FACC15"
                />
                <CareerStatTile
                  label={t("dossier.stat.wins", locale)}
                  locale={locale}
                  value={careerTotals.wins}
                  highlight={careerTotals.wins > 0}
                  accentColor={accentColor}
                />
                <CareerStatTile label={t("dossier.stat.podiums", locale)} locale={locale} value={careerTotals.podiums} />
                <CareerStatTile label={t("dossier.stat.poles", locale)} locale={locale} value={careerTotals.poles} />
                <CareerStatTile
                  label={t("dossier.stat.points", locale)}
                  locale={locale}
                  value={careerTotals.points}
                  decimals={1}
                />
                <CareerStatTile label={t("dossier.stat.starts", locale)} locale={locale} value={careerTotals.starts} />
                <CareerStatTile
                  label={t("dossier.stat.bestWdc", locale)}
                  locale={locale}
                  value={careerTotals.bestChampionshipPos}
                  prefix="P"
                  highlight={careerTotals.bestChampionshipPos === 1}
                  accentColor="#FACC15"
                />
              </div>
            </NumberFlowGroup>
          </div>

          {/* Compact Secondary Telemetry Averages */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/[0.06] pt-3 font-mono text-xs tabular-nums text-zinc-400">
            <span>
              {t("dossier.tel.fastestLaps", locale)}{" "}
              <strong className="text-zinc-200">{careerTotals.fastestLaps}</strong>
            </span>
            <span className="text-zinc-700">·</span>
            <span>
              {t("dossier.tel.avgQuali", locale)}{" "}
              <strong className="text-zinc-200">
                {careerTotals.avgQuali != null
                  ? `P${formatNumber(careerTotals.avgQuali, 2, locale)}`
                  : "—"}
              </strong>
            </span>
            <span className="text-zinc-700">·</span>
            <span>
              {t("dossier.tel.avgFinish", locale)}{" "}
              <strong className="text-zinc-200">
                {careerTotals.avgFinish != null
                  ? `P${formatNumber(careerTotals.avgFinish, 2, locale)}`
                  : "—"}
              </strong>
            </span>
            <span className="text-zinc-700">·</span>
            <span>
              {t("dossier.tel.dnfs", locale)}{" "}
              <strong className="text-zinc-200">{careerTotals.dnfs}</strong>
            </span>
          </div>
          </RevealGate>
        </CardContent>
      </Card>

      {/* Season cards */}
      <RevealGate year={latestSeason?.seasonYear ?? 0} round={latestSeason ? lastRound(latestSeason.progression) : null}>
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-red-400" />
            <h2 className="font-display text-sm font-semibold tracking-tight text-zinc-100">
              {t("dossier.career.title", locale)}
            </h2>
          </div>
          <span className="font-mono text-xs text-zinc-500">
            {t("dossier.career.hint", locale)}
          </span>
        </div>

        {hiddenSeasons > 0 && (
          <Button variant="secondary" className="min-h-12 w-full" onClick={() => setShowAllSeasons(true)}>
            {t("dossier.showEarlier", locale, { n: hiddenSeasons })}
          </Button>
        )}
        <div className={cn("grid gap-3", timelineGridClass)}>
          {seasonsAsc.slice(hiddenSeasons).map((s) => {
            const teamCol = getConstructorColor(s.constructorId, s.teamColor);
            const isChamp = s.finalPosition === 1;
            const canQuickCompare =
              latestSeason != null && s.seasonYear !== latestSeason.seasonYear;

            return (
              <div
                key={s.seasonYear}
                className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95 transition-all hover:border-white/20 hover:bg-surface-raised"
              >
                <div
                  className="h-[3px] w-full"
                  style={{ backgroundColor: teamCol }}
                />
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-20 opacity-50"
                  style={{
                    background: `radial-gradient(ellipse 80% 90% at 50% 0%, ${hexToRgba(teamCol, 0.18)}, transparent 75%)`,
                  }}
                />

                <Link
                  to={`/${s.seasonYear}`}
                  onClick={() => setSeason(s.seasonYear)}
                  className="relative flex flex-1 flex-col justify-between p-3.5"
                >
                  <div>
                    {/* Year & WDC Rank */}
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-base font-bold leading-none tabular-nums text-white group-hover:text-red-300 transition-colors">
                          {s.seasonYear}
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-500">
                          {getEraLabel(s.seasonYear, locale)}
                        </div>
                      </div>
                      {s.finalPosition != null && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums",
                            getRankBadgeClass(s.finalPosition),
                          )}
                        >
                          {isChamp && <Crown className="h-2.5 w-2.5" />}
                          P{s.finalPosition}
                        </span>
                      )}
                    </div>

                    {/* Season Portrait + Team Name */}
                    <div className="mt-3 flex items-center gap-2.5">
                      <DriverAvatar
                        key={`${s.seasonYear}-${s.driverId}`}
                        year={s.seasonYear}
                        code={s.driverCode}
                        name={s.driverName}
                        teamColor={teamCol}
                        driverImagePath={s.driverImagePath}
                        headshotUrl={s.headshotUrl}
                        size="lg"
                        className="h-11 w-11 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-zinc-200">
                          {s.teamName}
                        </div>
                        <div className="font-mono text-xs text-zinc-500 tabular-nums">
                          {s.driverNumber != null ? `#${s.driverNumber} · ` : ""}
                          {t("dossier.card.starts", locale, { n: s.starts })}
                        </div>
                      </div>
                    </div>

                    {/* Season Car Livery (car images start in 2018) */}
                    {hasLapData(s.seasonYear) && <div className="mt-3 flex h-11 items-center justify-center rounded-lg border border-white/[0.05] bg-surface-sunken/75 px-2">
                      {s.carImagePath ? (
                        <TeamCarRender
                          key={`${s.seasonYear}-${s.constructorId}`}
                          year={s.seasonYear}
                          teamName={s.teamName}
                          carImagePath={s.carImagePath}
                          className="max-h-9 w-auto max-w-full object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.65)]"
                        />
                      ) : (
                        <span
                          className="h-1 w-12 rounded-full opacity-75"
                          style={{ backgroundColor: teamCol }}
                        />
                      )}
                    </div>}
                  </div>

                  {/* Season Stats Grid */}
                  <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-white/[0.06] pt-2.5 text-center font-mono tabular-nums">
                    <div>
                      <div className="text-xs font-bold text-white">
                        {formatPointsValue(s.points, locale)}
                      </div>
                      <div className="text-xs text-zinc-500">{t("dossier.card.pts", locale)}</div>
                    </div>
                    <div>
                      <div
                        className={cn(
                          "text-xs font-bold",
                          s.wins > 0 ? "text-amber-300" : "text-zinc-400",
                        )}
                      >
                        {s.wins}
                      </div>
                      <div className="text-xs text-zinc-500">{t("dossier.stat.wins", locale)}</div>
                    </div>
                    <div>
                      <div
                        className={cn(
                          "text-xs font-bold",
                          s.poles > 0 ? "text-purple-300" : "text-zinc-400",
                        )}
                      >
                        {s.poles}
                      </div>
                      <div className="text-xs text-zinc-500">{t("dossier.stat.poles", locale)}</div>
                    </div>
                  </div>
                </Link>

                {/* Subtle bottom action strip */}
                <div className="flex items-center justify-between border-t border-white/[0.05] bg-surface-sunken/80 px-3 py-1.5 font-mono text-xs">
                  <Link
                    to={`/${s.seasonYear}`}
                    onClick={() => setSeason(s.seasonYear)}
                    className="inline-flex items-center gap-1 text-zinc-400 hover:text-white"
                  >
                    <span>{t("dossier.card.season", locale)}</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                  {canQuickCompare && latestSeason && (
                    <Link
                      to={`/compare?driverA=${encodeURIComponent(driver.driverId)}&yearA=${s.seasonYear}&driverB=${encodeURIComponent(driver.driverId)}&yearB=${latestSeason.seasonYear}`}
                      className="inline-flex items-center gap-1 text-zinc-500 hover:text-red-300"
                      title={t("dossier.card.compare", locale, { a: s.seasonYear, b: latestSeason.seasonYear })}
                    >
                      <GitCompareArrows className="h-3 w-3" />
                      <span>vs &apos;{String(latestSeason.seasonYear).slice(-2)}</span>
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      </RevealGate>

      {/* Superlicence Penalty Points (TracingInsights PenaltyPoints) */}
      {(() => {
        const entry = penaltyList.find(
          (p) => p.driver.toLowerCase() === driver.fullName.toLowerCase(),
        );
        if (!entry) return null;
        return (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 text-amber-400" />
                    {locale === "id" ? "Poin Penalti Superlicence" : "Superlicence Penalty Points"}
                  </CardTitle>
                  <CardDescription>
                    {locale === "id"
                      ? "Mengumpulkan 12 poin penalti dalam 12 bulan berakibat larangan tampil 1 balapan."
                      : "Reaching 12 penalty points within 12 months triggers an automatic 1-race ban."}
                  </CardDescription>
                </div>
                <Badge variant="outline" className="border-amber-500/40 bg-amber-500/15 font-mono text-xs text-amber-300">
                  {entry.totalPoints} / 12
                </Badge>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-amber-400 transition-all"
                  style={{ width: `${Math.min(100, (entry.totalPoints / 12) * 100)}%` }}
                />
              </div>
            </CardHeader>
            {entry.incidents.length > 0 && (
              <CardContent className="space-y-2 pt-0">
                {entry.incidents.map((inc, idx) => (
                  <div key={idx} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-surface-sunken px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-white">{inc.grandPrix}</span>
                      <span className="block text-zinc-400">{inc.reason}</span>
                    </div>
                    <div className="shrink-0 text-right font-mono">
                      <span className="font-bold text-amber-300">+{inc.points}</span>
                      <span className="block text-[11px] text-zinc-500">
                        {locale === "id" ? `Hangus: ${inc.expiryDate}` : `Expires: ${inc.expiryDate}`}
                      </span>
                    </div>
                  </div>
                ))}
              </CardContent>
            )}
          </Card>
        );
      })()}

      {/* Season-over-Season Trajectory Dual-Axis Chart */}
      <Card>
        <CardHeader>
          <div className="space-y-0.5">
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
              {t("dossier.trajectory.title", locale)}
            </CardTitle>
            <CardDescription>
              {t("dossier.trajectory.desc", locale)}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
            <span className="inline-flex items-center gap-1.5 text-zinc-300">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: accentColor }}
              />
              {t("dossier.trajectory.points", locale)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <span className="inline-block h-[2.5px] w-3.5 rounded-full bg-amber-400" />
              {t("dossier.trajectory.finish", locale)}
            </span>
          </div>
        </CardHeader>
        <CardContent className="pt-2">
          {seasonsAsc.length > 0 ? (
            <EChartBox
              option={trajectoryOption}
              height={isMobile ? 270 : 320}
              exportName={`slipstream-dossier-${driver.code}-trajectory`}
              summary={
                locale === "id"
                  ? `Perjalanan poin dan peringkat klasemen ${driver.fullName} per musim.`
                  : `${driver.fullName}'s season-by-season points and championship finish.`
              }
              explain={{
                summary:
                  locale === "id"
                    ? `Perjalanan poin dan peringkat klasemen ${driver.fullName} per musim.`
                    : `${driver.fullName}'s season-by-season points and championship finish.`,
                measures:
                  locale === "id"
                    ? "Total poin yang diraih (batang) dan posisi akhir klasemen pembalap (garis) di setiap musim."
                    : "Total points scored (bars) alongside final championship standing (line) for each season.",
                howToRead:
                  locale === "id"
                    ? "Perhatikan bahwa sistem poin F1 berubah antar-era, jadi bandingkan posisi klasemen (P1 tertinggi) untuk melihat performa lintas era."
                    : "Note that F1 points systems changed across eras — compare championship position (P1 at top) across decades.",
                finding:
                  seasonsAsc.length > 0
                    ? locale === "id"
                      ? `Mencakup ${seasonsAsc.length} musim dari ${seasonsAsc[0]!.seasonYear} sampai ${seasonsAsc[seasonsAsc.length - 1]!.seasonYear}.`
                      : `Covers ${seasonsAsc.length} seasons from ${seasonsAsc[0]!.seasonYear} to ${seasonsAsc[seasonsAsc.length - 1]!.seasonYear}.`
                    : null,
                emptyNote:
                  locale === "id"
                    ? "Data riwayat musim belum tersedia."
                    : "Career season history unavailable.",
              }}
            />
          ) : (
            <div className="flex h-[260px] items-center justify-center font-mono text-xs text-zinc-500">
              {t("dossier.trajectory.empty", locale)}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Circuit Mastery Sortable Table */}
      <Card>
        <CardHeader>
          <div className="space-y-0.5">
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-red-400" />
              {t("dossier.circuits.title", locale)}
            </CardTitle>
            <CardDescription>
              {t("dossier.circuits.desc", locale)}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="mono" className="text-xs">
              <Flag className="h-3 w-3 text-zinc-400" />
              {t("dossier.circuits.count", locale, { n: dossier.circuitStats.length })}
              {circuitsWonCount > 0 ? t("dossier.circuits.won", locale, { n: circuitsWonCount }) : ""}
            </Badge>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={circuitFilter}
                onChange={(e) => setCircuitFilter(e.target.value)}
                placeholder={t("dossier.circuits.filter", locale)}
                aria-label={t("dossier.circuits.filterAria", locale)}
                className="min-h-10 w-44 rounded-lg border border-white/10 bg-surface-raised pl-8 pr-2.5 text-base text-zinc-200 placeholder:text-zinc-500 focus:border-red-500/45 focus:outline-none sm:h-8 sm:min-h-0 sm:text-xs"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent>
          <DataTable
            data={filteredCircuits}
            columns={circuitColumns}
            initialSorting={[{ id: "totalPoints", desc: true }]}
            compact
            onRowClick={handleCircuitRowClick}
            emptyMessage={
              circuitFilter
                ? t("dossier.circuits.noMatch", locale, { q: circuitFilter })
                : t("dossier.circuits.none", locale)
            }
          />
          {!circuitFilter.trim() && dossier.circuitStats.length > CIRCUITS_COLLAPSED && (
            <div className="mt-3 flex justify-center">
              <Button variant="secondary" size="sm" onClick={() => setShowAllCircuits((v) => !v)} aria-expanded={showAllCircuits}>
                {showAllCircuits
                  ? t("dossier.circuits.showTop", locale, { n: CIRCUITS_COLLAPSED })
                  : t("dossier.circuits.showAll", locale, { n: dossier.circuitStats.length })}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default DriverDossierPage;
