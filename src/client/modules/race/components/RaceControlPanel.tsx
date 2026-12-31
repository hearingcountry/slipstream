import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import { ExternalLink, FileCheck2, Flag, RadioTower, Search, X } from "@/components/ui/icons";
import type { StewardDocCategory, StewardDocsResponse, TiRcmRaw } from "@shared/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { rcmBadge, sessionTitle, t, type Locale } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import {
  formatUtcTimeShort,
  parseRcmMessages,
  type DriverMeta,
  type ParsedRcmRow,
} from "./race-utils";
import { ReplayLapLink } from "./ReplayLapLink";
import { explainRcmMessage } from "@/modules/race/lib/rcm-plain";

interface RaceControlPanelProps {
  rcm: TiRcmRaw | null;
  activeSession: string;
  driverMap?: Map<string, DriverMeta>;
  loading?: boolean;
  year?: number;
  round?: number;
  gp?: string;
}

const DOC_CATEGORY_STYLE: Record<StewardDocCategory, string> = {
  decision: "border-purple-500/40 bg-purple-500/15 text-purple-200",
  infringement: "border-rose-500/45 bg-rose-500/20 text-rose-200",
  summons: "border-amber-400/45 bg-amber-400/15 text-amber-200",
  stewards: "border-orange-500/40 bg-orange-500/15 text-orange-200",
  race_director: "border-sky-500/35 bg-sky-500/15 text-sky-200",
  classification: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  technical: "border-cyan-500/35 bg-cyan-500/15 text-cyan-200",
  transcript: "border-indigo-500/35 bg-indigo-500/15 text-indigo-200",
  other: "border-white/10 bg-white/[0.05] text-zinc-300",
};

const DOC_CATEGORY_LABEL: Record<StewardDocCategory, Record<Locale, string>> = {
  decision: { en: "Decision", id: "Keputusan" },
  infringement: { en: "Infringement", id: "Pelanggaran" },
  summons: { en: "Summons", id: "Panggilan" },
  stewards: { en: "Stewards", id: "Steward" },
  race_director: { en: "Race Director", id: "Direktur Balap" },
  classification: { en: "Classification", id: "Klasifikasi" },
  technical: { en: "Technical", id: "Teknis" },
  transcript: { en: "Transcript", id: "Transkrip" },
  other: { en: "Document", id: "Dokumen" },
};

const STEWARD_FOCUS_CATEGORIES: ReadonlySet<StewardDocCategory> = new Set([
  "decision",
  "infringement",
  "summons",
  "stewards",
]);

type RcmFilter = "IMPORTANT" | "ALL" | "FLAGS" | "SC" | "STEWARDS" | "TRACK_LIMITS";

// Blue flags and "clear in sector" notices are about half of a season's feed.
const IMPORTANT_BADGES: ReadonlyArray<ParsedRcmRow["badgeType"]> = [
  "SC/VSC", "PENALTY", "INVESTIGATION", "RED", "YELLOW", "DOUBLE YELLOW", "CHEQUERED",
];

const BADGE_STYLE: Record<ParsedRcmRow["badgeType"], string> = {
  RED: "border-red-500/45 bg-red-500/20 text-red-200",
  "DOUBLE YELLOW": "border-amber-400/50 bg-amber-400/20 text-amber-200",
  YELLOW: "border-yellow-500/40 bg-yellow-500/15 text-yellow-200",
  "SC/VSC": "border-orange-500/45 bg-orange-500/20 text-orange-200",
  CHEQUERED: "border-zinc-300/35 bg-white/15 text-white",
  CLEAR: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  PENALTY: "border-rose-500/45 bg-rose-500/20 text-rose-200",
  INVESTIGATION: "border-purple-500/40 bg-purple-500/15 text-purple-200",
  "TRACK LIMITS": "border-sky-500/35 bg-sky-500/15 text-sky-200",
  BLUE: "border-blue-500/40 bg-blue-500/15 text-blue-200",
  INFO: "border-white/10 bg-white/[0.05] text-zinc-300",
};

export function RaceControlPanel({
  rcm,
  activeSession,
  driverMap,
  loading = false,
  year,
  round,
  gp,
}: RaceControlPanelProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const selectedSeason = useSlipstreamStore((s) => s.selectedSeason);
  const selectedRound = useSlipstreamStore((s) => s.selectedRound);
  const params = useParams<{ year?: string; round?: string }>();
  const session = sessionTitle(activeSession, locale);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RcmFilter>("IMPORTANT");
  const [stewardDocs, setStewardDocs] = useState<StewardDocsResponse | null>(null);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsScope, setDocsScope] = useState<"STEWARDS" | "ALL">("STEWARDS");

  const parsedParamYear = Number(params.year);
  const parsedParamRound = Number(params.round);
  const effectiveYear =
    year ??
    (Number.isInteger(parsedParamYear) && parsedParamYear >= 1950
      ? parsedParamYear
      : selectedSeason);
  const effectiveRound =
    round ??
    (Number.isInteger(parsedParamRound) && parsedParamRound >= 1
      ? parsedParamRound
      : selectedRound || 1);

  useEffect(() => {
    let cancelled = false;
    if (!effectiveYear || effectiveYear < 2015) {
      setStewardDocs(null);
      return;
    }
    setDocsLoading(true);
    api
      .getStewardDocs({
        year: effectiveYear,
        gp,
        round: gp ? undefined : effectiveRound,
      })
      .then((res) => {
        if (!cancelled) setStewardDocs(res);
      })
      .catch(() => {
        if (!cancelled) setStewardDocs(null);
      })
      .finally(() => {
        if (!cancelled) setDocsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveYear, effectiveRound, gp]);

  const stewardDocuments = stewardDocs?.documents ?? [];
  const stewardFocusCount = useMemo(
    () => stewardDocuments.filter((d) => STEWARD_FOCUS_CATEGORIES.has(d.category)).length,
    [stewardDocuments],
  );
  const visibleStewardDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stewardDocuments.filter((d) => {
      if (docsScope === "STEWARDS" && stewardFocusCount > 0 && !STEWARD_FOCUS_CATEGORIES.has(d.category)) {
        return false;
      }
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        DOC_CATEGORY_LABEL[d.category][locale].toLowerCase().includes(q) ||
        (d.docNumber != null && `#${d.docNumber}`.includes(q))
      );
    });
  }, [stewardDocuments, docsScope, stewardFocusCount, query, locale]);

  const rows = useMemo(() => parseRcmMessages(rcm), [rcm]);

  const numToDriver = useMemo(() => {
    const m = new Map<string, DriverMeta>();
    if (!driverMap) return m;
    for (const meta of driverMap.values()) {
      if (meta.driverNumber) m.set(meta.driverNumber, meta);
    }
    return m;
  }, [driverMap]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "IMPORTANT") {
        if (!IMPORTANT_BADGES.includes(r.badgeType)) return false;
      } else if (filter === "FLAGS") {
        if (
          !["RED", "DOUBLE YELLOW", "YELLOW", "CHEQUERED", "CLEAR", "BLUE"].includes(
            r.badgeType,
          )
        ) {
          return false;
        }
      } else if (filter === "SC") {
        if (r.badgeType !== "SC/VSC") return false;
      } else if (filter === "STEWARDS") {
        if (r.badgeType !== "PENALTY" && r.badgeType !== "INVESTIGATION") return false;
      } else if (filter === "TRACK_LIMITS") {
        if (r.badgeType !== "TRACK LIMITS") return false;
      }

      if (!q) return true;
      const drvCode = r.driverNumber ? numToDriver.get(r.driverNumber)?.code : undefined;
      return (
        r.message.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (r.flag ?? "").toLowerCase().includes(q) ||
        (r.driverNumber ?? "").toLowerCase().includes(q) ||
        (drvCode ?? "").toLowerCase().includes(q) ||
        (r.lap != null && (r.lap === 0 ? "pre-race" : `l${r.lap}`).includes(q))
      );
    });
  }, [rows, filter, query, numToDriver]);

  const counts = useMemo(() => {
    let important = 0;
    let flags = 0;
    let sc = 0;
    let stewards = 0;
    let trackLimits = 0;
    for (const r of rows) {
      if (IMPORTANT_BADGES.includes(r.badgeType)) important += 1;
      if (
        ["RED", "DOUBLE YELLOW", "YELLOW", "CHEQUERED", "CLEAR", "BLUE"].includes(
          r.badgeType,
        )
      ) {
        flags += 1;
      }
      if (r.badgeType === "SC/VSC") sc += 1;
      if (r.badgeType === "PENALTY" || r.badgeType === "INVESTIGATION") stewards += 1;
      if (r.badgeType === "TRACK LIMITS") trackLimits += 1;
    }
    return { important, all: rows.length, flags, sc, stewards, trackLimits };
  }, [rows]);

  const filterButtons: Array<{ id: RcmFilter; label: string; count: number }> = [
    { id: "IMPORTANT", label: t("rc.filter.important", locale), count: counts.important },
    { id: "ALL", label: t("rc.filter.all", locale), count: counts.all },
    { id: "FLAGS", label: t("rc.filter.flags", locale), count: counts.flags },
    { id: "SC", label: t("rc.filter.sc", locale), count: counts.sc },
    { id: "STEWARDS", label: t("rc.filter.stewards", locale), count: counts.stewards },
    { id: "TRACK_LIMITS", label: t("rc.filter.trackLimits", locale), count: counts.trackLimits },
  ];

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <RadioTower className="h-4 w-4 text-amber-400" />
            <CardTitle>{t("rc.title", locale)}</CardTitle>
            {rows.length > 0 && (
              <Badge variant="mono" className="text-xs">
                {t("rc.count", locale, { shown: filtered.length, total: rows.length })}
              </Badge>
            )}
          </div>
          <CardDescription>
            {t("rc.desc", locale, { session })}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {/* Stacked Controls: Search Input Above 5 Filter Pills */}
        <div className="flex flex-col gap-2">
          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("rc.search", locale)}
              className="min-h-10 w-full rounded-lg border border-white/10 bg-surface-sunken pl-8 pr-7 text-base text-zinc-100 placeholder:text-zinc-500 focus:border-red-500/50 focus:outline-none sm:h-8 sm:min-h-0 sm:text-xs"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t("rc.clearSearch", locale)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition cursor-pointer",
                  filter === btn.id
                    ? "border-white/25 bg-surface-elevated text-white"
                    : "border-white/[0.07] bg-surface-sunken text-zinc-400 hover:text-zinc-200",
                )}
              >
                <span>{btn.label}</span>
                <span className="font-mono text-xs text-zinc-500">{btn.count}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Feed Container */}
        {loading ? (
          <div className="space-y-2 py-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-white/[0.05]" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 bg-surface-sunken py-12 text-center">
            <Flag className="h-5 w-5 text-zinc-600" />
            <p className="text-xs text-zinc-400">
              {rows.length === 0
                ? t("rc.empty.none", locale, { session })
                : filter === "IMPORTANT" && !query.trim()
                  ? t("rc.empty.important", locale)
                  : t("rc.empty.filter", locale)}
            </p>
          </div>
        ) : (
          <div className="max-h-[460px] divide-y divide-white/[0.05] overflow-y-auto rounded-xl border border-white/[0.07] bg-surface-sunken">
            {filtered.map((row) => {
              const matchedDrv = row.driverNumber
                ? numToDriver.get(row.driverNumber)
                : undefined;
              return (
                <div
                  key={row.id}
                  className="flex flex-col gap-1.5 px-3.5 py-2.5 transition-colors hover:bg-white/[0.025]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-bold",
                          BADGE_STYLE[row.badgeType],
                        )}
                      >
                        {rcmBadge(row.badgeType, locale)}
                      </span>
                      {row.lap != null &&
                        (row.lap >= 1 ? (
                          <ReplayLapLink lap={row.lap} />
                        ) : (
                          <Badge variant="mono" className="py-0 text-xs">
                            {t("rc.preRace", locale)}
                          </Badge>
                        ))}
                      {row.sector != null && (
                        <Badge
                          variant="outline"
                          className="py-0 font-mono text-xs text-zinc-400"
                        >
                          {t("rc.sector", locale, { n: row.sector })}
                        </Badge>
                      )}
                      {row.driverNumber && (
                        <Badge
                          variant="outline"
                          className="py-0 font-mono text-xs text-zinc-300"
                        >
                          {t("rc.car", locale, { n: row.driverNumber })}
                          {matchedDrv ? ` · ${matchedDrv.code}` : ""}
                        </Badge>
                      )}
                    </div>
                    <span className="font-mono text-xs tabular-nums text-zinc-500">
                      {formatUtcTimeShort(row.time)}
                    </span>
                  </div>
                  <p className="font-mono text-xs leading-relaxed text-zinc-200">
                    {row.message}
                  </p>
                  {(() => {
                    const plain = explainRcmMessage(row.message, locale);
                    return plain ? (
                      <p className="text-xs leading-relaxed text-zinc-400">
                        {plain}
                      </p>
                    ) : null;
                  })()}
                </div>
              );
            })}
          </div>
        )}

        {/* FIA Stewards Documents (TracingInsights/DDocs) */}
        <div className="space-y-2 border-t border-white/[0.07] pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <FileCheck2 className="h-3.5 w-3.5 text-purple-300" />
              <span className="text-xs font-semibold text-zinc-200">
                {locale === "id" ? "Dokumen Steward FIA" : "FIA Stewards Documents"}
              </span>
              {stewardDocs?.eventName && (
                <span className="text-xs text-zinc-500">
                  · {stewardDocs.eventName} {stewardDocs.year}
                </span>
              )}
              {stewardDocuments.length > 0 && (
                <Badge variant="mono" className="py-0 text-xs">
                  {visibleStewardDocs.length}/{stewardDocuments.length}
                </Badge>
              )}
            </div>

            {stewardDocuments.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDocsScope("STEWARDS")}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-xs font-medium transition cursor-pointer",
                    docsScope === "STEWARDS"
                      ? "border-white/25 bg-surface-elevated text-white"
                      : "border-white/[0.07] bg-surface-sunken text-zinc-400 hover:text-zinc-200",
                  )}
                >
                  {locale === "id" ? "Keputusan" : "Decisions"} ({stewardFocusCount})
                </button>
                <button
                  type="button"
                  onClick={() => setDocsScope("ALL")}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-xs font-medium transition cursor-pointer",
                    docsScope === "ALL"
                      ? "border-white/25 bg-surface-elevated text-white"
                      : "border-white/[0.07] bg-surface-sunken text-zinc-400 hover:text-zinc-200",
                  )}
                >
                  {locale === "id" ? "Semua" : "All"} ({stewardDocuments.length})
                </button>
              </div>
            )}
          </div>

          {docsLoading ? (
            <div className="space-y-1.5">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-9 animate-pulse rounded-lg bg-white/[0.04]" />
              ))}
            </div>
          ) : visibleStewardDocs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/10 bg-surface-sunken px-3 py-3 text-center text-xs text-zinc-500">
              {locale === "id"
                ? "Belum ada dokumen steward FIA yang cocok untuk seri ini."
                : "No FIA stewards documents found for this Grand Prix."}
            </div>
          ) : (
            <div className="max-h-[240px] divide-y divide-white/[0.05] overflow-y-auto rounded-xl border border-white/[0.07] bg-surface-sunken">
              {visibleStewardDocs.map((doc) => (
                <a
                  key={`${doc.filename}-${doc.docNumber ?? "x"}`}
                  href={doc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start justify-between gap-2.5 px-3 py-2 transition-colors hover:bg-white/[0.03]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "inline-flex items-center rounded border px-1.5 py-0 text-[11px] font-semibold",
                          DOC_CATEGORY_STYLE[doc.category],
                        )}
                      >
                        {DOC_CATEGORY_LABEL[doc.category][locale]}
                      </span>
                      {doc.docNumber != null && (
                        <Badge variant="mono" className="py-0 text-[11px] text-zinc-300">
                          #{doc.docNumber}
                        </Badge>
                      )}
                      {doc.publishedTime && (
                        <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                          {doc.publishedTime}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-zinc-200">{doc.title}</p>
                  </div>
                  <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                </a>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
