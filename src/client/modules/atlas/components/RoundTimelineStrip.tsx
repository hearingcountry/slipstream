import { useEffect, useMemo, useRef } from "react";
import { ChevronLeft, ChevronRight, Plane, Zap } from "@/components/ui/icons";
import type { CircuitAtlasEntry, CircuitAtlasResponse } from "@shared/types";
import { normalizeHexColor } from "@shared/f1-constants";
import { usePrefersReducedMotion } from "@/hooks/useViewport";
import { Card } from "@/components/ui/card";
import { t } from "@/lib/i18n";
import { cn, formatDateShort } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import {
  CONTRACT_STATUS_META,
  formatShortGpLabel,
  formatWholeNumber,
  getContractStatusKey,
  type MapColorMode,
} from "./atlas-utils";

export interface RoundTimelineStripProps {
  circuits: CircuitAtlasEntry[];
  legs: CircuitAtlasResponse["legs"];
  selectedRound: number | null;
  onSelectRound: (round: number) => void;
  colorMode: MapColorMode;
}

export function RoundTimelineStrip({
  circuits,
  legs,
  selectedRound,
  onSelectRound,
  colorMode,
}: RoundTimelineStripProps) {
  const reducedMotion = usePrefersReducedMotion();
  const locale = useSlipstreamStore((s) => s.language);
  const buttonRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const sortedCircuits = useMemo(
    () => [...circuits].sort((a, b) => a.round - b.round),
    [circuits],
  );

  const selectedIndex = useMemo(() => {
    if (sortedCircuits.length === 0) return -1;
    const idx = sortedCircuits.findIndex((c) => c.round === selectedRound);
    return idx >= 0 ? idx : 0;
  }, [sortedCircuits, selectedRound]);

  const activeEntry = selectedIndex >= 0 ? sortedCircuits[selectedIndex] : null;

  const inboundLeg = useMemo(
    () => (activeEntry ? legs.find((l) => l.toRound === activeEntry.round) ?? null : null),
    [legs, activeEntry],
  );

  const outboundLeg = useMemo(
    () => (activeEntry ? legs.find((l) => l.fromRound === activeEntry.round) ?? null : null),
    [legs, activeEntry],
  );

  // Smoothly keep the active round button visible when pins are clicked on the map
  useEffect(() => {
    if (!activeEntry) return;
    const el = buttonRefs.current.get(activeEntry.round);
    const track = el?.parentElement;
    if (!el || !track) return;
    // Scroll only the strip: scrollIntoView would also move the page.
    const offset = el.getBoundingClientRect().left - track.getBoundingClientRect().left;
    track.scrollBy({
      left: offset - (track.clientWidth - el.offsetWidth) / 2,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [activeEntry, reducedMotion]);

  if (sortedCircuits.length === 0) return null;

  const canPrev = selectedIndex > 0;
  const canNext = selectedIndex >= 0 && selectedIndex < sortedCircuits.length - 1;

  const handleStep = (delta: -1 | 1) => {
    const nextIdx = selectedIndex + delta;
    if (nextIdx >= 0 && nextIdx < sortedCircuits.length) {
      onSelectRound(sortedCircuits[nextIdx].round);
    }
  };

  return (
    <Card className="overflow-hidden">
      {/* Top Stepper & Active Leg Logistics Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center overflow-hidden rounded-lg border border-white/10 bg-surface-sunken">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              disabled={!canPrev}
              aria-label={t("atlas.timeline.prev", locale)}
              className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center border-r border-white/[0.08] text-zinc-300 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-30 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleStep(1)}
              disabled={!canNext}
              aria-label={t("atlas.timeline.next", locale)}
              className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center text-zinc-300 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-bold tabular-nums text-white">
              R{String(activeEntry?.round ?? 1).padStart(2, "0")}
            </span>
            <span className="font-mono text-xs tabular-nums text-zinc-500">
              / {String(sortedCircuits.length).padStart(2, "0")}
            </span>
            <span className="hidden text-xs font-medium text-zinc-300 sm:inline">
              · {activeEntry ? formatShortGpLabel(activeEntry.shortName) : ""}
            </span>
          </div>
        </div>

        {/* Inbound / Outbound Air-Freight Leg Telemetry */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-zinc-400">
          {inboundLeg && (
            <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.07] bg-surface-raised px-2 py-0.5">
              <Plane className="h-2.5 w-2.5 text-sky-400" />
              <span className="text-zinc-500">{t("atlas.timeline.from", locale)}</span>
              <span className="text-zinc-200">{formatShortGpLabel(inboundLeg.fromName)}</span>
              <span className="text-sky-300">
                {formatWholeNumber(inboundLeg.distanceKm, locale)} km
              </span>
            </span>
          )}
          {outboundLeg && (
            <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.07] bg-surface-raised px-2 py-0.5">
              <span className="text-zinc-500">{t("atlas.timeline.nextLeg", locale)}</span>
              <span className="text-zinc-200">{formatShortGpLabel(outboundLeg.toName)}</span>
              <span className="text-red-300">
                {formatWholeNumber(outboundLeg.distanceKm, locale)} km
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Scrollable Round Pill Track */}
      <div className="flex items-stretch gap-1.5 overflow-x-auto px-3 py-2.5">
        {sortedCircuits.map((c) => {
          const isSelected = activeEntry?.round === c.round;
          const dotColor =
            colorMode === "contract"
              ? CONTRACT_STATUS_META[getContractStatusKey(c.contract)].color
              : c.winnerDriverCode
                ? normalizeHexColor(c.winnerTeamColor, "#94A3B8")
                : "#52525B";

          return (
            <button
              key={`${c.round}-${c.circuitId}`}
              ref={(node) => {
                if (node) {
                  buttonRefs.current.set(c.round, node);
                } else {
                  buttonRefs.current.delete(c.round);
                }
              }}
              type="button"
              onClick={() => onSelectRound(c.round)}
              className={cn(
                "group flex shrink-0 flex-col items-start justify-between rounded-lg border px-2.5 py-2 text-left transition-all min-w-[108px] cursor-pointer",
                isSelected
                  ? "border-brand/65 bg-brand/14 shadow-sm shadow-red-950/50"
                  : "border-white/[0.07] bg-surface-raised/90 hover:border-white/20 hover:bg-surface-raised",
              )}
            >
              <div className="flex w-full items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: isSelected ? "#e10600" : dotColor,
                    }}
                  />
                  <span
                    className={cn(
                      "font-mono text-xs font-bold tabular-nums",
                      isSelected ? "text-white" : "text-zinc-300",
                    )}
                  >
                    R{String(c.round).padStart(2, "0")}
                  </span>
                </span>
                <span className="inline-flex items-center gap-0.5 font-mono text-xs tabular-nums text-zinc-500">
                  {c.hasSprint && <Zap className="h-2.5 w-2.5 text-amber-400" />}
                  {formatDateShort(c.date, locale)}
                </span>
              </div>

              <span
                className={cn(
                  "mt-1 w-full truncate text-xs font-medium",
                  isSelected ? "text-white" : "text-zinc-300 group-hover:text-white",
                )}
              >
                {formatShortGpLabel(c.shortName)}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
