import { FIRST_CONSTRUCTORS_SEASON } from "./f1-constants";
import type { SeasonOverviewResponse } from "./types";

const formatPoints = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** Same-origin URL of a TracingInsights image, optionally resized by the Worker. */
export function tiAssetUrl(year: number, relativePath: string, width?: number): string {
  const path = relativePath.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
  return `/api/v1/assets/ti/${year}/${path}${width ? `?w=${width}` : ""}`;
}

/** Champion banner classes, shared by the React banner and the Worker's first paint so nothing shifts. */
export const HERO = {
  header: "flex flex-wrap items-center justify-between gap-x-3 gap-y-1",
  title: "text-lg font-semibold tracking-tight text-white sm:text-xl",
  meta: "text-sm text-muted-foreground",
  // Both banners keep one fixed height. Phones put them side by side so the tab bar stays near the first screen; sm stacks, lg goes side by side.
  grid: "grid grid-cols-2 gap-3 sm:grid-cols-1 sm:gap-4 lg:grid-cols-2",
  // Before 1958 there is no constructors' banner, so the champion takes the full width.
  gridSingle: "grid",
  banner: "group @container relative isolate flex h-[22rem] flex-col justify-end overflow-hidden rounded-2xl p-5 text-white sm:h-[24rem] sm:p-8",
  teamBanner: "group @container relative isolate flex h-[22rem] flex-col overflow-hidden rounded-2xl p-5 text-white sm:h-[24rem] sm:p-8",
  teamName: "mt-1 text-[12cqi] leading-[0.95] font-extrabold tracking-[-0.04em] uppercase sm:text-[8cqi] lg:text-[9cqi]",
  teamStats: "flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm text-zinc-200 sm:text-lg",
  number: "absolute -top-4 left-3 -z-10 text-[11rem] leading-none font-extrabold tracking-tighter text-white/10 tabular-nums sm:-top-8 sm:text-[17rem]",
  // 2024+ portraits are full-body cutouts; older ones are square studio photos that need a faded edge.
  cutout: "absolute top-5 right-0 -z-10 h-[190%] w-auto max-w-none sm:right-[8cqi]",
  photo: "absolute inset-y-0 right-0 -z-10 h-full w-full object-cover object-top [mask-image:linear-gradient(to_right,transparent,black_60%)] sm:w-3/5",
  // Phones: the name sits about halfway up the banner, over the photo, so the shade is darker there; sm and up keep the old stops.
  shade: "absolute inset-0 -z-10 bg-linear-to-t from-black/90 via-black/60 via-60% to-transparent to-75% sm:via-black/35 sm:via-40%",
  label: "text-sm font-semibold sm:text-lg",
  first: "mt-1 block text-2xl leading-none font-semibold sm:text-4xl",
  last: "block text-[13.5cqi] leading-[0.95] font-extrabold tracking-[-0.04em] uppercase sm:text-[12cqi] lg:text-[10.5cqi]",
  stats: "mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm text-zinc-200 sm:text-lg",
  points: "text-3xl font-bold text-white tabular-nums sm:text-5xl",
} as const;

export const heroBackground = (color: string) =>
  `linear-gradient(115deg, color-mix(in oklab, ${color} 25%, #101011), color-mix(in oklab, ${color} 80%, #101011))`;

/** English banner text. The Worker's static first paint uses it; the React header passes a translator. */
export const HEADLINE_EN = {
  title: "{year} season",
  finalAfter: "Final after {rounds} rounds",
  noConstructorsTitle: " · No constructors’ title before {year}",
  afterRounds: "After {done} of {total} rounds",
  driversChampion: "Drivers’ champion",
  driversLeader: "Drivers’ championship leader",
  clearOf: "{gap} clear of {name}",
  level: "Level with {name}",
  win: "{n} win",
  wins: "{n} wins",
  constructorsChampion: "Constructors’ champion",
  constructorsLeader: "Constructors’ championship leader",
} as const;
export type HeadlineKey = keyof typeof HEADLINE_EN;
export type HeadlineText = (key: HeadlineKey, vars?: Record<string, string | number>) => string;

export const englishHeadlineText: HeadlineText = (key, vars) =>
  HEADLINE_EN[key].replace(/\{(\w+)\}/g, (match, name: string) => (vars && name in vars ? String(vars[name]) : match));

/**
 * Banner content shared by the React header and the Worker's static first paint, so both match.
 * `hideLatest` leaves the latest round out while its result is hidden, so "Final" and the round count do not give it away.
 */
export function seasonHeadline({ season, races, entrants, kpis, driverStandingsFinal }: SeasonOverviewResponse, text: HeadlineText = englishHeadlineText, hideLatest = false) {
  // Same rule as latestResultRound in client/lib/spoiler-free.ts; shared code cannot import from the client.
  const latest = hideLatest ? Math.max(0, ...races.filter((race) => race.winnerDriverId != null).map((race) => race.round)) : -1;
  const completed = races.filter((race) => race.winnerDriverId != null && race.round !== latest);
  const isComplete = season.totalRounds > 0 && completed.length >= season.totalRounds;
  const leader = kpis.wdcLeader;
  const runnerUp = driverStandingsFinal.slice().sort((x, y) => x.position - y.position)[1];
  const team = kpis.wccLeader;
  const stints = entrants.filter((e) => e.driverId === leader?.driverId);
  const entrant = stints.find((e) => e.driverImagePath) ?? stints[0];
  const [first = "", ...rest] = (leader?.name ?? "").split(" ");
  const gap = leader && runnerUp ? leader.points - runnerUp.points : null;
  return {
    completed,
    isComplete,
    title: text("title", { year: season.year }),
    meta: isComplete
      ? `${text("finalAfter", { rounds: season.totalRounds })}${season.year < FIRST_CONSTRUCTORS_SEASON ? text("noConstructorsTitle", { year: FIRST_CONSTRUCTORS_SEASON }) : ""}`
      : text("afterRounds", { done: completed.length, total: season.totalRounds }),
    champion: leader && {
      driverId: leader.driverId,
      color: leader.teamColor,
      label: text(isComplete ? "driversChampion" : "driversLeader"),
      firstName: entrant?.firstName || first,
      lastName: entrant?.lastName || rest.join(" ") || first,
      number: entrant?.driverNumber ?? null,
      image: entrant?.driverImagePath
        ? { src: tiAssetUrl(season.year, entrant.driverImagePath, 640), cutout: entrant.driverImagePath.endsWith(".webp") }
        : null,
      points: formatPoints.format(leader.points),
      wins: text(leader.wins === 1 ? "win" : "wins", { n: leader.wins }),
      teamName: leader.teamName,
      gap: gap == null ? null : gap > 0 ? text("clearOf", { gap: formatPoints.format(gap), name: runnerUp!.driverName }) : text("level", { name: runnerUp!.driverName }),
    },
    constructor: team && {
      constructorId: team.constructorId,
      color: team.teamColor,
      label: text(isComplete ? "constructorsChampion" : "constructorsLeader"),
      name: team.name,
      points: formatPoints.format(team.points),
      wins: text(team.wins === 1 ? "win" : "wins", { n: team.wins }),
    },
  };
}
