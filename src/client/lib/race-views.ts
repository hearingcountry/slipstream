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

/** The views of the Race Weekend page. The sidebar sub-list and the in-page tab bar both read this. */
export const RACE_VIEWS = [
  { id: "result", label: "Result", icon: Trophy, color: "text-yellow-400" },
  { id: "strategy", label: "Strategy", icon: Layers, color: "text-red-400" },
  { id: "pace", label: "Pace & gaps", icon: Timer, color: "text-orange-400" },
  { id: "overtakes-pits", label: "Overtakes & pits", icon: ArrowRightLeft, color: "text-emerald-400" },
  { id: "speed-weather", label: "Speed & weather", icon: Gauge, color: "text-cyan-400" },
  { id: "radio-control", label: "Radio & race control", icon: Radio, color: "text-sky-400" },
  { id: "replay", label: "Replay", icon: Play, color: "text-rose-400" },
  { id: "simulator", label: "Simulator", icon: SlidersHorizontal, color: "text-amber-400" },
] as const satisfies readonly { id: string; label: string; icon: AppIconComponent; color: string }[];

export type RaceViewId = (typeof RACE_VIEWS)[number]["id"];

export const DEFAULT_RACE_VIEW: RaceViewId = "result";

/** The views a season has data for. Before 2018 that is the result and, from 1994, pit stops. */
export function raceViewsFor(year: number): readonly { id: RaceViewId; label: string; icon: AppIconComponent; color: string }[] {
  if (hasLapData(year)) return RACE_VIEWS;
  return RACE_VIEWS.filter((v) => v.id === "result" || (v.id === "overtakes-pits" && year >= FIRST_PIT_STOP_SEASON)).map(
    (v) => (v.id === "overtakes-pits" ? { ...v, label: "Pit stops" } : v),
  );
}

/** Unknown values, views without data and the legacy `results-feed` fall back to the default view. */
export function parseRaceView(raw: string | null, year: number): RaceViewId {
  return raceViewsFor(year).find((v) => v.id === raw)?.id ?? DEFAULT_RACE_VIEW;
}
