import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { Search } from "@/components/ui/icons";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { SEASON_GLOSSARY, TELEMETRY_GLOSSARY, lookupGlossary } from "@/lib/telemetry-glossary";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { SearchHit, SeasonOverviewResponse } from "@shared/types";

/** Loads the page's data while the pointer rests on a result. */
function prefetch({ type, to }: SearchHit) {
  const [, first, , round] = to.split("/");
  const request = type === "Driver" ? api.getDriverDossier(to.split("/")[2])
    : type === "Race" ? api.getRaceDetail(Number(first), Number(round))
    : api.getSeasonOverview(Number(to.split("year=")[1]));
  request.catch(() => {});
}

export function GlobalSearch({ year }: { year: number }) {
  const locale = useSlipstreamStore((s) => s.language);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | "Driver" | "Constructor" | "Race">("all");
  const [data, setData] = useState<SeasonOverviewResponse | null>(null);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [archiveError, setArchiveError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (!dialog.current?.open) dialog.current?.showModal();
        setOpen(true);
      }
    };
    const openSearch = () => {
      if (!dialog.current?.open) dialog.current?.showModal();
      setOpen(true);
    };
    window.addEventListener("keydown", shortcut);
    window.addEventListener("slipstream:search", openSearch);
    return () => {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener("slipstream:search", openSearch);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setData(null);
    setLoading(true);
    setError(false);
    api.getSeasonOverview(year).then((result) => {
      if (current) setData(result);
    }).catch(() => {
      if (current) setError(true);
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [open, year]);

  const term = query.trim();
  useEffect(() => {
    setHits(null);
    setArchiveError(false);
    if (!open || term.length < 2) return;
    let current = true;
    const timer = window.setTimeout(() => {
      api.search(term)
        .then((result) => { if (current) setHits(result.hits); })
        .catch(() => { if (current) setArchiveError(true); });
    }, 200);
    return () => { current = false; window.clearTimeout(timer); };
  }, [open, term]);
  const archiveLoading = open && term.length >= 2 && hits === null && !archiveError;

  const results = useMemo(() => {
    if (!data) return [];
    const needle = term.toLocaleLowerCase();
    const items = new Map<string, SearchHit>();
    const seasonYear = data.season.year;
    for (const entry of data.entrants) items.set(`/drivers/${entry.driverId}`, {
      type: "Driver", label: entry.fullName, detail: `${entry.driverCode} · ${entry.teamName} · ${seasonYear}`, to: `/drivers/${entry.driverId}`,
    });
    for (const entry of data.entrants) items.set(`/constructors/${entry.constructorId}`, {
      type: "Constructor", label: entry.teamName, detail: String(seasonYear), to: `/constructors/${entry.constructorId}?year=${seasonYear}`,
    });
    for (const race of data.races) items.set(`/${seasonYear}/race/${race.round}`, {
      type: "Race", label: race.shortName, detail: `${seasonYear} · ${t("nav.round", locale)} ${race.round} · ${race.circuitName}`, to: `/${seasonYear}/race/${race.round}`,
    });
    // The open season first, then every other season without repeating a page.
    const found = new Map([...items].filter(([, item]) => `${item.label} ${item.type} ${item.detail}`.toLocaleLowerCase().includes(needle)));
    for (const hit of hits ?? []) {
      const key = hit.to.split("?")[0];
      if (!found.has(key)) found.set(key, hit);
    }
    return [...found.values()].filter((item) => category === "all" || item.type === category).slice(0, 40);
  }, [data, hits, term, category, locale]);

  const glossaryMatches = useMemo(() => {
    if (category !== "all" || term.length < 2) return [];
    const needle = term.toLocaleLowerCase();
    return [...SEASON_GLOSSARY, ...TELEMETRY_GLOSSARY]
      .filter((entry) => {
        const meaning = lookupGlossary(entry.term, locale) ?? entry.meaning;
        return (
          entry.term.toLocaleLowerCase().includes(needle) ||
          meaning.toLocaleLowerCase().includes(needle)
        );
      })
      .slice(0, 2)
      .map((entry) => ({
        term: entry.term,
        meaning: lookupGlossary(entry.term, locale) ?? entry.meaning,
      }));
  }, [category, term, locale]);

  return <>
    <button type="button" onClick={() => { dialog.current?.showModal(); setOpen(true); }}
      className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground hover:text-white"
      aria-label={`${t("search.button", locale)} Ctrl K: ${t("search.label", locale)}`}>
      <Search className="size-4" /><span className="hidden sm:inline">{t("search.button", locale)}</span>{" "}<span className="hidden text-xs lg:inline">Ctrl K</span>
    </button>
    <dialog ref={dialog} onClose={() => { setOpen(false); setQuery(""); setCategory("all"); }}
      onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}
      className="fixed inset-x-0 top-4 mx-auto max-h-[min(85dvh,700px)] w-[min(94vw,560px)] overflow-hidden rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm sm:inset-0 sm:m-auto">
      <div className="flex items-center gap-2 border-b border-border p-4">
        <Search className="size-5 text-muted-foreground" />
        <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} type="search"
          aria-label={t("search.label", locale)} placeholder={t("search.placeholder", locale, { year })}
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm" />
        <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 min-w-11 rounded-md px-3 text-xs text-muted-foreground hover:text-white sm:min-h-9">{t("nav.close", locale)}</button>
      </div>
      <p className="px-4 pt-3 text-xs text-muted-foreground">{t("search.hint", locale, { year })}</p>
      <div className="flex flex-wrap gap-1 px-4 pt-3" role="group" aria-label={t("search.filter", locale)}>
        {(["all", "Driver", "Constructor", "Race"] as const).map((filter) => (
          <button key={filter} type="button" aria-pressed={category === filter}
            onClick={() => setCategory(filter)}
            className={cn(
              "rounded-md px-3 py-2 text-xs transition-[color,background-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
              category === filter
                ? "bg-accent text-white shadow-[0_1px_0_rgba(255,255,255,0.08)_inset]"
                : "text-muted-foreground hover:bg-white/[0.06] hover:text-white",
            )}>
            {filter === "all" ? t("search.all", locale) : filter === "Race" ? t("search.races", locale) : filter === "Driver" ? t("search.drivers", locale) : t("search.constructors", locale)}
          </button>
        ))}
      </div>
      <div className="max-h-[50dvh] overflow-y-auto p-2">
        {archiveLoading && <p className="p-3 text-sm text-muted-foreground" role="status">{t("search.archiveLoading", locale)}</p>}
        {archiveError && <p className="p-3 text-sm text-amber-300" role="status">{t("search.archiveError", locale)}</p>}
        {loading && <p className="p-3 text-sm text-muted-foreground" role="status">{t("search.loading", locale)}</p>}
        {error && <p className="p-3 text-sm text-red-300" role="alert">{t("search.error", locale)}</p>}
        {!loading && !error && !archiveLoading && results.length === 0 && glossaryMatches.length === 0 && <p className="p-3 text-sm text-muted-foreground">{t("search.empty", locale)}</p>}
        {glossaryMatches.length > 0 && (
          <div className="mb-2 space-y-1.5 border-b border-border/60 pb-2">
            {glossaryMatches.map((item) => (
              <div key={item.term} className="rounded-lg border border-white/10 bg-surface-sunken px-3 py-2">
                <span className="block text-xs font-semibold text-red-400">
                  {locale === "id" ? "Kamus F1" : "F1 Glossary"} · {item.term}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-zinc-200">{item.meaning}</span>
              </div>
            ))}
          </div>
        )}
        {results.map((item) => <Link key={item.to} to={item.to}
          onClick={() => dialog.current?.close()}
          onMouseEnter={() => prefetch(item)}
          onFocus={() => prefetch(item)}
          className="block rounded-lg px-3 py-2.5 transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-accent focus-visible:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="block text-sm font-medium">{item.label}</span>
          <span className="block text-xs text-muted-foreground">{item.type === "Driver" ? t("search.drivers", locale) : item.type === "Constructor" ? t("search.constructors", locale) : t("search.races", locale)} · {item.detail}</span>
        </Link>)}
      </div>
    </dialog>
  </>;
}
