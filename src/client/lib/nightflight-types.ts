// Shared domain types for Slipstream 3D Telemetry Studio
// Coordinate convention (Three.js right-handed Y-up):
//   F1 Telemetry (X, Y, Z in decimeters 0.1m) ->
//     x3d = (X - cx) * 0.1
//     y3d = (Z - minZ) * zScale   (vertical elevation)
//     z3d = -(Y - cy) * 0.1       (negated so top-down +Y view matches 2D broadcast maps)

export type NightFlightCameraMode = "orbit" | "tcam" | "cockpit" | "chase" | "heli";
/** Helicopter camera: metres behind, above and to the right of the car, and how fast it follows. Venues keep their buildings below this line of sight. */
export const HELI_CAM = { back: 36, up: 25, right: 15, follow: 2.6 } as const;

export type NightFlightAtmosphere = "midnight" | "dusk" | "daylight";

export type NightFlightAudioMode = "off" | "v6" | "v8" | "v10" | "surge";

/**
 * Who shares the track with the selected driver: nobody, one opponent, their teammate, a lap from another season,
 * every season's pole lap on this circuit, or the top 10.
 */
export type NightFlightLineup = "solo" | "battle" | "teammates" | "seasons" | "poles" | "all";

export interface NightFlightLayers {
  turnNumbers: boolean;
  pitLane: boolean;
  straightModeZones: boolean;
  architecture: boolean;
  racingLine: boolean;
}

export const DEFAULT_NIGHT_FLIGHT_LAYERS: NightFlightLayers = {
  turnNumbers: true,
  pitLane: true,
  straightModeZones: false, // Overlay, off so the tarmac stays clean
  architecture: true,
  racingLine: false, // Clean realistic tarmac by default; toggleable in Layers inspector
};

export const SECTOR_NEON_HEX = {
  1: "#ef4444", // Sector 1 Crimson
  2: "#0ea5e9", // Sector 2 Sky Blue
  3: "#f59e0b", // Sector 3 Amber Gold
} as const;

export interface TelemetrySample3D {
  timeSec: number;
  progress: number; // 0..1 normalized arc-length around closed spline
  x: number;
  y: number;
  z: number;
  speed: number;    // km/h
  throttle: number; // 0..100
  brake: number;    // 0..100
  gear: number;     // 0..8
  rpm: number;      // 0..15000
  drs: boolean;
  lateralM: number; // metres right of the centreline
}

/** One classified lap as the timing data lists it, before its telemetry is loaded. */
export interface NightFlightLapEntry {
  key: string; // "2025-VER": the same driver can be on track twice, once per season
  season: number;
  round: number;
  session: string;
  rank: number; // 1 = Pole / Leader
  driverId: string | null;
  driverCode: string;
  driverNumber: string | null; // from the race data; null when the API has none
  driverName: string;
  surname: string;
  teamName: string;
  teamColor: string;
  lapNumber: number;
  lapTimeSec: number;
  gapToPoleSec: number;
  s1Sec: number | null;
  s2Sec: number | null;
  s3Sec: number | null;
  compound: string | null;
}

export interface NightFlightDriverLap extends NightFlightLapEntry {
  samples: TelemetrySample3D[];
  /** The end of the lap before, up to the line: times run from below zero to 0. Empty when there is none. */
  runUp: TelemetrySample3D[];
  /** Rpm per km/h for each gear (index = gear), 0 where the lap never used it. */
  gearRatios: number[];
}

export interface SplineFrame3D {
  progress: number; // 0..1
  sMeters: number;  // 0..totalLengthM
  pos: [number, number, number];
  tangent: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
  sector: 1 | 2 | 3;
  curvature: number; // signed rad/m (+left / -right)
  speedHintKph: number;
  isStraightZone: boolean;
  /** Roll in radians: positive lifts the right-hand edge. Absent on flat circuits. */
  bank?: number;
}

export interface CircuitCorner3D {
  number: number;
  letter: string;
  label: string;
  progress: number;
  /** Lap progress where the car is out of the corner: the far edge of the apex window. Can pass 1 near the line. */
  exitProgress: number;
  distanceM: number;
  x: number;
  y: number;
  z: number;
  direction: "Left" | "Right" | "Chicane";
  apexSpeedKph: number | null;
  /** Pole lap speed about 25 m before and after the apex. Null when the pole lap has no sample that close. */
  entrySpeedKph: number | null;
  exitSpeedKph: number | null;
}

export interface StraightZone3D {
  id: number;
  startProgress: number;
  endProgress: number;
  lengthM: number;
}

export interface BuiltCircuit3D {
  frames: SplineFrame3D[];
  totalLengthM: number;
  trackHalfWidthM: number;
  /** Lap progress in and out of the road tunnel, where there is one. */
  tunnel?: [from: number, to: number];
  sectorBoundaries: [number, number]; // [s1EndProgress, s2EndProgress]
  corners: CircuitCorner3D[];
  pitLanePoints: Array<[number, number, number]>;
  straightZones: StraightZone3D[];
  longestStraight: {
    lengthM: number;
    label: string;
  };
  elevationSwingM: number;
  maxSpeedKph: number;
  origin: {
    cx: number;
    cy: number;
    minZ: number;
    scale: number;
    zScale: number;
  };
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    radius: number;
  };
}

export interface MiniMapCarDot {
  key: string;
  teamColor: string;
  progress: number;
  x: number;
  z: number;
  speedKph: number;
  isPrimary: boolean;
}

export interface NightFlightFrameSnapshot {
  /** Below zero during the run-up; the lap starts at the line. */
  lapTimeSec: number;
  totalLapSec: number;
  runUpSec: number;
  progress: number; // 0 during the run-up
  speedKph: number;
  throttle: number;
  brake: number;
  gear: number;
  rpm: number;
  drsActive: boolean;
  sector: 1 | 2 | 3;
  s1TimeSec: number | null;
  s2TimeSec: number | null;
  nextCorner: {
    number: number;
    label: string;
    direction: "Left" | "Right" | "Chicane";
    distanceM: number;
  } | null;
  carDots: MiniMapCarDot[];
  /** The one opponent of a duel; gaps are positive while the selected driver is ahead, and mean nothing before the line. */
  rival: { key: string; speedKph: number; gapSec: number; gapM: number } | null;
}

export interface NightFlightEngineHandle {
  resetOrbitView: () => void;
  setTopView: () => void;
  seekToProgress: (progress: number) => void;
  seekToTime: (timeSec: number) => void;
  jumpCorner: (delta: -1 | 1) => void;
  startRecording: () => boolean;
  stopRecording: () => Promise<Blob | null>;
  unlockAudio?: () => void;
}
