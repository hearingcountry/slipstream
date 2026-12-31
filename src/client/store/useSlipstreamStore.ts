import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";
import { DEFAULT_HOME_LAYOUT, sanitizeHomeLayout, type HomeLayout } from "@/lib/personal-home";
import { sanitizeRevealed, withRevealed } from "@/lib/spoiler-free";
import { DEFAULT_RENDER_QUALITY, type RenderQuality } from "@/lib/nightflight-quality";

export type TrackColorMode = "dominance" | "speed" | "gear" | "pedals";
export type TelemetrySyncMode = "distance" | "time";

interface SlipstreamState {
  // Active navigation & filters
  selectedSeason: number;
  /** Interface language. English until the reader picks Bahasa Indonesia. */
  language: Locale;
  /** 0 = no round picked yet this visit; links then fall back to the season's latest round. */
  selectedRound: number;
  selectedSession: string;
  /** Hides race winners and podiums until the user reveals a race. */
  spoilerFree: boolean;
  /** Rounds the reader revealed ("year:round"), shared by every surface. Cleared when spoiler-free is switched on again. */
  revealedRounds: readonly string[];
  /** Driver the reader follows (E01). Stored by driver id, on this device only. Null = nobody followed. */
  followedDriverId: string | null;
  /** Personal home (E06): order of summaries and chosen shortcuts. Device only. */
  homeLayout: HomeLayout;
  /** Podium guesses (E07), keyed "year:round" -> driver ids P1..P3. [] = skipped on purpose. This device only. */
  raceGuesses: Record<string, string[]>;
  /** Whether the 10-second beginner onboarding card was dismissed (P11). */
  onboardingSeen: boolean;

  // Race Explorer filters
  fuelCorrected: boolean;
  cleanLapsOnly: boolean;
  selectedRaceDrivers: string[];

  // Telemetry Lab state (shared with 2D Track Dominance Map & Cockpit)
  telemetryDrivers: string[];
  telemetryLaps: Record<string, number>;
  hoverDistance: number | null;
  showStraightModeZones: boolean;
  showCornerNumbers: boolean;
  showElevationCheck: boolean;
  showDirtyAirChannel: boolean;
  trackColorMode: TrackColorMode;
  /** 3D view quality preset; the default matches the look before presets existed. */
  renderQuality: RenderQuality;
  telemetrySyncMode: TelemetrySyncMode;
  telemetryZoomRange: [number, number] | null;

  // Actions
  setSeason: (year: number) => void;
  setLanguage: (locale: Locale) => void;
  setRound: (round: number) => void;
  setSession: (session: string) => void;
  setSpoilerFree: (val: boolean) => void;
  revealRound: (year: number, round: number) => void;
  setFollowedDriverId: (driverId: string | null) => void;
  setHomeLayout: (layout: HomeLayout) => void;
  /** Back to the default order and shortcuts. Does not touch the followed driver. */
  resetHomeLayout: () => void;
  setRaceGuess: (key: string, picks: string[] | null) => void;
  setOnboardingSeen: (val: boolean) => void;
  setFuelCorrected: (val: boolean) => void;
  setCleanLapsOnly: (val: boolean) => void;
  setSelectedRaceDrivers: (drivers: string[]) => void;
  toggleRaceDriver: (code: string) => void;
  setTelemetryDrivers: (drivers: string[]) => void;
  setTelemetryLap: (driverCode: string, lap: number) => void;
  setHoverDistance: (distance: number | null) => void;
  setShowStraightModeZones: (val: boolean) => void;
  setShowCornerNumbers: (val: boolean) => void;
  setShowElevationCheck: (val: boolean) => void;
  setShowDirtyAirChannel: (val: boolean) => void;
  setTrackColorMode: (mode: TrackColorMode) => void;
  setRenderQuality: (quality: RenderQuality) => void;
  setTelemetrySyncMode: (mode: TelemetrySyncMode) => void;
  setTelemetryZoomRange: (range: [number, number] | null) => void;
}

export const useSlipstreamStore = create<SlipstreamState>()(
  persist(
    (set) => ({
      selectedSeason: 2026,
      language: DEFAULT_LOCALE,
      selectedRound: 0,
      selectedSession: "Race",
      spoilerFree: false,
      revealedRounds: [],
      followedDriverId: null,
      homeLayout: DEFAULT_HOME_LAYOUT,
      raceGuesses: {},
      onboardingSeen: false,

      fuelCorrected: false,
      cleanLapsOnly: true,
      selectedRaceDrivers: [],

      telemetryDrivers: [],
      telemetryLaps: {},
      hoverDistance: null,
      showStraightModeZones: true,
      showCornerNumbers: true,
      showElevationCheck: false,
      showDirtyAirChannel: false,
      trackColorMode: "dominance",
      renderQuality: DEFAULT_RENDER_QUALITY,
      telemetrySyncMode: "distance",
      telemetryZoomRange: null,

      setSeason: (year) =>
        set((s) =>
          s.selectedSeason === year
            ? s
            : {
                selectedSeason: year,
                selectedRound: 0,
                selectedRaceDrivers: [],
                telemetryDrivers: [],
                telemetryLaps: {},
                hoverDistance: null,
                telemetryZoomRange: null,
              },
        ),
      setLanguage: (locale) => set({ language: locale }),
      setRound: (round) =>
        set((s) =>
          s.selectedRound === round
            ? s
            : {
                selectedRound: round,
                selectedRaceDrivers: [],
                telemetryDrivers: [],
                telemetryLaps: {},
                hoverDistance: null,
                telemetryZoomRange: null,
              },
        ),
      setSession: (session) =>
        set((s) =>
          s.selectedSession === session
            ? s
            : {
                selectedSession: session,
                telemetryLaps: {},
                hoverDistance: null,
                telemetryZoomRange: null,
              },
        ),
      setSpoilerFree: (val) => set((s) => (val && !s.spoilerFree ? { spoilerFree: true, revealedRounds: [] } : { spoilerFree: val })),
      revealRound: (year, round) => set((s) => ({ revealedRounds: withRevealed(s.revealedRounds, year, round) })),
      setFollowedDriverId: (driverId) => set({ followedDriverId: driverId }),
      setHomeLayout: (layout) => set({ homeLayout: sanitizeHomeLayout(layout) }),
      resetHomeLayout: () => set({ homeLayout: DEFAULT_HOME_LAYOUT }),
      setRaceGuess: (key, picks) =>
        set((s) => {
          const { [key]: _old, ...rest } = s.raceGuesses;
          return { raceGuesses: picks ? { ...rest, [key]: picks } : rest };
        }),
      setOnboardingSeen: (val) => set({ onboardingSeen: val }),
      setFuelCorrected: (val) => set({ fuelCorrected: val }),
      setCleanLapsOnly: (val) => set({ cleanLapsOnly: val }),
      setSelectedRaceDrivers: (drivers) => set({ selectedRaceDrivers: drivers }),
      toggleRaceDriver: (code) =>
        set((state) => {
          const exists = state.selectedRaceDrivers.includes(code);
          return {
            selectedRaceDrivers: exists
              ? state.selectedRaceDrivers.filter((d) => d !== code)
              : [...state.selectedRaceDrivers, code],
          };
        }),
      setTelemetryDrivers: (drivers) => set({ telemetryDrivers: drivers.slice(0, 3) }),
      setTelemetryLap: (driverCode, lap) =>
        set((state) => ({
          telemetryLaps: { ...state.telemetryLaps, [driverCode]: lap },
        })),
      setHoverDistance: (distance) =>
        set((state) => (state.hoverDistance === distance ? state : { hoverDistance: distance })),
      setShowStraightModeZones: (val) => set({ showStraightModeZones: val }),
      setShowCornerNumbers: (val) => set({ showCornerNumbers: val }),
      setShowElevationCheck: (val) => set({ showElevationCheck: val }),
      setShowDirtyAirChannel: (val) => set({ showDirtyAirChannel: val }),
      setTrackColorMode: (mode) => set({ trackColorMode: mode }),
      setRenderQuality: (quality) => set({ renderQuality: quality }),
      setTelemetrySyncMode: (mode) => set({ telemetrySyncMode: mode }),
      setTelemetryZoomRange: (range) => set({ telemetryZoomRange: range }),
    }),
    {
      name: "slipstream-preferences-v2",
      // Stored text can be old or hand-edited, so the layout is always rebuilt into a valid one.
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<SlipstreamState>),
        homeLayout: sanitizeHomeLayout((persisted as Partial<SlipstreamState> | undefined)?.homeLayout),
        revealedRounds: sanitizeRevealed((persisted as Partial<SlipstreamState> | undefined)?.revealedRounds),
      }),
      partialize: (state) => ({
        selectedSeason: state.selectedSeason,
        language: state.language,
        spoilerFree: state.spoilerFree,
        revealedRounds: state.revealedRounds,
        followedDriverId: state.followedDriverId,
        homeLayout: state.homeLayout,
        raceGuesses: state.raceGuesses,
        onboardingSeen: state.onboardingSeen,
        fuelCorrected: state.fuelCorrected,
        cleanLapsOnly: state.cleanLapsOnly,
        showStraightModeZones: state.showStraightModeZones,
        showCornerNumbers: state.showCornerNumbers,
        trackColorMode: state.trackColorMode,
        renderQuality: state.renderQuality,
      }),
    },
  ),
);
