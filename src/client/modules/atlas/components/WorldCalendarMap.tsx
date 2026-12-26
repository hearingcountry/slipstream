import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Crosshair,
  Globe2,
  Loader2,
  Minus,
  Plane,
  Plus,
  RotateCcw,
} from "@/components/ui/icons";
import type { CircuitAtlasEntry, CircuitAtlasResponse } from "@shared/types";
import { hasLapData, normalizeHexColor } from "@shared/f1-constants";
import {
  echarts,
  SLIPSTREAM_ECHARTS_THEME,
  type ECharts,
  type EChartsOption,
} from "@/lib/echarts";
import { useIsMobile, usePrefersReducedMotion } from "@/hooks/useViewport";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { formatNumber, t } from "@/lib/i18n";
import { cn, formatDateShort } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import {
  CONTRACT_STATUS_META,
  PRIMARY_CONTRACT_STATUSES,
  contractStatusShortLabel,
  escapeHtml,
  formatAltitude,
  formatCountryLabel,
  formatShortGpLabel,
  formatWholeNumber,
  getContractStatusKey,
  getContractStatusMeta,
  hexToRgba,
  type MapColorMode,
} from "./atlas-utils";

const WORLD_MAP_NAME = "slipstream-world";

let worldMapRegistrationPromise: Promise<void> | null = null;

async function ensureWorldMapRegistered(): Promise<void> {
  if (echarts.getMap(WORLD_MAP_NAME)) return;
  if (!worldMapRegistrationPromise) {
    worldMapRegistrationPromise = (async () => {
      const [atlasModule, topojson] = await Promise.all([
        import("world-atlas/countries-110m.json"),
        import("topojson-client"),
      ]);

      type TopoFeatureFn = typeof topojson.feature;
      type TopoTopology = Parameters<TopoFeatureFn>[0];
      type TopoObject = Parameters<TopoFeatureFn>[1];

      const rawTopology = (
        "default" in atlasModule ? atlasModule.default : atlasModule
      ) as unknown as TopoTopology & {
        objects: { countries: TopoObject };
      };

      const rawCountries = topojson.feature(
        rawTopology,
        rawTopology.objects.countries,
      ) as unknown as GeoJSON.FeatureCollection;

      const filteredFeatures = rawCountries.features.filter((f) => {
        const idStr = f.id != null ? String(f.id) : "";
        const props = (f.properties ?? {}) as { name?: string };
        const nameStr = typeof props.name === "string" ? props.name : "";
        return idStr !== "010" && nameStr.toLowerCase() !== "antarctica";
      });

      const worldGeoJson: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: filteredFeatures,
      };

      echarts.registerMap(
        WORLD_MAP_NAME,
        worldGeoJson as unknown as Parameters<typeof echarts.registerMap>[1],
      );
    })().catch((err) => {
      worldMapRegistrationPromise = null;
      throw err;
    });
  }
  return worldMapRegistrationPromise;
}

export interface WorldCalendarMapProps {
  seasonYear: number;
  circuits: CircuitAtlasEntry[];
  legs: CircuitAtlasResponse["legs"];
  selectedRound: number | null;
  onSelectRound: (round: number) => void;
  colorMode: MapColorMode;
  onColorModeChange: (mode: MapColorMode) => void;
}

interface PinDatum {
  name: string;
  value: [number, number, number]; // [lon, lat, round]
  circuitId: string;
  round: number;
  entry: CircuitAtlasEntry;
  pinColor: string;
  symbolSize: number;
  itemStyle: {
    color: string;
    borderColor: string;
    borderWidth: number;
    shadowBlur: number;
    shadowColor: string;
  };
}

interface LegDatum {
  coords: [[number, number], [number, number]];
  fromRound: number;
  toRound: number;
  fromName: string;
  toName: string;
  distanceKm: number;
}

const DEFAULT_CENTER: [number, number] = [14, 21];

export function WorldCalendarMap({
  seasonYear,
  circuits,
  legs,
  selectedRound,
  onSelectRound,
  colorMode,
  onColorModeChange,
}: WorldCalendarMapProps) {
  const isMobile = useIsMobile();
  const reducedMotion = usePrefersReducedMotion();
  const locale = useSlipstreamStore((s) => s.language);
  // The tooltip text is built on hover, so it reads the language from a ref and the chart keeps its zoom when the language changes.
  const localeRef = useRef(locale);
  localeRef.current = locale;

  const [showFlightArcs, setShowFlightArcs] = useState(true);
  const [mapReady, setMapReady] = useState(() => Boolean(echarts.getMap(WORLD_MAP_NAME)));
  const [mapError, setMapError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const onSelectRoundRef = useRef(onSelectRound);
  onSelectRoundRef.current = onSelectRound;

  const defaultZoom = isMobile ? 1.15 : 1.2;

  // 1. Dynamically load & register world-atlas TopoJSON once
  useEffect(() => {
    if (mapReady) return;
    let cancelled = false;
    ensureWorldMapRegistered()
      .then(() => {
        if (!cancelled) {
          setMapReady(true);
          setMapError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setMapError(err instanceof Error ? err.message : t("atlas.map.loadFailed", localeRef.current));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mapReady]);

  const selectedEntry = useMemo(
    () => circuits.find((c) => c.round === selectedRound) ?? circuits[0] ?? null,
    [circuits, selectedRound],
  );

  const geoCircuits = useMemo(
    () =>
      circuits.filter(
        (c) =>
          c.latitude != null &&
          c.longitude != null &&
          Number.isFinite(c.latitude) &&
          Number.isFinite(c.longitude),
      ),
    [circuits],
  );

  const hasUnlistedContract = useMemo(
    () => circuits.some((c) => c.contract == null),
    [circuits],
  );

  const winnerLegendItems = useMemo(() => {
    const seen = new Map<string, { color: string; label: string; count: number }>();
    let upcomingCount = 0;
    for (const c of circuits) {
      if (!c.winnerDriverCode) {
        upcomingCount += 1;
        continue;
      }
      const color = normalizeHexColor(c.winnerTeamColor, "#94A3B8").toUpperCase();
      const existing = seen.get(color);
      if (existing) {
        existing.count += 1;
        if (!existing.label.includes(c.winnerDriverCode)) {
          existing.label = `${existing.label}/${c.winnerDriverCode}`;
        }
      } else {
        seen.set(color, { color, label: c.winnerDriverCode, count: 1 });
      }
    }
    const sorted = Array.from(seen.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    return { items: sorted, upcomingCount };
  }, [circuits]);

  // 2. Initialize ECharts instance once map geometry is registered
  useEffect(() => {
    if (!mapReady) return;
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el, SLIPSTREAM_ECHARTS_THEME, { renderer: "canvas" });
    chartRef.current = chart;

    // Set base geo + tooltip configuration once so series updates preserve user pan/zoom
    const baseOption: EChartsOption = {
      animationDuration: reducedMotion ? 0 : 450,
      animationDurationUpdate: reducedMotion ? 0 : 320,
      tooltip: {
        trigger: "item",
        confine: true,
        backgroundColor: "rgba(10, 13, 20, 0.96)",
        borderColor: "rgba(255, 255, 255, 0.14)",
        borderWidth: 1,
        padding: [9, 12],
        textStyle: { color: "#e6e8ec", fontSize: 11 },
        formatter: (params: unknown) => {
          const p = params as {
            seriesId?: string;
            data?: PinDatum | LegDatum;
          };
          if (!p?.data) return "";
          const locale = localeRef.current;

          // Flight arc tooltip
          if (p.seriesId === "flight-arcs-base" || p.seriesId === "flight-arcs-active") {
            const leg = p.data as LegDatum;
            const rFrom = `R${String(leg.fromRound).padStart(2, "0")}`;
            const rTo = `R${String(leg.toRound).padStart(2, "0")}`;
            return [
              `<div style="min-width:170px">`,
              `<div style="font-family:'Chakra Petch',sans-serif;font-size:10px;color:#38bdf8;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:3px">${escapeHtml(t("atlas.map.tip.leg", locale, { from: rFrom, to: rTo }))}</div>`,
              `<div style="font-weight:600;color:#fff;font-size:12px">${escapeHtml(formatShortGpLabel(leg.fromName))} → ${escapeHtml(formatShortGpLabel(leg.toName))}</div>`,
              `<div style="margin-top:4px;font-family:'Chakra Petch',sans-serif;font-size:11px;color:#cbd5e1">${formatWholeNumber(leg.distanceKm, locale)} km</div>`,
              `</div>`,
            ].join("");
          }

          // Circuit pin tooltip
          const pin = p.data as PinDatum;
          if (!pin.entry) return "";
          const c = pin.entry;
          const rTag = `R${String(c.round).padStart(2, "0")}`;
          const contractMeta = getContractStatusMeta(c.contract);
          const location = [c.placeName, formatCountryLabel(c.countryId, locale)]
            .filter(Boolean)
            .join(", ");
          const winnerLine = c.winnerDriverCode
            ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:3px"><span style="color:#8b93a7">${escapeHtml(t("atlas.map.tip.winner", locale))}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:700;color:#fff"><span style="display:inline-block;width:7px;height:7px;border-radius:99px;background:${escapeHtml(normalizeHexColor(c.winnerTeamColor))};margin-right:5px"></span>${escapeHtml(c.winnerDriverCode)}</span></div>`
            : `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:3px"><span style="color:#8b93a7">${escapeHtml(t("atlas.map.tip.status", locale))}</span><span style="font-family:'Chakra Petch',sans-serif;color:#94a3b8">${escapeHtml(t("atlas.map.tip.scheduled", locale))}</span></div>`;

          const contractLine = c.contract
            ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:3px"><span style="color:#8b93a7">${escapeHtml(t("atlas.map.tip.contract", locale))}</span><span style="font-family:'Chakra Petch',sans-serif;font-weight:600;color:${contractMeta.color}">${escapeHtml(contractStatusShortLabel(contractMeta.key, locale))}${c.contract.expiry ? ` · ${c.contract.expiry}` : ""}</span></div>`
            : "";

          const specsLine =
            c.lengthKm != null || c.altitudeM != null
              ? `<div style="margin-top:5px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.08);display:flex;gap:10px;font-family:'Chakra Petch',sans-serif;font-size:10px;color:#94a3b8">${
                  c.lengthKm != null ? `<span>${formatNumber(c.lengthKm, 3, locale)} km</span>` : ""
                }${c.altitudeM != null ? `<span>${escapeHtml(t("atlas.map.tip.alt", locale, { value: formatAltitude(c.altitudeM, locale) }))}</span>` : ""}</div>`
              : "";

          return [
            `<div style="min-width:190px;max-width:255px">`,
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:2px">`,
            `<span style="font-family:'Chakra Petch',sans-serif;font-size:10px;font-weight:700;color:#fca5a5">${rTag} · ${escapeHtml(formatDateShort(c.date, locale))}</span>`,
            c.hasSprint
              ? `<span style="font-family:'Chakra Petch',sans-serif;font-size:9px;color:#fcd34d;background:rgba(245,158,11,0.16);border:1px solid rgba(245,158,11,0.35);border-radius:4px;padding:0 4px">${escapeHtml(t("atlas.map.tip.sprint", locale))}</span>`
              : "",
            `</div>`,
            `<div style="font-weight:700;font-size:12px;color:#fff;line-height:1.25">${escapeHtml(c.name)}</div>`,
            location
              ? `<div style="font-size:10px;color:#94a3b8;margin-top:1px">${escapeHtml(location)}</div>`
              : "",
            `<div style="margin-top:5px;font-size:11px">`,
            winnerLine,
            contractLine,
            `</div>`,
            specsLine,
            `<div style="margin-top:5px;font-size:9px;color:#64748b;text-transform:uppercase;letter-spacing:0.06em">${escapeHtml(t("atlas.map.tip.open", locale))}</div>`,
            `</div>`,
          ].join("");
        },
      },
      geo: {
        map: WORLD_MAP_NAME,
        roam: true,
        scaleLimit: { min: 1, max: 6 },
        zoom: defaultZoom,
        center: DEFAULT_CENTER,
        layoutCenter: ["50%", "52%"],
        layoutSize: isMobile ? "118%" : "104%",
        itemStyle: {
          areaColor: "#121621",
          borderColor: "rgba(255,255,255,0.09)",
          borderWidth: 0.75,
        },
        emphasis: {
          label: { show: false },
          itemStyle: {
            areaColor: "#1a2030",
            borderColor: "rgba(255,255,255,0.18)",
          },
        },
        select: {
          disabled: true,
        },
      },
      series: [],
    };

    chart.setOption(baseOption, { notMerge: true });

    const handleClick = (params: unknown) => {
      const p = params as {
        seriesId?: string;
        data?: { round?: number; toRound?: number };
      };
      if (
        (p.seriesId === "circuit-pins" || p.seriesId === "selected-circuit") &&
        typeof p.data?.round === "number"
      ) {
        onSelectRoundRef.current(p.data.round);
      } else if (
        (p.seriesId === "flight-arcs-base" || p.seriesId === "flight-arcs-active") &&
        typeof p.data?.toRound === "number"
      ) {
        onSelectRoundRef.current(p.data.toRound);
      }
    };

    chart.on("click", handleClick);

    let rafId = 0;
    const observer = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        chart.resize();
      });
    });
    observer.observe(el);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      chart.off("click", handleClick);
      chart.dispose();
      chartRef.current = null;
    };
  }, [mapReady, defaultZoom, isMobile, reducedMotion]);

  // 3. Build & update dynamic series without disrupting zoom/pan
  const seriesOption = useMemo(() => {
    const activeRound = selectedEntry?.round ?? null;

    const regularPins: PinDatum[] = [];
    const selectedPins: PinDatum[] = [];

    for (const c of geoCircuits) {
      const lon = c.longitude as number;
      const lat = c.latitude as number;
      const contractKey = getContractStatusKey(c.contract);
      const pinColor =
        colorMode === "contract"
          ? CONTRACT_STATUS_META[contractKey].color
          : c.winnerDriverCode
            ? normalizeHexColor(c.winnerTeamColor, "#94A3B8")
            : "#52525B";

      const isSelected = c.round === activeRound;
      const isHighlightStatus =
        colorMode === "contract" && (contractKey === "New" || contractKey === "Final Year");

      const datum: PinDatum = {
        name: c.name,
        value: [lon, lat, c.round],
        circuitId: c.circuitId,
        round: c.round,
        entry: c,
        pinColor,
        symbolSize: isSelected
          ? isMobile
            ? 14
            : 13
          : isHighlightStatus
            ? isMobile
              ? 12
              : 11.5
            : isMobile
              ? 10.5
              : 9.5,
        itemStyle: isSelected
          ? {
              color: "#E10600",
              borderColor: "#FFFFFF",
              borderWidth: 2,
              shadowBlur: 18,
              shadowColor: "rgba(225, 6, 0, 0.85)",
            }
          : {
              color: pinColor,
              borderColor: "#08090c",
              borderWidth: 1.7,
              shadowBlur: 10,
              shadowColor: hexToRgba(pinColor, 0.55),
            },
      };

      if (isSelected) {
        selectedPins.push(datum);
      } else {
        regularPins.push(datum);
      }
    }

    const baseLegs: LegDatum[] = [];
    const activeLegs: LegDatum[] = [];

    if (showFlightArcs && legs.length > 0) {
      for (const leg of legs) {
        if (
          !Array.isArray(leg.fromCoords) ||
          !Array.isArray(leg.toCoords) ||
          !Number.isFinite(leg.fromCoords[0]) ||
          !Number.isFinite(leg.fromCoords[1]) ||
          !Number.isFinite(leg.toCoords[0]) ||
          !Number.isFinite(leg.toCoords[1])
        ) {
          continue;
        }
        const datum: LegDatum = {
          coords: [leg.fromCoords, leg.toCoords],
          fromRound: leg.fromRound,
          toRound: leg.toRound,
          fromName: leg.fromName,
          toName: leg.toName,
          distanceKm: leg.distanceKm,
        };
        if (
          activeRound != null &&
          (leg.fromRound === activeRound || leg.toRound === activeRound)
        ) {
          activeLegs.push(datum);
        } else {
          baseLegs.push(datum);
        }
      }
    }

    const nextSeries: Array<Record<string, unknown>> = [];

    if (showFlightArcs && baseLegs.length > 0) {
      nextSeries.push({
        id: "flight-arcs-base",
        name: t("atlas.map.series.arcs", locale),
        type: "lines",
        coordinateSystem: "geo",
        zlevel: 1,
        effect: {
          show: !reducedMotion,
          period: 5,
          trailLength: 0.25,
          symbol: "circle",
          symbolSize: 3,
          color: "#38BDF8",
        },
        lineStyle: {
          color: "#38BDF8",
          width: 1.05,
          opacity: 0.26,
          curveness: 0.22,
        },
        emphasis: {
          lineStyle: {
            width: 2.2,
            opacity: 0.85,
            color: "#7DD3FC",
          },
        },
        data: baseLegs,
      });
    }

    if (showFlightArcs && activeLegs.length > 0) {
      nextSeries.push({
        id: "flight-arcs-active",
        name: t("atlas.map.series.activeArcs", locale),
        type: "lines",
        coordinateSystem: "geo",
        zlevel: 2,
        effect: {
          show: !reducedMotion,
          period: 4,
          trailLength: 0.3,
          symbol: "circle",
          symbolSize: 3.8,
          color: "#FCA5A5",
        },
        lineStyle: {
          color: "#E10600",
          width: 1.85,
          opacity: 0.65,
          curveness: 0.22,
        },
        emphasis: {
          lineStyle: {
            width: 2.6,
            opacity: 0.95,
          },
        },
        data: activeLegs,
      });
    }

    nextSeries.push({
      id: "circuit-pins",
      name: t("atlas.map.series.circuits", locale),
      type: "scatter",
      coordinateSystem: "geo",
      zlevel: 3,
      cursor: "pointer",
      data: regularPins,
      emphasis: {
        scale: 1.5,
        label: {
          show: true,
          position: "top",
          distance: 7,
          formatter: (params: unknown) => {
            const p = params as { data?: PinDatum };
            if (!p?.data?.entry) return "";
            const r = `R${String(p.data.round).padStart(2, "0")}`;
            return `${r} · ${formatShortGpLabel(p.data.entry.shortName)}`;
          },
          color: "#f8fafc",
          backgroundColor: "rgba(8, 9, 12, 0.92)",
          borderColor: "rgba(255, 255, 255, 0.2)",
          borderWidth: 1,
          borderRadius: 4,
          padding: [2, 6],
          fontFamily: '"Chakra Petch", sans-serif',
          fontSize: 10,
          fontWeight: 600,
        },
      },
    });

    nextSeries.push({
      id: "selected-circuit",
      name: t("atlas.map.series.selected", locale),
      type: "effectScatter",
      coordinateSystem: "geo",
      zlevel: 4,
      cursor: "pointer",
      showEffectOn: "render",
      rippleEffect: {
        brushType: "stroke",
        scale: reducedMotion ? 1 : 4.4,
        period: 2.8,
        number: 3,
      },
      label: {
        show: true,
        position: "top",
        distance: 9,
        formatter: (params: unknown) => {
          const p = params as { data?: PinDatum };
          if (!p?.data?.entry) return "";
          const r = `R${String(p.data.round).padStart(2, "0")}`;
          const label = p.data.entry.placeName || formatShortGpLabel(p.data.entry.shortName);
          return `${r} · ${label}`;
        },
        color: "#ffffff",
        backgroundColor: "rgba(8, 9, 12, 0.92)",
        borderColor: "rgba(225, 6, 0, 0.65)",
        borderWidth: 1,
        borderRadius: 5,
        padding: [3, 7],
        fontFamily: '"Chakra Petch", sans-serif',
        fontSize: 10,
        fontWeight: 700,
      },
      data: selectedPins,
    });

    return nextSeries;
  }, [geoCircuits, legs, selectedEntry, colorMode, showFlightArcs, reducedMotion, isMobile, locale]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !mapReady) return;
    chart.setOption({ series: seriesOption }, { replaceMerge: ["series"], lazyUpdate: true });
  }, [seriesOption, mapReady]);

  // Tactical zoom controls
  const adjustZoom = useCallback((factor: number) => {
    const chart = chartRef.current;
    if (!chart) return;
    const currentOpt = chart.getOption() as { geo?: Array<{ zoom?: number }> };
    const currentZoom = currentOpt.geo?.[0]?.zoom ?? defaultZoom;
    const nextZoom = Math.max(1, Math.min(6, Number((currentZoom * factor).toFixed(2))));
    chart.setOption({ geo: { zoom: nextZoom } });
  }, [defaultZoom]);

  const handleResetView = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setOption({
      geo: {
        zoom: defaultZoom,
        center: DEFAULT_CENTER,
      },
    });
  }, [defaultZoom]);

  const handleFocusSelected = useCallback(() => {
    const chart = chartRef.current;
    if (
      !chart ||
      !selectedEntry ||
      selectedEntry.longitude == null ||
      selectedEntry.latitude == null
    ) {
      return;
    }
    chart.setOption({
      geo: {
        center: [selectedEntry.longitude, selectedEntry.latitude],
        zoom: 2.8,
      },
    });
  }, [selectedEntry]);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="items-center">
        <div className="min-w-0 space-y-0.5">
          <CardTitle className="flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-red-400" />
            <span>{t("atlas.map.title", locale, { year: seasonYear })}</span>
          </CardTitle>
          <CardDescription className="max-sm:hidden">
            {t("atlas.map.desc", locale, {
              extra: hasLapData(seasonYear) ? t("atlas.map.descExtra", locale) : "",
              lines: t(hasLapData(seasonYear) ? "atlas.map.linesFlights" : "atlas.map.linesJoin", locale),
            })}
          </CardDescription>
        </div>

        {/* Tactical Map Controls */}
        <div className="hidden flex-wrap items-center gap-2.5 sm:flex">
          {/* Color Mode Segmented Toggle */}
          {hasLapData(seasonYear) && <div
            role="group"
            aria-label={t("atlas.map.colorMode", locale)}
            className="inline-flex items-center rounded-lg border border-white/[0.09] bg-surface-sunken p-0.5"
          >
            <button
              type="button"
              onClick={() => onColorModeChange("contract")}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
                colorMode === "contract"
                  ? "bg-white/[0.11] text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200",
              )}
            >
              {t("atlas.map.contractStatus", locale)}
            </button>
            <button
              type="button"
              onClick={() => onColorModeChange("winner")}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
                colorMode === "winner"
                  ? "bg-white/[0.11] text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200",
              )}
            >
              {t("atlas.map.winnerTeam", locale)}
            </button>
          </div>}

          {/* Flight Arcs Switch */}
          <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-surface-sunken px-2.5 py-1">
            <Plane className="h-3 w-3 text-sky-400" />
            <Switch
              checked={showFlightArcs}
              onCheckedChange={setShowFlightArcs}
              label={t("atlas.map.flightArcs", locale)}
              className="text-xs"
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <div className="relative h-[360px] sm:h-[450px] lg:h-[510px] w-full overflow-hidden bg-surface-sunken">
          {/* Subtle Pit-Wall Ocean Radar Grid */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "radial-gradient(circle at 50% 48%, rgba(56, 189, 248, 0.06), transparent 65%), linear-gradient(to right, rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.02) 1px, transparent 1px)",
              backgroundSize: "100% 100%, 40px 40px, 40px 40px",
            }}
            aria-hidden="true"
          />

          {/* ECharts Map Canvas */}
          <div ref={containerRef} className="relative z-10 h-full w-full" />

          {/* Loading Overlay while world-atlas dynamically resolves */}
          {!mapReady && !mapError && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-surface-sunken/90">
              <Loader2 className="h-5 w-5 animate-spin text-red-400" />
              <span className="font-mono text-xs text-zinc-400">
                {t("atlas.map.loading", locale)}
              </span>
            </div>
          )}

          {/* Error Overlay */}
          {mapError && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-surface-sunken/95 p-6 text-center">
              <p className="text-xs font-medium text-red-300">
                {t("atlas.map.renderFailed", locale)}
              </p>
              <p className="font-mono text-xs text-zinc-500">{mapError}</p>
            </div>
          )}

          {/* Top-Right Floating Map Zoom / Focus / Reset Controls */}
          <div className="absolute right-3 top-3 z-20 flex flex-col gap-1.5">
            <div className="flex flex-col overflow-hidden rounded-lg border border-white/12 bg-[#0b0e15]/90 backdrop-blur-md shadow-lg shadow-black/50">
              <button
                type="button"
                onClick={() => adjustZoom(1.45)}
                title={t("atlas.map.zoomIn", locale)}
                aria-label={t("atlas.map.zoomIn", locale)}
                className="flex h-8 w-8 items-center justify-center border-b border-white/[0.08] text-zinc-300 transition hover:bg-white/[0.08] hover:text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => adjustZoom(0.68)}
                title={t("atlas.map.zoomOut", locale)}
                aria-label={t("atlas.map.zoomOut", locale)}
                className="flex h-8 w-8 items-center justify-center border-b border-white/[0.08] text-zinc-300 transition hover:bg-white/[0.08] hover:text-white cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleFocusSelected}
                disabled={!selectedEntry || selectedEntry.latitude == null}
                title={t("atlas.map.focus", locale)}
                aria-label={t("atlas.map.focus", locale)}
                className="flex h-8 w-8 items-center justify-center border-b border-white/[0.08] text-zinc-300 transition hover:bg-white/[0.08] hover:text-red-400 disabled:opacity-35 cursor-pointer"
              >
                <Crosshair className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                title={t("atlas.map.reset", locale)}
                aria-label={t("atlas.map.reset", locale)}
                className="flex h-8 w-8 items-center justify-center text-zinc-300 transition hover:bg-white/[0.08] hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Bottom-Left Floating Color Legend Overlay */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 max-w-[calc(100%-24px)]">
            <div className="pointer-events-auto inline-flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-white/10 bg-surface-sunken/88 px-3 py-2 text-xs backdrop-blur-md shadow-lg shadow-black/50">
              {colorMode === "contract" ? (
                <>
                  {PRIMARY_CONTRACT_STATUSES.map((statusKey) => {
                    const meta = CONTRACT_STATUS_META[statusKey];
                    return (
                      <span
                        key={statusKey}
                        className="inline-flex items-center gap-1.5 font-medium text-zinc-300"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: meta.color,
                            boxShadow: `0 0 6px ${hexToRgba(meta.color, 0.7)}`,
                          }}
                        />
                        {contractStatusShortLabel(statusKey, locale)}
                      </span>
                    );
                  })}
                  {hasUnlistedContract && (
                    <span className="inline-flex items-center gap-1.5 font-medium text-zinc-400">
                      <span className="h-2 w-2 rounded-full bg-[#64748B]" />
                      {t("atlas.map.historical", locale)}
                    </span>
                  )}
                </>
              ) : (
                <>
                  {winnerLegendItems.items.map((item) => (
                    <span
                      key={item.color}
                      className="inline-flex items-center gap-1.5 font-mono text-zinc-300"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{
                          backgroundColor: item.color,
                          boxShadow: `0 0 6px ${hexToRgba(item.color, 0.65)}`,
                        }}
                      />
                      <span>{item.label}</span>
                      <span className="text-zinc-500">({item.count})</span>
                    </span>
                  ))}
                  {winnerLegendItems.upcomingCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 font-medium text-zinc-400">
                      <span className="h-2 w-2 rounded-full bg-[#52525B]" />
                      {t("atlas.map.scheduledCount", locale, { n: winnerLegendItems.upcomingCount })}
                    </span>
                  )}
                </>
              )}

              <span className="hidden h-3 w-px bg-white/12 sm:inline-block" />

              <span className="inline-flex items-center gap-1.5 font-medium text-red-200">
                <span className="relative flex h-2.5 w-2.5 items-center justify-center">
                  <span
                    className={cn(
                      "absolute inline-flex h-full w-full rounded-full bg-brand/55",
                      !reducedMotion && "animate-ping",
                    )}
                  />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-brand ring-1 ring-white" />
                </span>
                {t("atlas.map.selected", locale)}
              </span>
            </div>
          </div>

          {/* Bottom-Right Subtle Interaction Hint */}
          <div className="pointer-events-none absolute bottom-3 right-3 z-20 hidden rounded-md border border-white/[0.07] bg-surface-sunken/80 px-2 py-1 text-xs text-zinc-500 backdrop-blur-sm xl:block">
            {t("atlas.map.hint", locale, { n: geoCircuits.length })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
