// Shared API & Domain Contracts for Slipstream (Worker + Client + ETL)

export interface SeasonSummary {
  year: number;
  tiRepo: string;
  tiReleaseTag: string;
  totalRounds: number;
  championDriverId: string | null;
  championDriverName: string | null;
  championDriverCode: string | null;
  championConstructorId: string | null;
  championConstructorName: string | null;
  syncedAt: string;
}

export interface SearchHit {
  type: "Driver" | "Constructor" | "Race";
  label: string;
  detail: string;
  /** Path of the page in the app. */
  to: string;
}

export interface EntrantInfo {
  seasonYear: number;
  driverId: string;
  driverCode: string;
  driverNumber: number | null;
  firstName: string;
  lastName: string;
  fullName: string;
  nationalityCountryId: string | null;
  constructorId: string;
  teamName: string;
  teamColor: string;
  chassisName: string | null;
  engineManufacturer: string | null;
  roundsText: string | null;
  headshotUrl: string | null;
  driverImagePath: string | null;
  carImagePath: string | null;
}

export interface RaceSessionData {
  lapTiming: boolean;
  telemetry: boolean;
  teamRadio: boolean;
}

export interface RaceWeekendSchedule {
  fp1?: string;
  fp2?: string;
  fp3?: string;
  sq?: string;
  sprint?: string;
  quali?: string;
}

export interface DriverPenaltyPointIncident {
  points: number;
  expiryDate: string;
  grandPrix: string;
  reason: string;
}

export interface DriverPenaltyPointsEntry {
  driver: string;
  totalPoints: number;
  incidents: DriverPenaltyPointIncident[];
}

export type StewardDocCategory =
  | "decision"
  | "infringement"
  | "summons"
  | "classification"
  | "stewards"
  | "race_director"
  | "technical"
  | "transcript"
  | "other";

export interface StewardDocEntry {
  docNumber: number | null;
  title: string;
  category: StewardDocCategory;
  publishedTime: string | null;
  filename: string;
  url: string;
}

export interface StewardDocsResponse {
  year: number;
  eventSlug: string | null;
  eventName: string | null;
  documents: StewardDocEntry[];
}

export interface RaceSummary {
  id: number;
  seasonYear: number;
  round: number;
  slug: string;
  grandPrixId: string;
  officialName: string;
  shortName: string;
  circuitId: string;
  circuitName: string;
  placeName: string | null;
  countryId: string | null;
  circuitType: string | null;
  direction: string | null;
  date: string;
  time: string | null;
  laps: number | null;
  scheduledLaps: number | null;
  distanceKm: number | null;
  courseLengthKm: number | null;
  turns: number | null;
  hasSprint: boolean;
  schedule?: RaceWeekendSchedule | null;
  tiEventName: string | null;
  tiSessions: string[];
  tiRaceData: RaceSessionData | null;
  hasPitStops: boolean;
  overtakesCount: number | null;
  winnerDriverId: string | null;
  winnerDriverCode: string | null;
  winnerDriverName: string | null;
  winnerConstructorId: string | null;
  winnerTeamColor: string | null;
  poleDriverId: string | null;
  poleDriverCode: string | null;
  fastestLapDriverId: string | null;
  fastestLapDriverCode: string | null;
  fastestLapTime: string | null;
  circuitSvg: string | null;
}

export interface RaceResultRow {
  positionDisplayOrder: number;
  positionNumber: number | null;
  positionText: string;
  driverId: string;
  driverCode: string;
  driverName: string;
  driverNumber: number | null;
  constructorId: string;
  teamName: string;
  teamColor: string;
  laps: number | null;
  timeText: string | null;
  timeMillis: number | null;
  gapText: string | null;
  gapMillis: number | null;
  intervalText: string | null;
  reasonRetired: string | null;
  points: number;
  gridPosition: number | null;
  gridPositionText?: string | null;
  gridPenaltyPositions?: number | null;
  gridPenaltyReason?: string | null;
  positionsGained: number | null;
  fastestLap: boolean;
  fastestLapTime: string | null;
  /** Shared car or second car (until 1964). */
  note?: string;
}

export interface QualifyingResultRow {
  positionDisplayOrder: number;
  positionNumber: number | null;
  positionText: string;
  driverId: string;
  driverCode: string;
  driverName: string;
  driverNumber: number | null;
  constructorId: string;
  teamName: string;
  teamColor: string;
  q1Text: string | null;
  q1Millis: number | null;
  q2Text: string | null;
  q2Millis: number | null;
  q3Text: string | null;
  q3Millis: number | null;
  bestMillis: number | null;
  gapMillis: number | null;
  laps: number | null;
}

export interface DriverStandingRound {
  round: number;
  position: number;
  driverId: string;
  driverCode: string;
  driverName: string;
  constructorId: string;
  teamName: string;
  teamColor: string;
  points: number;
  wins: number;
}

export interface ConstructorStandingRound {
  round: number;
  position: number;
  constructorId: string;
  teamName: string;
  teamColor: string;
  points: number;
  wins: number;
  /** Other entries of the same chassis with another engine (until 1985). */
  note?: string;
}

export interface DhlPitStopRow {
  round: number;
  raceShortName?: string;
  position: number;
  driverId: string | null;
  driverCode: string | null;
  driverSurname: string;
  constructorId: string | null;
  teamName: string;
  teamColor: string;
  lap: number;
  durationSec: number;
  dhlPoints: number;
}

export interface FiaPitStopRow {
  round: number;
  driverId: string;
  driverCode: string;
  driverName: string;
  constructorId: string;
  teamName: string;
  teamColor: string;
  stopNumber: number;
  lap: number;
  pitLaneTimeSec: number | null;
  pitLaneTimeText: string | null;
}

export interface DotdRow {
  position: number;
  driverId: string;
  driverCode: string;
  driverName: string;
  constructorId: string;
  teamColor: string;
  percentage: number | null;
}

export interface TeammateH2H {
  constructorId: string;
  teamName: string;
  teamColor: string;
  driverA: {
    driverId: string;
    driverCode: string;
    driverName: string;
    qualiWins: number;
    raceWins: number;
    points: number;
    avgFinish: number | null;
  };
  driverB: {
    driverId: string;
    driverCode: string;
    driverName: string;
    qualiWins: number;
    raceWins: number;
    points: number;
    avgFinish: number | null;
  };
  sharedQualiRounds: number;
  sharedRaceRounds: number;
}

export interface PowerUnitSummary {
  engineManufacturer: string;
  color: string;
  teams: Array<{ constructorId: string; teamName: string; teamColor: string }>;
  points: number;
  wins: number;
  poles: number;
  podiums: number;
  totalLaps: number;
  finishedStarts: number;
  totalStarts: number;
  completionRate: number;
}

export interface SeasonMatrixDriver {
  driverId: string;
  driverCode: string;
  driverName: string;
  constructorId: string;
  teamColor: string;
  totalPoints: number;
  finalPosition: number;
  rounds: Record<
    number,
    {
      positionNumber: number | null;
      positionText: string;
      points: number;
      gridPosition: number | null;
      fastestLap: boolean;
      reasonRetired: string | null;
    }
  >;
}

export interface SeasonOverviewResponse {
  season: SeasonSummary;
  kpis: {
    wdcLeader: { driverId: string; code: string; name: string; teamName: string; teamColor: string; points: number; wins: number } | null;
    wccLeader: { constructorId: string; name: string; teamColor: string; points: number; wins: number } | null;
    mostPoles: { driverId: string; code: string; name: string; teamColor: string; poles: number } | null;
    fastestPitStop: { driverSurname: string; teamName: string; teamColor: string; durationSec: number; round: number; raceShortName: string } | null;
    totalOvertakes: number;
    totalDnfs: number;
  };
  races: RaceSummary[];
  entrants: EntrantInfo[];
  driverStandingsFinal: DriverStandingRound[];
  constructorStandingsFinal: ConstructorStandingRound[];
  driverProgression: DriverStandingRound[];
  constructorProgression: ConstructorStandingRound[];
  resultsMatrix: SeasonMatrixDriver[];
  teammateH2H: TeammateH2H[];
  dhlTeamSummary: Array<{
    constructorId: string | null;
    teamName: string;
    teamColor: string;
    dhlPoints: number;
    fastestSec: number;
    medianSec: number;
    avgSec: number;
    stopCount: number;
    durations: number[];
  }>;
  reliability: Array<{
    constructorId: string;
    teamName: string;
    teamColor: string;
    finished: number;
    dnf: number;
    dsq: number;
    dns: number;
    completionRate: number;
  }>;
  powerUnitSummary?: PowerUnitSummary[];
}

export interface PirelliAllocationInfo {
  hard: string;   // e.g. "C1".."C4"
  medium: string; // e.g. "C2".."C5"
  soft: string;   // e.g. "C3".."C6"
  era?: string | null;
  sourceUrl?: string | null;
}

export interface RaceDetailResponse {
  season: SeasonSummary;
  race: RaceSummary;
  entrants: EntrantInfo[];
  raceResults: RaceResultRow[];
  sprintResults: RaceResultRow[];
  qualifyingResults: QualifyingResultRow[];
  sprintQualifyingResults: QualifyingResultRow[];
  pitStopsDhl: DhlPitStopRow[];
  pitStopsFia: FiaPitStopRow[];
  driverOfTheDay: DotdRow[];
  pirelliAllocation?: PirelliAllocationInfo | null;
}

// ============================================================
// TracingInsights Session & Telemetry Types (Edge-Cached Proxy)
// ============================================================

export interface TiDriverEntry {
  driver: string;
  team: string;
  dn: string;
  fn: string;
  ln: string;
  tc: string;
  url?: string;
}

export interface TiSessionInfo {
  t0_date: string;
  session_start_time: number;
  total_laps: number | null;
  track_status: {
    Time: number[];
    Status: string[];
    Message: string[];
  };
  session_status?: {
    Time: number[];
    Status: string[];
  };
  session_info?: Record<string, unknown>;
}

export interface TiWeather {
  wT: number[];
  wAT: number[];
  wH: number[];
  wP: number[];
  wR: Array<number | boolean>;
  wTT: number[];
  wWD: number[];
  wWS: number[];
}

export interface TiSessionLaptimesRaw {
  time: Array<number | string | null>;
  lap: Array<number | string | null>;
  compound: Array<string | null>;
  stint: Array<number | string | null>;
  s1: Array<number | string | null>;
  s2: Array<number | string | null>;
  s3: Array<number | string | null>;
  /** Compressed OpenF1 mini-sector digit strings ("0"=Yellow, "1"=Green, "3"=Purple, "5"=Pit) or number[] */
  ms1?: Array<string | number[] | null>;
  ms2?: Array<string | number[] | null>;
  ms3?: Array<string | number[] | null>;
  /** Qualifying segment ("Q1" | "Q2" | "Q3" | "SQ1" | "SQ2" | "SQ3") */
  qs?: Array<string | null>;
  life: Array<number | string | null>;
  pos: Array<number | string | null>;
  status: Array<string | null>;
  pb: Array<boolean | string | null>;
  sesT: Array<number | string | null>;
  drv: Array<string | null>;
  dNum: Array<string | number | null>;
  pout: Array<number | string | null>;
  pin: Array<number | string | null>;
  vi1?: Array<number | string | null>;
  vi2?: Array<number | string | null>;
  vfl?: Array<number | string | null>;
  vst?: Array<number | string | null>;
  fresh?: Array<boolean | string | null>;
  team?: Array<string | null>;
  lST?: Array<number | string | null>;
  lSD?: Array<string | null>;
  del?: Array<boolean | string | null>;
  delR?: Array<string | null>;
  wAT?: Array<number | string | null>;
  wTT?: Array<number | string | null>;
  wR?: Array<boolean | number | string | null>;
}

export interface SessionLapsBundleResponse {
  seasonYear: number;
  round: number;
  eventName: string;
  session: string;
  releaseTag: string;
  drivers: TiDriverEntry[];
  sessionInfo: TiSessionInfo | null;
  weather: TiWeather | null;
  laps: TiSessionLaptimesRaw;
}

export interface TiOvertakesRaw {
  format?: number;
  algo?: number;
  source?: string;
  year?: number;
  event?: string;
  session?: string;
  loops?: number[];
  drivers?: string[];
  events?: {
    t?: number[];
    lap?: number[];
    /** Overtaker index into drivers[] (real 2026 schema) */
    a?: Array<number | string>;
    /** Overtaken index into drivers[] (real 2026 schema) */
    b?: Array<number | string>;
    /** Sector index (0=Start, 1..3) */
    s?: number[];
    /** Mini-sector timing loop index */
    m?: number[];
    /** Exclusion code: 0 = official counted pass; 1-10 = excluded (pit/SC/flicker/etc.) */
    x?: number[];
    // Legacy fallback fields
    overtaker?: Array<number | string>;
    overtaken?: Array<number | string>;
    pos?: number[];
    loop?: number[];
    [key: string]: unknown;
  };
  totals?: {
    made?: number[];
    lost?: number[];
    [key: string]: unknown;
  };
}

export interface TiCornersRaw {
  CornerNumber?: number[];
  X?: number[];
  Y?: number[];
  Angle?: number[];
  Distance?: number[];
  Rotation?: number;
  Section?: Array<string | number>;
  SectionType?: string[];
  SectionStartPercent?: number[];
  SectionEndPercent?: number[];
  SectionStartDistance?: number[];
  SectionEndDistance?: number[];
  CornerLetter?: string[];
  CornerLabel?: string[];
  MVDistance?: number[];
  CircuitKey?: number;
  LayoutYear?: number;
  CircuitName?: string;
  Location?: string;
  CountryName?: string;
  PitLossNormal?: number;
  PitLossSC?: number;
  PitLossVSC?: number;
  TrackX?: number[];
  TrackY?: number[];
  TrackTime?: number[];
  MiniSectorIndex?: number[];
  PitLaneX?: number[];
  PitLaneY?: number[];
  SectorX?: number[];
  SectorY?: number[];
  MarshalSectorNumber?: number[];
  MarshalSectorX?: number[];
  MarshalSectorY?: number[];
  OvertakeDetectionX?: number[];
  OvertakeDetectionY?: number[];
  OvertakeActivationX?: number[];
  OvertakeActivationY?: number[];
  StraightModeZoneNumber?: number[];
  StraightModeStartX?: number[];
  StraightModeStartY?: number[];
  StraightModeEndX?: number[];
  StraightModeEndY?: number[];
  StraightModeLowGripZoneNumber?: number[];
  StraightModeLowGripStartX?: number[];
  StraightModeLowGripStartY?: number[];
  StraightModeLowGripEndX?: number[];
  StraightModeLowGripEndY?: number[];
  [key: string]: unknown;
}

export interface TiRcmRaw {
  time: string[];
  cat: string[];
  msg: string[];
  status: Array<string | null>;
  flag: Array<string | null>;
  scope: Array<string | null>;
  sector: Array<number | string | null>;
  dNum: Array<string | number | null>;
  lap: Array<number | string | null>;
}

export interface RadioSearchClip {
  id: string;
  seasonYear: number;
  round: number | null;
  raceName: string | null;
  /** TracingInsights session name, e.g. "Qualifying". */
  session: string;
  /** Local date of the recording, YYYY-MM-DD. */
  date: string;
  driverId: string | null;
  driverCode: string | null;
  driverName: string | null;
  teamColor: string | null;
  transcript: string;
  /** "mikcil" (published dataset) or "whisper" (made by this project). */
  source: string;
  audioPath: string | null;
}

export interface RadioSearchResponse {
  total: number;
  page: number;
  pageSize: number;
  clips: RadioSearchClip[];
}

export interface TiTeamRadioRaw {
  transcripts?: Record<string, string>;
  /** Where this session's transcripts come from: "mikcil", "whisper" or both. */
  transcriptSources?: string[];
  /** Columnar format used by real TracingInsights/2026 team_radio.json */
  drv?: string[];
  dNum?: Array<string | number>;
  date?: string[];
  file?: string[];
  url?: string[];
  /** Legacy array-of-objects fallback */
  clips?: Array<{
    driver: string;
    driver_number?: string | number;
    date?: string;
    utc?: string;
    path?: string;
    file?: string;
    url?: string;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

export interface TiTelemetryPayload {
  tel: {
    time: number[];
    rpm: number[];
    speed: number[];
    gear: number[];
    throttle: number[];
    brake: Array<number | boolean>;
    drs: number[];
    distance: number[];
    rel_distance: number[];
    DriverAhead?: Array<string | null>;
    DistanceToDriverAhead?: Array<number | null>;
    acc_x?: Array<number | null>;
    acc_y?: Array<number | null>;
    acc_z?: Array<number | null>;
    x: number[];
    y: number[];
    z?: Array<number | null>;
    dataKey?: string;
  };
}

// ============================================================
// v3 Multi-Era Cross-Season Compare, Driver Dossier & World Atlas
// ============================================================

export interface CircuitSeasonRaceOption {
  seasonYear: number;
  round: number;
  shortName: string;
  officialName: string;
  date: string;
  tiEventName: string | null;
  tiSessions: string[];
  poleDriverCode: string | null;
  poleTimeText: string | null;
  poleTimeMillis: number | null;
  winnerDriverCode: string | null;
  winnerDriverName: string | null;
  winnerTeamColor: string | null;
  fastestLapTime: string | null;
}

export interface CircuitRacesResponse {
  circuitId: string;
  circuitName: string;
  races: CircuitSeasonRaceOption[];
}

export interface DriverSeasonProfile {
  driverId: string;
  driverCode: string;
  driverName: string;
  seasonYear: number;
  constructorId: string;
  teamName: string;
  teamColor: string;
  driverNumber: number | null;
  headshotUrl: string | null;
  driverImagePath: string | null;
  carImagePath: string | null;
  finalPosition: number | null;
  points: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  starts: number;
  finished: number;
  dnfs: number;
  pointsPerStart: number;
  avgQualiPos: number | null;
  avgFinishPos: number | null;
  avgPositionsGained: number | null;
  completionRate: number;
  radar: {
    qualiPace: number;       // 0..100
    raceFinish: number;      // 0..100
    pointsEfficiency: number;// 0..100
    podiumRate: number;      // 0..100
    racecraft: number;       // 0..100
    reliability: number;     // 0..100
  };
  progression: Array<{
    round: number;
    raceShortName: string;
    points: number;
    position: number;
    finishPos: number | null;
    finishText: string;
  }>;
}

export interface SharedCircuitDuel {
  circuitId: string;
  circuitName: string;
  countryId: string | null;
  roundA: number;
  roundB: number;
  raceShortNameA: string;
  raceShortNameB: string;
  tiSessionsA: string[];
  tiSessionsB: string[];
  qualiPosA: number | null;
  qualiPosB: number | null;
  qualiBestMillisA: number | null;
  qualiBestMillisB: number | null;
  qualiBestTextA: string | null;
  qualiBestTextB: string | null;
  qualiDeltaMs: number | null; // B - A (negative = B faster)
  finishPosA: number | null;
  finishPosB: number | null;
  finishTextA: string | null;
  finishTextB: string | null;
  pointsA: number;
  pointsB: number;
  gridPosA: number | null;
  gridPosB: number | null;
}

export interface CrossSeasonCompareResponse {
  driverA: DriverSeasonProfile;
  driverB: DriverSeasonProfile;
  sharedCircuits: SharedCircuitDuel[];
  availableDrivers: Array<{
    driverId: string;
    driverCode: string;
    driverName: string;
    seasons: number[];
    latestTeamColor: string;
  }>;
}

/** Stored as JSON on the constructors table by the season sync. Source: F1DB. */
export interface ConstructorHistory {
  /** All-time totals under this name only. */
  totals: { championships: number; wins: number; podiums: number; poles: number; starts: number };
  firstYear: number | null;
  /** The names this team has raced under, oldest first. Empty when it never changed name. */
  lineage: Array<{ constructorId: string; name: string; yearFrom: number; yearTo: number | null }>;
  /** One row per season across the lineage. Position is null when unclassified or excluded. */
  seasons: Array<{
    year: number;
    constructorId: string;
    name: string;
    position: number | null;
    points: number;
    wins: number;
  }>;
}

export interface ConstructorHistoryResponse {
  constructorId: string;
  countryId: string | null;
  /** Null until a season sync has filled it. */
  history: ConstructorHistory | null;
}

export interface DriverDossierResponse {
  driver: {
    driverId: string;
    code: string;
    fullName: string;
    firstName: string;
    lastName: string;
    permanentNumber: number | null;
    nationalityCountryId: string | null;
    dateOfBirth: string | null;
  };
  careerTotals: {
    seasonsSynced: number;
    starts: number;
    points: number;
    wins: number;
    podiums: number;
    poles: number;
    fastestLaps: number;
    dnfs: number;
    bestChampionshipPos: number | null;
    championships: number;
    avgFinish: number | null;
    avgQuali: number | null;
  };
  seasons: DriverSeasonProfile[];
  circuitStats: Array<{
    circuitId: string;
    circuitName: string;
    starts: number;
    wins: number;
    podiums: number;
    poles: number;
    bestFinish: number | null;
    avgFinish: number | null;
    totalPoints: number;
    latestYear: number;
    latestRound: number;
  }>;
}

export interface CircuitContractInfo {
  id: string;
  name: string;
  expiry: number | null;
  status: string; // "New" | "Final Year" | "Rotation" | "Standard"
  type: string | null;
  notes: string | null;
  sourceUrl: string | null;
}

export interface CircuitEraPolePoint {
  year: number;
  round: number;
  poleMillis: number | null;
  poleText: string | null;
  poleDriverCode: string | null;
  poleTeamColor: string | null;
  winnerDriverCode: string | null;
  winnerTeamColor: string | null;
  /** Overtakes recorded for this race (TracingInsights); null when not indexed. */
  overtakesCount: number | null;
  /** FIA pit stops in this race; null when none are recorded. */
  pitStopCount: number | null;
  /** Mean pit-lane time per FIA stop in seconds; null when no stop has a time. */
  pitLaneAvgSec: number | null;
}

export interface CircuitAtlasEntry {
  circuitId: string;
  bacingerId: string | null;
  name: string;
  fullName: string;
  placeName: string | null;
  countryId: string | null;
  circuitType: string | null;
  direction: string | null;
  lengthKm: number | null;
  turns: number | null;
  latitude: number | null;
  longitude: number | null;
  altitudeM: number | null;
  openedYear: number | null;
  round: number;
  date: string;
  shortName: string;
  officialName: string;
  hasSprint: boolean;
  winnerDriverCode: string | null;
  winnerDriverName: string | null;
  winnerTeamColor: string | null;
  poleDriverCode: string | null;
  fastestLapTime: string | null;
  overtakesCount: number | null;
  svgMarkup: string | null;
  contract: CircuitContractInfo | null;
  pirelliAllocation: PirelliAllocationInfo | null;
  eraEvolution: CircuitEraPolePoint[];
}

export interface CircuitAtlasResponse {
  seasonYear: number;
  totalRounds: number;
  totalFlightDistanceKm: number;
  legs: Array<{
    fromRound: number;
    toRound: number;
    fromName: string;
    toName: string;
    fromCoords: [number, number]; // [lon, lat]
    toCoords: [number, number];   // [lon, lat]
    distanceKm: number;
  }>;
  circuits: CircuitAtlasEntry[];
  contractsAttribution: string;
}
