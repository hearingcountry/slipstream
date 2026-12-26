import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TiCornersRaw } from "@shared/types";
import {
  computeStraightModeDistanceRanges,
  sampleAlignedDriverAtDistance,
  sampleDriverAtTime,
  type AeroMode,
  type AlignedDriverTelemetry,
  type AlignedTelemetryBundle,
} from "@/lib/telemetry-math";
import {
  useSlipstreamStore,
  type TelemetrySyncMode,
} from "@/store/useSlipstreamStore";
import { usePrefersReducedMotion } from "@/hooks/useViewport";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatDelta } from "@/lib/utils";
import { formatNumber, t, type Locale } from "@/lib/i18n";

export interface HaloTelemetryHudProps {
  aligned: AlignedTelemetryBundle | null;
  year: number;
  corners?: TiCornersRaw | null;
  loading?: boolean;
}

interface DriverBaseline {
  slotId: string;
  displayCode: string;
  driverCode: string;
  seasonYear: number | null;
  aeroMode: AeroMode;
  peakSpeedKph: number;
  peakGear: number;
  maxRpm: number | null;
  peakCombinedG: number;
  finalDeltaSec: number;
  fullThrottlePct: number;
  brakingPct: number;
  drsActivePct: number;
}

interface CompareRowRefs {
  speed: HTMLSpanElement | null;
  gear: HTMLSpanElement | null;
  delta: HTMLSpanElement | null;
  thrBar: HTMLDivElement | null;
  brkBar: HTMLDivElement | null;
}

// 240-degree horseshoe speedometer arc centered at (46, 46), radius 36 (150deg -> 30deg CW)
const SPEED_ARC_PATH = "M 14.82 64 A 36 36 0 1 1 77.18 64";

// 15-LED FIA F1 steering wheel shift-light ramp: 5 emerald -> 5 crimson -> 5 purple/blue
const RPM_LEDS = Array.from({ length: 15 }, (_, idx) => ({
  idx,
  color: idx < 5 ? "#10b981" : idx < 10 ? "#ef4444" : "#8b5cf6",
  glow:
    idx < 5
      ? "0 0 6px rgba(16, 185, 129, 0.65)"
      : idx < 10
        ? "0 0 6px rgba(239, 68, 68, 0.65)"
        : "0 0 7px rgba(139, 92, 246, 0.78)",
}));

// Subtle outer scale tick angles (degrees in SVG coords: 150deg = 0%, 270deg = 50%, 390deg = 100%)
const GAUGE_TICKS = [0, 0.25, 0.5, 0.75, 1].map((t) => {
  const deg = 150 + t * 240;
  const rad = (deg * Math.PI) / 180;
  const rInner = 31.5;
  const rOuter = 35.5;
  return {
    t,
    x1: (46 + rInner * Math.cos(rad)).toFixed(2),
    y1: (46 + rInner * Math.sin(rad)).toFixed(2),
    x2: (46 + rOuter * Math.cos(rad)).toFixed(2),
    y2: (46 + rOuter * Math.sin(rad)).toFixed(2),
  };
});

const G_MAX_SCALE = 5;
const G_MAX_RADIUS_PX = 18;
const G_CLAMP_RADIUS_PX = 18.5;

/** A whole number: English keeps the browser's grouping ("12,034"), Indonesian has no thousands separator ("12034"). */
function wholeNumber(value: number, locale: Locale): string {
  const rounded = Math.round(value);
  return locale === "en" ? rounded.toLocaleString() : formatNumber(rounded, 0, locale);
}

function computeDriverBaseline(drv: AlignedDriverTelemetry): DriverBaseline {
  let peakGear = 0;
  for (let i = 0; i < drv.gear.length; i++) {
    if (drv.gear[i] > peakGear) peakGear = drv.gear[i];
  }

  let maxRpm = drv.stats.maxRpm;
  if (maxRpm == null || maxRpm <= 0) {
    let scannedRpm = 0;
    for (let i = 0; i < drv.rpm.length; i++) {
      if (drv.rpm[i] > scannedRpm) scannedRpm = drv.rpm[i];
    }
    maxRpm = scannedRpm > 0 ? scannedRpm : null;
  }

  let peakCombinedG = 0;
  if (drv.hasAcceleration) {
    for (let i = 0; i < drv.accX.length; i++) {
      const comb = Math.hypot(drv.accY[i], drv.accX[i]);
      if (Number.isFinite(comb) && comb < 9.5 && comb > peakCombinedG) {
        peakCombinedG = comb;
      }
    }
    if (peakCombinedG <= 0) {
      peakCombinedG = Math.max(
        drv.stats.peakLatG ?? 0,
        drv.stats.peakBrakeG ?? 0,
        drv.stats.peakAccelG ?? 0,
      );
    }
  }

  const finalDeltaSec = drv.isReference
    ? 0
    : (drv.delta[drv.delta.length - 1] ?? 0);

  return {
    slotId: drv.slotId,
    displayCode: drv.displayCode,
    driverCode: drv.driverCode,
    seasonYear: drv.seasonYear,
    aeroMode: drv.aeroMode,
    peakSpeedKph: drv.stats.maxSpeedKph,
    peakGear,
    maxRpm,
    peakCombinedG,
    finalDeltaSec,
    fullThrottlePct: drv.stats.fullThrottlePct,
    brakingPct: drv.stats.brakingPct,
    drsActivePct: drv.stats.drsActivePct,
  };
}

export const HaloTelemetryHud = memo(function HaloTelemetryHud({
  aligned,
  year,
  corners = null,
  loading = false,
}: HaloTelemetryHudProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const prefersReducedMotion = usePrefersReducedMotion();
  const prefersReducedMotionRef = useRef(prefersReducedMotion);
  prefersReducedMotionRef.current = prefersReducedMotion;

  const drivers = aligned?.drivers ?? [];

  // Optional primary driver focus switcher keyed by slotId (defaults to REF driver[0])
  const [focusedSlotId, setFocusedSlotId] = useState<string | null>(null);

  const focusIndex = useMemo(() => {
    if (drivers.length === 0) return 0;
    if (!focusedSlotId) return 0;
    const found = drivers.findIndex((d) => d.slotId === focusedSlotId);
    return found >= 0 ? found : 0;
  }, [drivers, focusedSlotId]);

  const focusDriver = drivers[focusIndex] ?? null;

  // Precompute lap peak baselines so idle state (hoverDistance == null) is instant & grounded
  const baselines = useMemo(
    () => drivers.map(computeDriverBaseline),
    [drivers],
  );
  const focusBaseline = baselines[focusIndex] ?? null;

  const straightModeRanges = useMemo(
    () => computeStraightModeDistanceRanges(drivers[0], corners),
    [drivers, corners],
  );

  const gaugeMaxSpeed = useMemo(() => {
    let top = 340;
    for (const b of baselines) {
      if (b.peakSpeedKph > top) top = b.peakSpeedKph;
    }
    return Math.min(380, Math.max(350, Math.ceil((top + 10) / 10) * 10));
  }, [baselines]);

  const focusYear = focusDriver?.seasonYear ?? year;
  const aeroLabel =
    focusDriver?.aeroMode === "active-aero-zones" || focusYear >= 2026 ? "SM" : "DRS";
  const smZoneCount = straightModeRanges.length || (corners?.StraightModeStartX?.length ?? 0);
  const hasLongDisplayCode = drivers.some((d) => d.displayCode.length > 3);

  // Imperative DOM & SVG Refs (ZERO React re-renders at 60Hz!)
  const statusDotRef = useRef<HTMLSpanElement | null>(null);
  const statusTextRef = useRef<HTMLSpanElement | null>(null);
  const speedArcRef = useRef<SVGPathElement | null>(null);
  const speedArcGlowRef = useRef<SVGPathElement | null>(null);
  const speedTextRef = useRef<SVGTextElement | null>(null);
  const gearTextRef = useRef<SVGTextElement | null>(null);

  const ledBarRef = useRef<HTMLDivElement | null>(null);
  const ledRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const rpmTextRef = useRef<HTMLSpanElement | null>(null);

  const thrBarRef = useRef<HTMLDivElement | null>(null);
  const thrTextRef = useRef<HTMLSpanElement | null>(null);
  const brkBarRef = useRef<HTMLDivElement | null>(null);
  const brkTextRef = useRef<HTMLSpanElement | null>(null);

  const aeroPillRef = useRef<HTMLDivElement | null>(null);
  const aeroDotRef = useRef<HTMLSpanElement | null>(null);
  const aeroSubRef = useRef<HTMLSpanElement | null>(null);

  const gDotRef = useRef<HTMLSpanElement | null>(null);
  const gTextRef = useRef<HTMLSpanElement | null>(null);

  const compareRowRefs = useRef<Record<string, CompareRowRefs>>({});

  const setCompareRef = useCallback(
    <K extends keyof CompareRowRefs>(
      slotId: string,
      field: K,
      el: CompareRowRefs[K],
    ) => {
      if (!compareRowRefs.current[slotId]) {
        compareRowRefs.current[slotId] = {
          speed: null,
          gear: null,
          delta: null,
          thrBar: null,
          brkBar: null,
        };
      }
      compareRowRefs.current[slotId][field] = el;
    },
    [],
  );

  // Keep latest immutable data in refs for the 60Hz store listener
  const dataRef = useRef({
    aligned,
    focusIndex,
    baselines,
    gaugeMaxSpeed,
    straightModeRanges,
    smZoneCount,
  });
  dataRef.current = {
    aligned,
    focusIndex,
    baselines,
    gaugeMaxSpeed,
    straightModeRanges,
    smZoneCount,
  };

  useEffect(() => {
    if (!aligned || aligned.drivers.length === 0) return;

    const applyFrame = (
      hoverDistance: number | null,
      syncMode: TelemetrySyncMode,
    ) => {
      const {
        aligned: curAligned,
        focusIndex: fIdx,
        baselines: curBaselines,
        gaugeMaxSpeed: maxSpd,
        straightModeRanges: curSmRanges,
        smZoneCount: curSmCount,
      } = dataRef.current;

      if (!curAligned || curAligned.drivers.length === 0) return;
      const curDrivers = curAligned.drivers;
      const fDrv = curDrivers[fIdx] ?? curDrivers[0];
      const fBase = curBaselines[fIdx] ?? curBaselines[0];
      if (!fDrv || !fBase) return;

      const isLive = hoverDistance != null;

      // Helper: apply speedometer arc + speed + gear
      const applySpeedAndGear = (speedKph: number, gearVal: number) => {
        const pct = Math.max(0, Math.min(100, (speedKph / maxSpd) * 100));
        const dashOffset = (100 - pct).toFixed(2);
        const arcVisible = pct > 0.5 ? "1" : "0";
        if (speedArcRef.current) {
          speedArcRef.current.style.strokeDashoffset = dashOffset;
          speedArcRef.current.style.opacity = arcVisible;
        }
        if (speedArcGlowRef.current) {
          speedArcGlowRef.current.style.strokeDashoffset = dashOffset;
          speedArcGlowRef.current.style.opacity = pct > 0.5 ? "0.26" : "0";
        }
        if (speedTextRef.current) {
          speedTextRef.current.textContent = `${Math.round(speedKph)}`;
        }
        if (gearTextRef.current) {
          gearTextRef.current.textContent = gearVal > 0 ? String(gearVal) : "N";
        }
      };

      // Helper: apply 15-LED shift lights + RPM numeric text
      const applyRpm = (rpmVal: number, maxRpm: number | null, allowBlink: boolean) => {
        let litCount = 0;
        let shouldBlink = false;

        if (maxRpm != null && maxRpm > 0 && rpmVal > 0) {
          const floorRpm = maxRpm * 0.58;
          const ceilingRpm = maxRpm * 0.99;
          const norm = Math.max(
            0,
            Math.min(1, (rpmVal - floorRpm) / Math.max(ceilingRpm - floorRpm, 1)),
          );
          litCount = Math.round(norm * 15);
          shouldBlink =
            allowBlink &&
            !prefersReducedMotionRef.current &&
            rpmVal / maxRpm >= 0.94;
        }

        for (let i = 0; i < 15; i++) {
          const ledEl = ledRefs.current[i];
          if (!ledEl) continue;
          const on = i < litCount;
          ledEl.style.opacity = on ? "1" : "0.18";
          ledEl.style.boxShadow = on ? RPM_LEDS[i].glow : "none";
        }

        if (ledBarRef.current) {
          ledBarRef.current.classList.toggle("animate-pulse", shouldBlink);
          ledBarRef.current.style.animationDuration = shouldBlink ? "320ms" : "";
        }

        if (rpmTextRef.current) {
          rpmTextRef.current.textContent =
            maxRpm != null && maxRpm > 0 && rpmVal > 0
              ? wholeNumber(rpmVal, locale)
              : "—";
        }
      };

      // Helper: apply Active Aero / DRS pill styling
      const applyAeroPill = (active: boolean, subLabel: string) => {
        if (aeroPillRef.current) {
          aeroPillRef.current.style.borderColor = active
            ? "rgba(34, 211, 238, 0.85)"
            : "rgba(255, 255, 255, 0.08)";
          aeroPillRef.current.style.backgroundColor = active
            ? "rgba(34, 211, 238, 0.2)"
            : "rgba(18, 21, 31, 0.92)";
          aeroPillRef.current.style.color = active ? "#67e8f9" : "#9a9aa5";
          aeroPillRef.current.style.boxShadow = active
            ? "0 0 12px rgba(34, 211, 238, 0.42), inset 0 0 6px rgba(34, 211, 238, 0.2)"
            : "none";
        }
        if (aeroDotRef.current) {
          aeroDotRef.current.style.backgroundColor = active ? "#22D3EE" : "#3f3f46";
          aeroDotRef.current.style.boxShadow = active ? "0 0 6px #22D3EE" : "none";
        }
        if (aeroSubRef.current) {
          aeroSubRef.current.textContent = subLabel;
          aeroSubRef.current.style.color = active ? "#a5f3fc" : "#8b8b96";
        }
      };

      if (!isLive) {
        // IDLE / PEAK LAP BASELINE STATE (0px layout shift, always alive!)
        if (statusDotRef.current) {
          statusDotRef.current.style.backgroundColor = "#52525b";
          statusDotRef.current.style.boxShadow = "none";
        }
        if (statusTextRef.current) {
          statusTextRef.current.textContent = t("lab.hud.lapPeak", locale);
          statusTextRef.current.style.color = "#9a9aa5";
        }

        applySpeedAndGear(fBase.peakSpeedKph, fBase.peakGear);
        // Show peak RPM grounded (no blink while idle)
        applyRpm(fBase.maxRpm ?? 0, fBase.maxRpm, false);

        const thrRatio = Math.max(0, Math.min(1, fBase.fullThrottlePct / 100));
        if (thrBarRef.current) {
          thrBarRef.current.style.transform = `scaleY(${thrRatio.toFixed(4)})`;
        }
        if (thrTextRef.current) {
          thrTextRef.current.textContent = `${Math.round(fBase.fullThrottlePct)}%`;
          thrTextRef.current.style.color = "#6ee7b7";
        }

        const brkRatio = Math.max(0, Math.min(1, fBase.brakingPct / 100));
        if (brkBarRef.current) {
          brkBarRef.current.style.transform = `scaleY(${brkRatio.toFixed(4)})`;
        }
        if (brkTextRef.current) {
          brkTextRef.current.textContent = `${Math.round(fBase.brakingPct)}%`;
          brkTextRef.current.style.color = "#a8a8b3";
        }

        if (fDrv.aeroMode === "active-aero-zones") {
          applyAeroPill(false, curSmCount > 0 ? t("lab.hud.zn", locale, { n: curSmCount }) : t("lab.hud.zones", locale));
        } else {
          applyAeroPill(
            false,
            fBase.drsActivePct > 0 ? `${Math.round(fBase.drsActivePct)}%` : t("lab.hud.off", locale),
          );
        }

        if (gDotRef.current) {
          gDotRef.current.style.transform = "translate3d(0px, 0px, 0)";
        }
        if (gTextRef.current) {
          gTextRef.current.textContent =
            fBase.peakCombinedG > 0 ? `${formatNumber(fBase.peakCombinedG, 1, locale)}G` : `${formatNumber(0, 1, locale)}G`;
        }

        // Compare Mode Strip peak baseline
        for (let i = 0; i < curDrivers.length; i++) {
          const drv = curDrivers[i];
          const refs = compareRowRefs.current[drv.slotId];
          const base = curBaselines[i];
          if (!refs || !base || !drv) continue;

          if (refs.speed) refs.speed.textContent = `${Math.round(base.peakSpeedKph)}`;
          if (refs.gear) refs.gear.textContent = `G${base.peakGear || "N"}`;
          if (refs.delta) {
            if (drv.isReference) {
              refs.delta.textContent = t("lab.hud.ref", locale);
              refs.delta.style.color = "#9a9aa5";
            } else {
              refs.delta.textContent = formatDelta(base.finalDeltaSec, 3, locale);
              refs.delta.style.color =
                base.finalDeltaSec < -0.002
                  ? "#34d399"
                  : base.finalDeltaSec > 0.002
                    ? "#f87171"
                    : "#d4d4d8";
            }
          }
          if (refs.thrBar) {
            refs.thrBar.style.transform = `scaleX(${Math.max(0, Math.min(1, base.fullThrottlePct / 100)).toFixed(4)})`;
          }
          if (refs.brkBar) {
            refs.brkBar.style.transform = `scaleX(${Math.max(0, Math.min(1, base.brakingPct / 100)).toFixed(4)})`;
          }
        }
        return;
      }

      // LIVE 60FPS TELEMETRY FRAME
      const clampedDist = Math.max(0, Math.min(curAligned.maxDistance, hoverDistance));
      const refDriver = curDrivers[0];
      const refSample = sampleAlignedDriverAtDistance(refDriver, clampedDist);

      const sampledDrivers = curDrivers.map((drv, idx) =>
        idx === 0
          ? refSample
          : syncMode === "time"
            ? sampleDriverAtTime(drv, refSample.time)
            : sampleAlignedDriverAtDistance(drv, clampedDist),
      );

      const focusSample = sampledDrivers[fIdx] ?? refSample;

      if (statusDotRef.current) {
        statusDotRef.current.style.backgroundColor = "#e10600";
        statusDotRef.current.style.boxShadow = "0 0 6px rgba(225, 6, 0, 0.85)";
      }
      if (statusTextRef.current) {
        statusTextRef.current.textContent = `${wholeNumber(focusSample.distance, locale)}m`;
        statusTextRef.current.style.color = "#e4e4e7";
      }

      applySpeedAndGear(focusSample.speed, focusSample.gear);
      applyRpm(focusSample.rpm, fBase.maxRpm, true);

      const thrPct = Math.max(0, Math.min(100, focusSample.throttle));
      if (thrBarRef.current) {
        thrBarRef.current.style.transform = `scaleY(${(thrPct / 100).toFixed(4)})`;
      }
      if (thrTextRef.current) {
        thrTextRef.current.textContent = `${Math.round(thrPct)}%`;
        thrTextRef.current.style.color = thrPct >= 95 ? "#34d399" : "#d4d4d8";
      }

      const brakeOn = focusSample.brake > 0;
      if (brkBarRef.current) {
        brkBarRef.current.style.transform = brakeOn ? "scaleY(1)" : "scaleY(0)";
      }
      if (brkTextRef.current) {
        brkTextRef.current.textContent = brakeOn ? t("lab.hud.on", locale) : "0%";
        brkTextRef.current.style.color = brakeOn ? "#fca5a5" : "#9a9aa5";
      }

      if (fDrv.aeroMode === "active-aero-zones") {
        const inSm = curSmRanges.some(
          (z) => focusSample.distance >= z.dStart && focusSample.distance <= z.dEnd,
        );
        applyAeroPill(inSm, inSm ? t("lab.hud.zone", locale) : t("lab.hud.off", locale));
      } else {
        const aeroActive = focusSample.drs > 0;
        applyAeroPill(aeroActive, aeroActive ? t("lab.hud.open", locale) : t("lab.hud.off", locale));
      }

      if (fDrv.hasAcceleration) {
        const latG = Number.isFinite(focusSample.accY) ? focusSample.accY : 0;
        const lonG = Number.isFinite(focusSample.accX) ? focusSample.accX : 0;
        const pxPerG = G_MAX_RADIUS_PX / G_MAX_SCALE;
        const rawLatPx = latG * pxPerG;
        const rawLonPx = lonG * pxPerG;
        const mag = Math.hypot(rawLatPx, rawLonPx);
        const clampScale = mag > G_CLAMP_RADIUS_PX ? G_CLAMP_RADIUS_PX / mag : 1;
        const latPx = rawLatPx * clampScale;
        const lonPx = rawLonPx * clampScale;

        if (gDotRef.current) {
          gDotRef.current.style.transform = `translate3d(${latPx.toFixed(2)}px, ${(-lonPx).toFixed(2)}px, 0)`;
        }
        if (gTextRef.current) {
          gTextRef.current.textContent = `${formatNumber(Math.hypot(latG, lonG), 1, locale)}G`;
        }
      }

      // Live Compare Mode Strip (2–3 drivers side-by-side)
      for (let i = 0; i < curDrivers.length; i++) {
        const drv = curDrivers[i];
        const refs = compareRowRefs.current[drv.slotId];
        const sample = sampledDrivers[i];
        if (!refs || !drv || !sample) continue;

        if (refs.speed) refs.speed.textContent = `${Math.round(sample.speed)}`;
        if (refs.gear) refs.gear.textContent = `G${sample.gear || "N"}`;
        if (refs.delta) {
          if (drv.isReference) {
            refs.delta.textContent = t("lab.hud.ref", locale);
            refs.delta.style.color = "#9a9aa5";
          } else {
            refs.delta.textContent = formatDelta(sample.delta, 3, locale);
            refs.delta.style.color =
              sample.delta < -0.002
                ? "#34d399"
                : sample.delta > 0.002
                  ? "#f87171"
                  : "#d4d4d8";
          }
        }
        if (refs.thrBar) {
          const ratio = Math.max(0, Math.min(1, sample.throttle / 100));
          refs.thrBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
        }
        if (refs.brkBar) {
          refs.brkBar.style.transform = sample.brake > 0 ? "scaleX(1)" : "scaleX(0)";
        }
      }
    };

    const initial = useSlipstreamStore.getState();
    applyFrame(initial.hoverDistance, initial.telemetrySyncMode);

    const unsubscribe = useSlipstreamStore.subscribe((state, prev) => {
      if (
        state.hoverDistance === prev.hoverDistance &&
        state.telemetrySyncMode === prev.telemetrySyncMode
      ) {
        return;
      }
      applyFrame(state.hoverDistance, state.telemetrySyncMode);
    });

    return unsubscribe;
  }, [aligned, focusIndex, baselines, gaugeMaxSpeed, straightModeRanges, smZoneCount, prefersReducedMotion, locale]);

  if (loading && !aligned) {
    return (
      <Card className="overflow-hidden border-white/[0.08] bg-surface-raised p-2.5">
        <Skeleton className="h-[118px] w-full rounded-lg" />
      </Card>
    );
  }

  if (!aligned || !focusDriver || !focusBaseline) {
    return null;
  }

  return (
    <Card className="overflow-hidden border-white/[0.08] bg-surface-raised">
      {/* Compact Broadcast Header: Halo label + Driver Switcher Pills + Live/Peak Distance */}
      <div className="flex items-center justify-between gap-1.5 border-b border-white/[0.06] bg-surface-sunken px-2.5 py-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-xs font-bold text-zinc-500">
            {t("lab.hud.title", locale)}
          </span>

          <div className="inline-flex items-center gap-0.5 rounded border border-white/[0.07] bg-surface-raised p-0.5">
            {drivers.map((drv, idx) => {
              const active = idx === focusIndex;
              return (
                <button
                  key={`halo-drv-${drv.slotId}`}
                  type="button"
                  onClick={() => setFocusedSlotId(drv.slotId)}
                  className={cn(
                    "data-touch-target min-h-6 min-w-6 inline-flex items-center gap-1 rounded px-1.5 py-0 font-mono text-xs font-bold transition cursor-pointer whitespace-nowrap",
                    active
                      ? "bg-white/14 text-white"
                      : "text-zinc-500 hover:text-zinc-200",
                  )}
                  title={t("lab.hud.focus", locale, { code: drv.displayCode, n: drv.lapNumber })}
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: drv.traceColor }}
                  />
                  {drv.displayCode}
                </button>
              );
            })}
          </div>
        </div>

        <div className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
          <span
            ref={statusDotRef}
            className="h-1.5 w-1.5 rounded-full bg-zinc-600"
          />
          <span
            ref={statusTextRef}
            className="min-w-[52px] text-right font-semibold text-zinc-500"
          >
            {t("lab.hud.lapPeak", locale)}
          </span>
        </div>
      </div>

      {/* Main Broadcast Instrument Strip (~78px tall) */}
      <div className="flex items-center justify-between gap-2 bg-[radial-gradient(circle_at_18%_50%,rgba(255,255,255,0.03),transparent_62%)] px-2.5 py-1.5">
        {/* 1. Circular SVG Speedometer Arc + Large Center Gear + Crisp km/h */}
        <div className="relative flex shrink-0 items-center justify-center">
          <svg
            viewBox="0 0 92 84"
            className="h-[68px] w-[76px] select-none sm:h-[72px] sm:w-[82px]"
            aria-label={t("lab.hud.gaugeAria", locale, { code: focusDriver.displayCode })}
          >
            {/* Background horseshoe track */}
            <path
              d={SPEED_ARC_PATH}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth={6}
              strokeLinecap="round"
            />

            {/* Subtle speed scale ticks */}
            {GAUGE_TICKS.map((tk) => (
              <line
                key={tk.t}
                x1={tk.x1}
                y1={tk.y1}
                x2={tk.x2}
                y2={tk.y2}
                stroke="rgba(255,255,255,0.16)"
                strokeWidth={1}
              />
            ))}

            {/* Soft colored glow underlay synced via pathLength="100" */}
            <path
              ref={speedArcGlowRef}
              d={SPEED_ARC_PATH}
              pathLength={100}
              fill="none"
              stroke={focusDriver.traceColor}
              strokeWidth={10}
              strokeLinecap="round"
              strokeDasharray="100"
              strokeDashoffset={100}
              opacity={0.26}
            />

            {/* Primary active speed arc mutated directly via strokeDashoffset */}
            <path
              ref={speedArcRef}
              d={SPEED_ARC_PATH}
              pathLength={100}
              fill="none"
              stroke={focusDriver.traceColor}
              strokeWidth={5.6}
              strokeLinecap="round"
              strokeDasharray="100"
              strokeDashoffset={100}
            />

            {/* Center Gear indicator */}
            <text
              x={46}
              y={26}
              textAnchor="middle"
              fill="#71717a"
              fontSize={6.8}
              fontWeight={700}
              letterSpacing={1.1}
              fontFamily='"Chakra Petch", sans-serif'
            >
              {t("lab.hud.gear", locale)}
            </text>
            <text
              ref={gearTextRef}
              x={46}
              y={49}
              textAnchor="middle"
              fill="#f4f4f6"
              fontSize={23.5}
              fontWeight={800}
              fontFamily='"Chakra Petch", sans-serif'
            >
              {focusBaseline.peakGear > 0 ? focusBaseline.peakGear : "N"}
            </text>

            {/* Monospace km/h readout nestled in horseshoe opening */}
            <text
              ref={speedTextRef}
              x={46}
              y={69}
              textAnchor="middle"
              fill="#ffffff"
              fontSize={14}
              fontWeight={700}
              fontFamily='"Chakra Petch", sans-serif'
              className="tabular-nums"
            >
              {Math.round(focusBaseline.peakSpeedKph)}
            </text>
            <text
              x={46}
              y={79}
              textAnchor="middle"
              fill="#71717a"
              fontSize={6.5}
              fontWeight={600}
              letterSpacing={0.9}
              fontFamily='"Chakra Petch", sans-serif'
            >
              KM/H
            </text>
          </svg>
        </div>

        {/* 2. Center Telemetry Stack: 15-LED RPM Shift-Light Bar + Dual GPU Pedals + AA/DRS Pill */}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
          {/* 15-LED Steering Wheel RPM Shift-Light Bar */}
          <div className="space-y-1">
            <div
              ref={ledBarRef}
              className="flex w-full items-center gap-[2px]"
              aria-label={t("lab.hud.ledAria", locale)}
            >
              {RPM_LEDS.map((led) => (
                <span
                  key={led.idx}
                  ref={(el) => {
                    ledRefs.current[led.idx] = el;
                  }}
                  className="h-[6.5px] flex-1 rounded-[1.5px] opacity-[0.18]"
                  style={{ backgroundColor: led.color }}
                />
              ))}
            </div>

            <div className="flex items-center justify-between font-mono text-xs leading-none tabular-nums">
              <span className="text-zinc-500">RPM</span>
              <span
                ref={rpmTextRef}
                className="font-semibold text-zinc-300"
              >
                {focusBaseline.maxRpm
                  ? wholeNumber(focusBaseline.maxRpm, locale)
                  : "—"}
              </span>
            </div>
          </div>

          {/* Dual GPU Pedal Columns + Active Aero / DRS Pill */}
          <div className="flex items-center justify-between gap-1.5">
            {/* Throttle Vertical Column (GPU scaleY) */}
            <div className="flex items-center gap-1.5">
              <div className="relative h-[34px] w-2.5 overflow-hidden rounded-[3px] border border-white/[0.08] bg-surface-sunken">
                <div
                  ref={thrBarRef}
                  className="h-full w-full origin-bottom [transform:scaleY(0)] bg-[#10b981] will-change-transform"
                />
              </div>
              <div className="flex flex-col justify-center leading-tight">
                <span className="text-xs font-semibold text-zinc-500">
                  {t("lab.hud.thr", locale)}
                </span>
                <span
                  ref={thrTextRef}
                  className="w-[30px] font-mono text-xs font-bold text-emerald-300 tabular-nums"
                >
                  {Math.round(focusBaseline.fullThrottlePct)}%
                </span>
              </div>
            </div>

            {/* Brake Vertical Column (GPU scaleY) */}
            <div className="flex items-center gap-1.5">
              <div className="relative h-[34px] w-2.5 overflow-hidden rounded-[3px] border border-white/[0.08] bg-surface-sunken">
                <div
                  ref={brkBarRef}
                  className="h-full w-full origin-bottom [transform:scaleY(0)] bg-[#ef4444] will-change-transform"
                />
              </div>
              <div className="flex flex-col justify-center leading-tight">
                <span className="text-xs font-semibold text-zinc-500">
                  {t("lab.hud.brk", locale)}
                </span>
                <span
                  ref={brkTextRef}
                  className="w-[26px] font-mono text-xs font-bold text-zinc-400 tabular-nums"
                >
                  {Math.round(focusBaseline.brakingPct)}%
                </span>
              </div>
            </div>

            {/* Active Aero / Straight Mode (2026+) / DRS (<2026) Pill */}
            <div
              ref={aeroPillRef}
              className="flex h-[34px] min-w-[40px] shrink-0 flex-col items-center justify-center rounded-md border border-white/[0.08] bg-surface-raised/90 px-1.5 font-mono text-zinc-500 transition-none"
              title={
                focusDriver.aeroMode === "active-aero-zones"
                  ? t("lab.hud.aeroZones", locale)
                  : focusYear >= 2026
                    ? t("lab.hud.aeroStraight", locale)
                    : t("lab.hud.aeroDrs", locale)
              }
            >
              <div className="flex items-center gap-1 leading-none">
                <span
                  ref={aeroDotRef}
                  className="h-1.5 w-1.5 rounded-full bg-zinc-700"
                />
                <span className="text-xs font-extrabold tracking-wide">
                  {aeroLabel}
                </span>
              </div>
              <span
                ref={aeroSubRef}
                className="mt-0.5 text-xs font-semibold leading-none tracking-wider text-zinc-500 tabular-nums"
              >
                {focusDriver.aeroMode === "active-aero-zones"
                  ? smZoneCount > 0
                    ? t("lab.hud.zn", locale, { n: smZoneCount })
                    : t("lab.hud.zones", locale)
                  : focusBaseline.drsActivePct > 0
                    ? `${Math.round(focusBaseline.drsActivePct)}%`
                    : t("lab.hud.off", locale)}
              </span>
            </div>
          </div>
        </div>

        {/* 3. Mini Live G-Force Vector Ball (48x48px ±5G reticle, shown when hasAcceleration) */}
        {focusDriver.hasAcceleration && (
          <div
            className="flex shrink-0 flex-col items-center gap-1"
            title={t("lab.hud.gVector", locale)}
          >
            <div className="relative h-12 w-12 rounded-full border border-white/[0.14] bg-[#07090d]">
              {/* Inner 2.5G reference ring */}
              <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-white/[0.11]" />
              {/* Horizontal & vertical crosshair axes */}
              <div className="pointer-events-none absolute inset-x-1 top-1/2 h-px -translate-y-1/2 bg-white/[0.08]" />
              <div className="pointer-events-none absolute inset-y-1 left-1/2 w-px -translate-x-1/2 bg-white/[0.08]" />
              {/* Subtle ±5G label */}
              <span className="pointer-events-none absolute right-1 top-0.5 font-mono text-xs leading-none text-zinc-600">
                5G
              </span>
              {/* GPU-composited live G-Force vector ball */}
              <span
                ref={gDotRef}
                className="pointer-events-none absolute left-1/2 top-1/2 -ml-1 -mt-1 h-2 w-2 rounded-full border border-white will-change-transform"
                style={{
                  backgroundColor: focusDriver.traceColor,
                  boxShadow: `0 0 8px ${focusDriver.traceColor}`,
                }}
              />
            </div>

            <span
              ref={gTextRef}
              className="font-mono text-xs font-bold leading-none text-zinc-300 tabular-nums"
            >
              {focusBaseline.peakCombinedG > 0
                ? `${formatNumber(focusBaseline.peakCombinedG, 1, locale)}G`
                : `${formatNumber(0, 1, locale)}G`}
            </span>
          </div>
        )}
      </div>

      {/* 4. Compact Live Compare Mode Strip (when >= 2 drivers loaded) */}
      {drivers.length >= 2 && (
        <div className="space-y-0.5 border-t border-white/[0.06] bg-surface-sunken/95 px-2.5 py-1">
          {drivers.map((drv, idx) => {
            const base = baselines[idx];
            const isFocused = idx === focusIndex;
            return (
              <button
                key={`halo-cmp-${drv.slotId}`}
                type="button"
                onClick={() => setFocusedSlotId(drv.slotId)}
                className={cn(
                  "flex min-h-6 w-full items-center justify-between gap-1.5 rounded px-1 py-[1px] text-left font-mono text-xs tabular-nums transition-colors cursor-pointer",
                  isFocused ? "bg-white/[0.05]" : "hover:bg-white/[0.03]",
                )}
              >
                {/* Driver code + dot */}
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-bold text-zinc-100",
                    hasLongDisplayCode ? "w-[58px]" : "w-[42px]",
                  )}
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: drv.traceColor }}
                  />
                  {drv.displayCode}
                </span>

                {/* Speed + Gear */}
                <div className="flex items-baseline gap-1.5">
                  <span className="inline-flex w-[48px] items-baseline justify-end gap-0.5">
                    <span
                      ref={(el) => setCompareRef(drv.slotId, "speed", el)}
                      className="font-bold text-zinc-100"
                    >
                      {base ? Math.round(base.peakSpeedKph) : "—"}
                    </span>
                    <span className="text-xs text-zinc-500">{t("lab.hud.kph", locale)}</span>
                  </span>

                  <span
                    ref={(el) => setCompareRef(drv.slotId, "gear", el)}
                    className="w-[18px] text-center text-xs font-semibold text-zinc-400"
                  >
                    G{base && base.peakGear > 0 ? base.peakGear : "N"}
                  </span>
                </div>

                {/* Live Delta Badge */}
                <span
                  ref={(el) => setCompareRef(drv.slotId, "delta", el)}
                  className="w-[50px] shrink-0 text-right text-xs font-semibold text-zinc-400"
                >
                  {drv.isReference
                    ? t("lab.hud.ref", locale)
                    : base
                      ? formatDelta(base.finalDeltaSec, 3, locale)
                      : "—"}
                </span>

                {/* Side-by-side GPU scaleX Throttle + Brake Mini-Bars */}
                <div className="flex shrink-0 items-center gap-1">
                  <div
                    className="h-1.5 w-8 overflow-hidden rounded-full bg-white/[0.08]"
                    title={t("lab.hud.throttleOf", locale, { code: drv.displayCode })}
                  >
                    <div
                      ref={(el) => setCompareRef(drv.slotId, "thrBar", el)}
                      className="h-full w-full origin-left [transform:scaleX(0)] bg-[#10b981] will-change-transform"
                    />
                  </div>
                  <div
                    className="h-1.5 w-4 overflow-hidden rounded-full bg-white/[0.08]"
                    title={t("lab.hud.brakeOf", locale, { code: drv.displayCode })}
                  >
                    <div
                      ref={(el) => setCompareRef(drv.slotId, "brkBar", el)}
                      className="h-full w-full origin-left [transform:scaleX(0)] bg-[#ef4444] will-change-transform"
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
});
