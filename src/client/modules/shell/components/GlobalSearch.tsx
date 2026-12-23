import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { Search } from "@/components/ui/icons";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { SeasonOverviewResponse } from "@shared/types";

export function GlobalSearch({ year }: { year: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | "Driver" | "Constructor" | "Race">("all");
  const [data, setData] = useState<SeasonOverviewResponse | null>(null);
  const [archives, setArchives] = useState<SeasonOverviewResponse[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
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

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setArchiveLoading(false);
      return;
    }
    let current = true;
    setArchiveLoading(true);
    setArchiveError(false);
    api.getSeasons().then(async ({ seasons }) => {
      const remaining = seasons.filter((season) => season.year !== year);
      const results: PromiseSettledResult<SeasonOverviewResponse>[] = [];
      for (let offset = 0; offset < remaining.length; offset += 3) {
        if (!current) return;
        results.push(...await Promise.allSettled(
          remaining.slice(offset, offset + 3).map((season) => api.getSeasonOverview(season.year)),
        ));
      }
      if (current) {
        setArchives(results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []));
        setArchiveError(results.some((result) => result.status === "rejected"));
      }
    }).catch(() => {
      if (current) setArchiveError(true);
    }).finally(() => {
      if (current) setArchiveLoading(false);
    });
    return () => { current = false; };
  }, [open, year, query.trim().length >= 2]);

  const results = useMemo(() => {
    if (!data) return [];
    const seasons = [data, ...(query.trim().length >= 2 ? archives : [])];
    const drivers = new Map<string, { label: string; detail: string; to: string; prefetch: () => Promise<unknown> }>();
    const teams = new Map<string, { label: string; detail: string; to: string; prefetch: () => Promise<unknown> }>();
    const races: Array<{ label: string; detail: string; to: string; prefetch: () => Promise<unknown> }> = [];
    for (const season of seasons) {
      const seasonYear = season.season.year;
      for (const entry of season.entrants) {
        if (!drivers.has(`${seasonYear}:${entry.driverId}`)) drivers.set(`${seasonYear}:${entry.driverId}`, {
          label: entry.fullName,
          detail: `Driver · ${entry.driverCode} · ${entry.teamName} · ${seasonYear}`,
          to: `/drivers/${encodeURIComponent(entry.driverId)}`,
          prefetch: () => api.getDriverDossier(entry.driverId),
        });
        teams.set(`${seasonYear}:${entry.constructorId}`, {
          label: entry.teamName,
          detail: `Constructor · ${seasonYear}`,
          to: `/constructors/${encodeURIComponent(entry.constructorId)}?year=${seasonYear}`,
          prefetch: () => api.getSeasonOverview(seasonYear),
        });
      }
      for (const race of season.races) races.push({
        label: race.shortName,
        detail: `Race · ${seasonYear} · Round ${race.round} · ${race.circuitName}`,
        to: `/${seasonYear}/race/${race.round}`,
        prefetch: () => api.getRaceDetail(seasonYear, race.round),
      });
    }
    const needle = query.trim().toLocaleLowerCase();
    return [...drivers.values(), ...teams.values(), ...races]
      .filter((item) => (category === "all" || item.detail.startsWith(category + " ·")) &&
        `${item.label} ${item.detail}`.toLocaleLowerCase().includes(needle))
      .slice(0, 30);
  }, [data, archives, query, year, category]);

  return <>
    <button type="button" onClick={() => { dialog.current?.showModal(); setOpen(true); }}
      className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground hover:text-white"
      aria-label="Search drivers, constructors and races">
      <Search className="size-4" /><span className="hidden sm:inline">Search</span><span className="hidden text-xs lg:inline">Ctrl K</span>
    </button>
    <dialog ref={dialog} onClose={() => { setOpen(false); setQuery(""); setCategory("all"); setArchiveLoading(false); }}
      className="fixed inset-0 m-auto max-h-[min(80vh,700px)] w-[min(94vw,560px)] overflow-hidden rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm">
      <div className="flex items-center gap-2 border-b border-border p-4">
        <Search className="size-5 text-muted-foreground" />
        <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} type="search"
          aria-label="Search drivers, constructors and races" placeholder={`Search ${year} drivers, teams, races…`}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
        <button type="button" onClick={() => dialog.current?.close()} className="rounded p-2 text-xs text-muted-foreground hover:text-white">Close</button>
      </div>
      <p className="px-4 pt-3 text-xs text-muted-foreground">Showing {year} first. Enter at least two characters to search all available seasons.</p>
      <div className="flex flex-wrap gap-1 px-4 pt-3" role="group" aria-label="Filter search results">
        {(["all", "Driver", "Constructor", "Race"] as const).map((filter) => (
          <button key={filter} type="button" aria-pressed={category === filter}
            onClick={() => setCategory(filter)}
            className={cn(
              "rounded-md px-3 py-2 text-xs transition-[color,background-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
              category === filter
                ? "bg-accent text-white shadow-[0_1px_0_rgba(255,255,255,0.08)_inset]"
                : "text-muted-foreground hover:bg-white/[0.06] hover:text-white",
            )}>
            {filter === "all" ? "All" : filter === "Race" ? "Races" : filter + "s"}
          </button>
        ))}
      </div>
      <div className="max-h-[55vh] overflow-y-auto p-2">
        {archiveLoading && <p className="p-3 text-sm text-muted-foreground" role="status">Searching other seasons…</p>}
        {archiveError && <p className="p-3 text-sm text-amber-300" role="status">Some seasons could not be searched. Reopen search to retry.</p>}
        {loading && <p className="p-3 text-sm text-muted-foreground" role="status">Loading search…</p>}
        {error && <p className="p-3 text-sm text-red-300" role="alert">Search is unavailable. Close and try again.</p>}
        {!loading && !error && results.length === 0 && <p className="p-3 text-sm text-muted-foreground">No results found.</p>}
        {results.map((item) => <Link key={item.detail + item.label} to={item.to}
          onClick={() => dialog.current?.close()}
          onMouseEnter={() => { void item.prefetch().catch(() => {}); }}
          onFocus={() => { void item.prefetch().catch(() => {}); }}
          className="block rounded-lg px-3 py-2.5 transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-accent focus-visible:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="block text-sm font-medium">{item.label}</span>
          <span className="block text-xs text-muted-foreground">{item.detail}</span>
        </Link>)}
      </div>
    </dialog>
  </>;
}
