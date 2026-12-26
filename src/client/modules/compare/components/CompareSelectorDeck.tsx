import { useCallback, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeftRight, Check, Flame, Link2, Sparkles } from "@/components/ui/icons";
import type { CrossSeasonCompareResponse } from "@shared/types";
import { getConstructorColor } from "@shared/f1-constants";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { ReuiSelect, type SelectOption } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import {
  FEATURED_ERA_DUELS,
  formatSeasonSpan,
  getEraLabel,
  hexToRgba,
  type CompareSelection,
  type FeaturedEraDuel,
} from "./compare-helpers";

type AvailableDriver = CrossSeasonCompareResponse["availableDrivers"][number];

interface CompareSelectorDeckProps {
  selection: CompareSelection;
  availableDrivers: AvailableDriver[];
  colorA: string;
  colorB: string;
  isContrastOverride: boolean;
  isFetching?: boolean;
  onChangeSelection: (next: CompareSelection) => void;
}

function findDriverRecord(
  drivers: readonly AvailableDriver[],
  driverId: string,
  fallbackCode?: string,
): AvailableDriver | undefined {
  const byId = drivers.find((d) => d.driverId === driverId);
  if (byId) return byId;
  if (fallbackCode) {
    return drivers.find((d) => d.driverCode.toUpperCase() === fallbackCode.toUpperCase());
  }
  return undefined;
}

function pickClosestYear(
  seasons: readonly number[],
  preferredYear: number,
  avoidYear?: number,
): number {
  if (seasons.length === 0) return preferredYear;
  const desc = [...seasons].sort((a, b) => b - a);
  if (desc.includes(preferredYear) && preferredYear !== avoidYear) {
    return preferredYear;
  }
  const candidates =
    avoidYear != null && desc.length > 1 ? desc.filter((y) => y !== avoidYear) : desc;
  return candidates.reduce((best, yr) =>
    Math.abs(yr - preferredYear) < Math.abs(best - preferredYear) ? yr : best,
  );
}

export function CompareSelectorDeck({
  selection,
  availableDrivers,
  colorA,
  colorB,
  isContrastOverride,
  isFetching = false,
  onChangeSelection,
}: CompareSelectorDeckProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const [copied, setCopied] = useState(false);

  // Drivers of the latest season first, then by name.
  const sortedDrivers = useMemo(
    () =>
      [...availableDrivers].sort((a, b) => Math.max(...b.seasons) - Math.max(...a.seasons) || a.driverName.localeCompare(b.driverName)),
    [availableDrivers],
  );

  const driverOptions = useMemo<SelectOption[]>(
    () =>
      sortedDrivers.map((d) => ({
        value: d.driverId,
        label: d.driverName,
        sublabel: `${d.driverCode} · ${formatSeasonSpan(d.seasons)}`,
        dotColor: getConstructorColor(null, d.latestTeamColor),
      })),
    [sortedDrivers],
  );

  const recordA = useMemo(
    () => findDriverRecord(availableDrivers, selection.driverA),
    [availableDrivers, selection.driverA],
  );

  const recordB = useMemo(
    () => findDriverRecord(availableDrivers, selection.driverB),
    [availableDrivers, selection.driverB],
  );

  const yearOptionsA = useMemo<SelectOption[]>(() => {
    const years =
      recordA && recordA.seasons.length > 0
        ? [...recordA.seasons].sort((a, b) => b - a)
        : [selection.yearA];
    const unique = Array.from(new Set(years));
    if (!unique.includes(selection.yearA)) unique.unshift(selection.yearA);
    return unique.map((y) => ({
      value: String(y),
      label: t("season.yearLabel", locale, { year: y }),
      sublabel: getEraLabel(y, locale),
    }));
  }, [recordA, selection.yearA, locale]);

  const yearOptionsB = useMemo<SelectOption[]>(() => {
    const years =
      recordB && recordB.seasons.length > 0
        ? [...recordB.seasons].sort((a, b) => b - a)
        : [selection.yearB];
    const unique = Array.from(new Set(years));
    if (!unique.includes(selection.yearB)) unique.unshift(selection.yearB);
    return unique.map((y) => ({
      value: String(y),
      label: t("season.yearLabel", locale, { year: y }),
      sublabel: getEraLabel(y, locale),
    }));
  }, [recordB, selection.yearB, locale]);

  const handleDriverAChange = useCallback(
    (nextDriverId: string) => {
      const rec = findDriverRecord(availableDrivers, nextDriverId);
      const avoid = nextDriverId === selection.driverB ? selection.yearB : undefined;
      const nextYearA = rec
        ? pickClosestYear(rec.seasons, selection.yearA, avoid)
        : selection.yearA;
      onChangeSelection({
        ...selection,
        driverA: nextDriverId,
        yearA: nextYearA,
      });
    },
    [availableDrivers, onChangeSelection, selection],
  );

  const handleDriverBChange = useCallback(
    (nextDriverId: string) => {
      const rec = findDriverRecord(availableDrivers, nextDriverId);
      const avoid = nextDriverId === selection.driverA ? selection.yearA : undefined;
      const nextYearB = rec
        ? pickClosestYear(rec.seasons, selection.yearB, avoid)
        : selection.yearB;
      onChangeSelection({
        ...selection,
        driverB: nextDriverId,
        yearB: nextYearB,
      });
    },
    [availableDrivers, onChangeSelection, selection],
  );

  const handleYearAChange = useCallback(
    (val: string) => {
      const yr = Number(val);
      if (!Number.isInteger(yr)) return;
      if (selection.driverA === selection.driverB && yr === selection.yearB) {
        const altSeasonsB = Array.from(new Set(recordB?.seasons ?? [])).filter((y) => y !== yr);
        if (altSeasonsB.length > 0) {
          const nextYearB = pickClosestYear(altSeasonsB, selection.yearA, yr);
          onChangeSelection({ ...selection, yearA: yr, yearB: nextYearB });
          return;
        }
      }
      onChangeSelection({ ...selection, yearA: yr });
    },
    [onChangeSelection, recordB, selection],
  );

  const handleYearBChange = useCallback(
    (val: string) => {
      const yr = Number(val);
      if (!Number.isInteger(yr)) return;
      if (selection.driverA === selection.driverB && yr === selection.yearA) {
        const altSeasonsA = Array.from(new Set(recordA?.seasons ?? [])).filter((y) => y !== yr);
        if (altSeasonsA.length > 0) {
          const nextYearA = pickClosestYear(altSeasonsA, selection.yearB, yr);
          onChangeSelection({ ...selection, yearA: nextYearA, yearB: yr });
          return;
        }
      }
      onChangeSelection({ ...selection, yearB: yr });
    },
    [onChangeSelection, recordA, selection],
  );

  const isSameDriverAndSeason =
    Boolean(selection.driverA) &&
    selection.driverA === selection.driverB &&
    selection.yearA === selection.yearB;

  const handleSwap = useCallback(() => {
    onChangeSelection({
      driverA: selection.driverB,
      yearA: selection.yearB,
      driverB: selection.driverA,
      yearB: selection.yearA,
    });
  }, [onChangeSelection, selection]);

  const handleCopyShareLink = useCallback(async () => {
    try {
      if (typeof window === "undefined") return;
      const url = new URL("/compare", window.location.origin);
      url.searchParams.set("driverA", selection.driverA);
      url.searchParams.set("yearA", String(selection.yearA));
      url.searchParams.set("driverB", selection.driverB);
      url.searchParams.set("yearB", String(selection.yearB));
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-secure context; no-op
    }
  }, [selection]);

  const presetMeta = useMemo(() => {
    return FEATURED_ERA_DUELS.map((preset) => {
      const recA = findDriverRecord(availableDrivers, preset.driverA, preset.codeA);
      const recB = findDriverRecord(availableDrivers, preset.driverB, preset.codeB);
      const resolvedDriverA = recA?.driverId ?? preset.driverA;
      const resolvedDriverB = recB?.driverId ?? preset.driverB;

      const hasList = availableDrivers.length > 0;
      const availableA = !hasList || Boolean(recA && recA.seasons.includes(preset.yearA));
      const availableB = !hasList || Boolean(recB && recB.seasons.includes(preset.yearB));
      const isAvailable = availableA && availableB;

      const missingYears: number[] = [];
      if (hasList && !availableA) missingYears.push(preset.yearA);
      if (hasList && !availableB && !missingYears.includes(preset.yearB)) {
        missingYears.push(preset.yearB);
      }

      const isActive =
        selection.driverA === resolvedDriverA &&
        selection.yearA === preset.yearA &&
        selection.driverB === resolvedDriverB &&
        selection.yearB === preset.yearB;

      return {
        preset,
        resolvedDriverA,
        resolvedDriverB,
        isAvailable,
        missingYears,
        isActive,
      };
    });
  }, [availableDrivers, selection]);

  const handlePresetClick = useCallback(
    (preset: FeaturedEraDuel, resolvedDriverA: string, resolvedDriverB: string) => {
      onChangeSelection({
        driverA: resolvedDriverA,
        yearA: preset.yearA,
        driverB: resolvedDriverB,
        yearB: preset.yearB,
      });
    },
    [onChangeSelection],
  );

  return (
    <section className="space-y-3">
      {/* Featured matchups (one-click presets) */}
      <div className="rounded-xl border border-white/[0.08] bg-surface-raised/95 p-2.5 sm:p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
            <Flame className="h-3.5 w-3.5 text-red-400" />
            {t("cmp.preset.title", locale)}
          </div>
          <span className="hidden text-xs text-zinc-500 sm:inline">
            {t("cmp.preset.hint", locale)}
          </span>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-0.5 sm:grid sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 sm:overflow-visible">
          {presetMeta.map(
            ({ preset, resolvedDriverA, resolvedDriverB, isAvailable, missingYears, isActive }) => (
              <button
                key={preset.id}
                type="button"
                disabled={!isAvailable}
                title={
                  isAvailable
                    ? `${preset.label} — ${t(preset.subtitleKey, locale)}`
                    : t("cmp.preset.needSync", locale, { years: missingYears.join(" & ") })
                }
                onClick={() => handlePresetClick(preset, resolvedDriverA, resolvedDriverB)}
                className={cn(
                  "group relative flex min-w-[172px] sm:min-w-0 flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-all",
                  isAvailable ? "cursor-pointer" : "cursor-not-allowed opacity-45",
                  isActive
                    ? "border-red-500/45 bg-gradient-to-br from-red-500/[0.14] via-surface-raised to-surface-raised shadow-[0_0_20px_rgba(225,6,0,0.12)]"
                    : isAvailable
                      ? "border-white/[0.08] bg-surface-raised/80 hover:border-white/20 hover:bg-surface-raised"
                      : "border-white/[0.05] bg-surface-raised/60",
                )}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <span
                    className={cn(
                      "font-mono text-xs font-bold tracking-tight tabular-nums",
                      isActive ? "text-white" : "text-zinc-200 group-hover:text-white",
                    )}
                  >
                    {preset.label}
                  </span>
                  {isActive && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500 shadow-[0_0_8px_#e10600]" />
                  )}
                </div>
                <span className="mt-0.5 truncate w-full text-xs text-zinc-400">
                  {isAvailable ? t(preset.subtitleKey, locale) : t("cmp.preset.syncToUnlock", locale, { years: missingYears.join("/") })}
                </span>
              </button>
            ),
          )}
        </div>
      </div>

      {/* Dual Selector Deck (Side A vs Controls vs Side B) */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:items-stretch">
        {/* Side A Selector Card */}
        <div
          className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95 p-3 sm:p-3.5"
          style={{
            backgroundImage: `radial-gradient(ellipse 70% 90% at 10% 0%, ${hexToRgba(colorA, 0.13)}, transparent 72%)`,
          }}
        >
          <div
            className="absolute inset-x-0 top-0 h-[2.5px]"
            style={{ backgroundColor: colorA }}
          />
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-300">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: colorA, boxShadow: `0 0 8px ${colorA}` }}
              />
              {t("cmp.sel.driverA", locale)}
            </span>
            <span className="rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-xs text-zinc-400">
              {getEraLabel(selection.yearA, locale)}
            </span>
          </div>

          <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(125px,0.85fr)]">
            <Combobox
              ariaLabel={t("cmp.sel.selectA", locale)}
              searchPlaceholder={t("cmp.sel.search", locale)}
              value={selection.driverA}
              onValueChange={handleDriverAChange}
              options={
                driverOptions.length > 0
                  ? driverOptions
                  : [{ value: selection.driverA, label: selection.driverA }]
              }
              disabled={availableDrivers.length === 0}
              className="w-full"
            />
            <ReuiSelect
              ariaLabel={t("cmp.sel.yearA", locale)}
              value={String(selection.yearA)}
              onValueChange={handleYearAChange}
              options={yearOptionsA}
              disabled={availableDrivers.length === 0}
              className="w-full font-mono"
            />
          </div>
        </div>

        {/* Center Swap & Share Controls */}
        <div className="flex flex-row items-center justify-center gap-2 lg:flex-col lg:justify-center">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleSwap}
            disabled={isFetching}
            title={t("cmp.sel.swapTitle", locale)}
            className="h-9 flex-1 sm:flex-none lg:w-full gap-1.5 border-white/12 px-3 font-mono text-xs"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-zinc-300" />
            <span>{t("cmp.sel.swap", locale)}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyShareLink}
            title={t("cmp.sel.shareTitle", locale)}
            className={cn(
              "h-9 flex-1 sm:flex-none lg:w-full gap-1.5 px-3 font-mono text-xs",
              copied && "border-emerald-500/40 bg-emerald-500/12 text-emerald-300",
            )}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>{t("cmp.sel.copied", locale)}</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5 text-zinc-400" />
                <span>{t("cmp.sel.share", locale)}</span>
              </>
            )}
          </Button>
        </div>

        {/* Side B Selector Card */}
        <div
          className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised/95 p-3 sm:p-3.5"
          style={{
            backgroundImage: `radial-gradient(ellipse 70% 90% at 90% 0%, ${hexToRgba(colorB, 0.13)}, transparent 72%)`,
          }}
        >
          <div
            className="absolute inset-x-0 top-0 h-[2.5px]"
            style={{ backgroundColor: colorB }}
          />
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-300">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: colorB, boxShadow: `0 0 8px ${colorB}` }}
              />
              {t("cmp.sel.driverB", locale)}
            </span>
            <div className="flex items-center gap-1.5">
              {isContrastOverride && (
                <span
                  title={t("cmp.sel.colourTitle", locale)}
                  className="hidden items-center gap-1 rounded border border-amber-400/30 sm:inline-flex bg-amber-400/10 px-1.5 py-0.5 font-mono text-xs font-semibold text-amber-300"
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  {t("cmp.sel.colourAdjusted", locale)}
                </span>
              )}
              <span className="rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-xs text-zinc-400">
                {getEraLabel(selection.yearB, locale)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(125px,0.85fr)]">
            <Combobox
              ariaLabel={t("cmp.sel.selectB", locale)}
              searchPlaceholder={t("cmp.sel.search", locale)}
              value={selection.driverB}
              onValueChange={handleDriverBChange}
              options={
                driverOptions.length > 0
                  ? driverOptions
                  : [{ value: selection.driverB, label: selection.driverB }]
              }
              disabled={availableDrivers.length === 0}
              className="w-full"
            />
            <ReuiSelect
              ariaLabel={t("cmp.sel.yearB", locale)}
              value={String(selection.yearB)}
              onValueChange={handleYearBChange}
              options={yearOptionsB}
              disabled={availableDrivers.length === 0}
              className="w-full font-mono"
            />
          </div>
        </div>
      </div>

      {isSameDriverAndSeason && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/[0.08] px-3 py-2 text-xs text-amber-200"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
          <span>
            {t("cmp.sel.sameWarning", locale)}
          </span>
        </div>
      )}
    </section>
  );
}
