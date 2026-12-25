import {
  ArrowRightLeft,
  Gauge,
  Layers,
  Play,
  Radio,
  SlidersHorizontal,
  Timer,
  Trophy,
  type AppIconComponent,
} from "@/components/ui/icons";
import { FIRST_PIT_STOP_SEASON, hasLapData } from "@shared/f1-constants";
import type { MessageKey } from "@/lib/i18n";

/** The groups of the Race Weekend page, in display order. Circuit has no tab: its 3D link lives in the sidebar. */
export const RACE_GROUPS = [
  { id: "overview", label: "Overview" },
  { id: "replay", label: "Replay" },
  { id: "strategy", label: "Strategy" },
  { id: "analysis", label: "Analysis" },
  { id: "circuit", label: "Circuit" },
] as const;

export type RaceGroupId = (typeof RACE_GROUPS)[number]["id"];

/** The views of the Race Weekend page, listed in group order. The sidebar sub-list and the in-page tab bar both read this. `label` is an i18n key. */
export const RACE_VIEWS = [
  { id: "result", label: "view.result", icon: Trophy, color: "text-yellow-400", group: "overview" },
  { id: "replay", label: "view.replay", icon: Play, color: "text-rose-400", group: "replay" },
  { id: "radio-control", label: "view.radio-control", icon: Radio, color: "text-sky-400", group: "replay" },
  { id: "strategy", label: "view.strategy", icon: Layers, color: "text-red-400", group: "strategy" },
  { id: "overtakes-pits", label: "view.overtakes-pits", icon: ArrowRightLeft, color: "text-emerald-400", group: "strategy" },
  { id: "simulator", label: "view.simulator", icon: SlidersHorizontal, color: "text-amber-400", group: "strategy" },
  { id: "pace", label: "view.pace", icon: Timer, color: "text-orange-400", group: "analysis" },
  { id: "speed-weather", label: "view.speed-weather", icon: Gauge, color: "text-cyan-400", group: "analysis" },
] as const satisfies readonly { id: string; label: MessageKey; icon: AppIconComponent; color: string; group: RaceGroupId }[];

export type RaceViewId = (typeof RACE_VIEWS)[number]["id"];

export type RaceViewItem = { id: RaceViewId; label: MessageKey; icon: AppIconComponent; color: string; group: RaceGroupId };

export const DEFAULT_RACE_VIEW: RaceViewId = "result";

/** The views a season has data for. Before 2018 that is the result and, from 1994, pit stops. */
export function raceViewsFor(year: number): readonly RaceViewItem[] {
  if (hasLapData(year)) return RACE_VIEWS;
  return RACE_VIEWS.filter((v) => v.id === "result" || (v.id === "overtakes-pits" && year >= FIRST_PIT_STOP_SEASON)).map(
    (v) => (v.id === "overtakes-pits" ? { ...v, label: "view.pit-stops" } : v),
  );
}

/** Unknown values, views without data and the legacy `results-feed` fall back to the default view. */
export function parseRaceView(raw: string | null, year: number): RaceViewId {
  return raceViewsFor(year).find((v) => v.id === raw)?.id ?? DEFAULT_RACE_VIEW;
}
