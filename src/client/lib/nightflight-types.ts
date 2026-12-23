// Shared domain types for Slipstream 3D Telemetry Studio
// Coordinate convention (Three.js right-handed Y-up):
//   F1 Telemetry (X, Y, Z in decimeters 0.1m) ->
//     x3d = (X - cx) * 0.1
//     y3d = (Z - minZ) * zScale   (vertical elevation)
//     z3d = -(Y - cy) * 0.1       (negated so top-down +Y view matches 2D broadcast maps)

export type NightFlightMode = "track" | "onboard";

export type NightFlightCameraMode = "orbit" | "tcam" | "cockpit" | "chase" | "heli";

export type NightFlightAtmosphere = "midnight" | "dusk" | "daylight";

export type NightFlightAudioMode = "off" | "v6" | "v8" | "v10" | "surge";

/** Who shares the track: only the selected driver, one opponent, or the whole top 10 as ghosts. */
export type NightFlightLineup = "solo" | "battle" | "all";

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

export interface NightFlightDriverLap {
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
  samples: TelemetrySample3D[];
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
  distanceM: number;
  x: number;
  y: number;
  z: number;
  direction: "Left" | "Right" | "Chicane";
  apexSpeedKph: number | null;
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
  driverCode: string;
  teamColor: string;
  progress: number;
  x: number;
  z: number;
  speedKph: number;
  isPrimary: boolean;
}

export interface NightFlightFrameSnapshot {
  mode: NightFlightMode;
  lapTimeSec: number;
  totalLapSec: number;
  progress: number;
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
  /** Battle opponent; gaps are positive while the selected driver is ahead. */
  rival: { driverCode: string; speedKph: number; gapSec: number; gapM: number } | null;
}

export interface NightFlightEngineHandle {
  resetOrbitView: () => void;
  setTopView: () => void;
  seekToProgress: (progress: number) => void;
  seekToTime: (timeSec: number) => void;
  jumpCorner: (delta: -1 | 1) => void;
  startRecording: () => boolean;
  stopRecording: () => Promise<Blob | null>;
}
