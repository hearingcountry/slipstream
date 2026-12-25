import { OpenAPIHono, z } from "@hono/zod-openapi";

// ============================================================
// Shared OpenAPIHono Factory & Validation Error Formatting
// ============================================================

export function formatZodError(error: {
  issues?: ReadonlyArray<{ path?: ReadonlyArray<PropertyKey>; message?: string }>;
}): string {
  const issues = error.issues ?? [];
  if (issues.length === 0) return "Invalid request parameters";
  return issues
    .map((issue) => {
      const path =
        issue.path && issue.path.length > 0 ? `${issue.path.map(String).join(".")}: ` : "";
      return `${path}${issue.message ?? "Invalid value"}`;
    })
    .join("; ");
}

export function createOpenAPIApp(): OpenAPIHono<{ Bindings: Env }> {
  return new OpenAPIHono<{ Bindings: Env }>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json({ error: formatZodError(result.error) }, 400);
      }
      return undefined;
    },
  });
}

// ============================================================
// Common Response & Parameter Schemas
// ============================================================

export const ErrorResponseSchema = z
  .object({
    error: z.string().openapi({ example: "Season 2026 not found" }),
  })
  .openapi("ErrorResponse");

export const HealthResponseSchema = z
  .object({
    ok: z.literal(true).openapi({ example: true }),
    service: z.literal("slipstream").openapi({ example: "slipstream" }),
    defaultSeason: z.number().int().openapi({ example: 2026 }),
  })
  .openapi("HealthResponse");

export const YearParamSchema = z.object({
  year: z.coerce
    .number()
    .int()
    .min(1950)
    .max(2100)
    .openapi({
      param: { name: "year", in: "path", description: "Championship season year (e.g. 2026)" },
      example: 2026,
    }),
});

export const SeasonRacesQuerySchema = z.object({
  includeSvg: z
    .enum(["0", "1", "true", "false"])
    .optional()
    .openapi({
      param: {
        name: "includeSvg",
        in: "query",
        description:
          "Include circuit SVG markup in each race summary (1/true = include [default], 0/false = omit for compact calendar payloads)",
      },
      example: "0",
    }),
});

export const RaceRoundParamSchema = z.object({
  year: z.coerce
    .number()
    .int()
    .min(1950)
    .max(2100)
    .openapi({
      param: { name: "year", in: "path", description: "Championship season year" },
      example: 2026,
    }),
  round: z.coerce
    .number()
    .int()
    .min(1)
    .max(40)
    .openapi({
      param: { name: "round", in: "path", description: "Championship round number (1-based)" },
      example: 1,
    }),
});

export const SessionParamSchema = z.object({
  year: z.coerce
    .number()
    .int()
    .min(1950)
    .max(2100)
    .openapi({
      param: { name: "year", in: "path", description: "Championship season year" },
      example: 2026,
    }),
  round: z.coerce
    .number()
    .int()
    .min(1)
    .max(40)
    .openapi({
      param: { name: "round", in: "path", description: "Championship round number" },
      example: 1,
    }),
  session: z
    .string()
    .min(1)
    .max(64)
    .openapi({
      param: {
        name: "session",
        in: "path",
        description:
          "Session name (e.g. Race, Qualifying, Sprint, Sprint Qualifying, Sprint Shootout, Practice 1, Practice 2, Practice 3)",
      },
      example: "Race",
    }),
});

export const TelemetryParamSchema = z.object({
  year: z.coerce
    .number()
    .int()
    .min(1950)
    .max(2100)
    .openapi({
      param: { name: "year", in: "path", description: "Championship season year" },
      example: 2026,
    }),
  round: z.coerce
    .number()
    .int()
    .min(1)
    .max(40)
    .openapi({
      param: { name: "round", in: "path", description: "Championship round number" },
      example: 1,
    }),
  session: z
    .string()
    .min(1)
    .max(64)
    .openapi({
      param: { name: "session", in: "path", description: "Session name (e.g. Race, Qualifying)" },
      example: "Race",
    }),
  driver: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{2,5}$/, "Driver code must be 2-5 alphanumeric characters")
    .openapi({
      param: { name: "driver", in: "path", description: "3-letter driver code (e.g. VER, NOR)" },
      example: "VER",
    }),
  lap: z.coerce
    .number()
    .int()
    .min(1)
    .max(200)
    .openapi({
      param: { name: "lap", in: "path", description: "Lap number (1-based)" },
      example: 12,
    }),
});

export const TiAssetParamSchema = z.object({
  year: z.coerce
    .number()
    .int()
    .min(1950)
    .max(2100)
    .openapi({
      param: { name: "year", in: "path", description: "Championship season year" },
      example: 2026,
    }),
  assetPath: z
    .string()
    .min(1)
    .openapi({
      param: {
        name: "assetPath",
        in: "path",
        description: "Repo-relative asset path (e.g. images/drivers/VER.png or radio clip .mp3)",
      },
      example: "images/drivers/VER.png",
    }),
});

export const CircuitIdParamSchema = z.object({
  circuitId: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Circuit ID must be lowercase alphanumeric with hyphens")
    .openapi({
      param: {
        name: "circuitId",
        in: "path",
        description: "Canonical f1db circuit ID (e.g. melbourne, monza, silverstone)",
      },
      example: "melbourne",
    }),
});

export const DriverIdParamSchema = z.object({
  driverId: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Driver ID must be lowercase alphanumeric with hyphens")
    .openapi({
      param: {
        name: "driverId",
        in: "path",
        description: "Canonical f1db driver ID (e.g. max-verstappen, lewis-hamilton)",
      },
      example: "max-verstappen",
    }),
});

export const CompareDriversQuerySchema = z.object({
  driverA: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "driverA must be lowercase alphanumeric with hyphens")
    .optional()
    .openapi({
      param: {
        name: "driverA",
        in: "query",
        description: "First driver ID (defaults to max-verstappen or latest available driver)",
      },
      example: "max-verstappen",
    }),
  yearA: z.coerce
    .number()
    .int()
    .min(1950)
    .max(2100)
    .optional()
    .openapi({
      param: {
        name: "yearA",
        in: "query",
        description: "Season year for driver A (defaults to 2025 or previous synced season)",
      },
      example: 2025,
    }),
  driverB: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "driverB must be lowercase alphanumeric with hyphens")
    .optional()
    .openapi({
      param: {
        name: "driverB",
        in: "query",
        description: "Second driver ID (defaults to max-verstappen or latest available driver)",
      },
      example: "max-verstappen",
    }),
  yearB: z.coerce
    .number()
    .int()
    .min(1950)
    .max(2100)
    .optional()
    .openapi({
      param: {
        name: "yearB",
        in: "query",
        description: "Season year for driver B (defaults to 2026 or latest synced season)",
      },
      example: 2026,
    }),
});

export const AtlasQuerySchema = z.object({
  year: z.coerce
    .number()
    .int()
    .min(1950)
    .max(2100)
    .optional()
    .openapi({
      param: {
        name: "year",
        in: "query",
        description: "Championship season year (defaults to configured DEFAULT_SEASON)",
      },
      example: 2026,
    }),
});

// ============================================================
// Domain Entity Schemas (matching src/shared/types.ts)
// ============================================================

export const SeasonSummarySchema = z
  .object({
    year: z.number().int().openapi({ example: 2026 }),
    tiRepo: z.string().openapi({ example: "TracingInsights/2026" }),
    tiReleaseTag: z.string().openapi({ example: "main" }),
    totalRounds: z.number().int().openapi({ example: 24 }),
    championDriverId: z.string().nullable(),
    championDriverName: z.string().nullable(),
    championDriverCode: z.string().nullable(),
    championConstructorId: z.string().nullable(),
    championConstructorName: z.string().nullable(),
    syncedAt: z.string(),
  })
  .openapi("SeasonSummary");

export const EntrantInfoSchema = z
  .object({
    seasonYear: z.number().int(),
    driverId: z.string(),
    driverCode: z.string(),
    driverNumber: z.number().int().nullable(),
    firstName: z.string(),
    lastName: z.string(),
    fullName: z.string(),
    nationalityCountryId: z.string().nullable(),
    constructorId: z.string(),
    teamName: z.string(),
    teamColor: z.string(),
    chassisName: z.string().nullable(),
    engineManufacturer: z.string().nullable(),
    roundsText: z.string().nullable(),
    headshotUrl: z.string().nullable(),
    driverImagePath: z.string().nullable(),
    carImagePath: z.string().nullable(),
  })
  .openapi("EntrantInfo");

export const RaceSummarySchema = z
  .object({
    id: z.number().int(),
    seasonYear: z.number().int(),
    round: z.number().int(),
    slug: z.string(),
    grandPrixId: z.string(),
    officialName: z.string(),
    shortName: z.string(),
    circuitId: z.string(),
    circuitName: z.string(),
    placeName: z.string().nullable(),
    countryId: z.string().nullable(),
    circuitType: z.string().nullable(),
    direction: z.string().nullable(),
    date: z.string(),
    time: z.string().nullable(),
    laps: z.number().int().nullable(),
    scheduledLaps: z.number().int().nullable(),
    distanceKm: z.number().nullable(),
    courseLengthKm: z.number().nullable(),
    turns: z.number().int().nullable(),
    hasSprint: z.boolean(),
    tiEventName: z.string().nullable(),
    tiSessions: z.array(z.string()),
    tiRaceData: z.object({
      lapTiming: z.boolean(),
      telemetry: z.boolean(),
      teamRadio: z.boolean(),
    }).nullable(),
    hasPitStops: z.boolean(),
    overtakesCount: z.number().int().nullable(),
    winnerDriverId: z.string().nullable(),
    winnerDriverCode: z.string().nullable(),
    winnerDriverName: z.string().nullable(),
    winnerConstructorId: z.string().nullable(),
    winnerTeamColor: z.string().nullable(),
    poleDriverId: z.string().nullable(),
    poleDriverCode: z.string().nullable(),
    fastestLapDriverId: z.string().nullable(),
    fastestLapDriverCode: z.string().nullable(),
    fastestLapTime: z.string().nullable(),
    circuitSvg: z.string().nullable(),
  })
  .openapi("RaceSummary");

export const RaceResultRowSchema = z
  .object({
    positionDisplayOrder: z.number().int(),
    positionNumber: z.number().int().nullable(),
    positionText: z.string(),
    driverId: z.string(),
    driverCode: z.string(),
    driverName: z.string(),
    driverNumber: z.number().int().nullable(),
    constructorId: z.string(),
    teamName: z.string(),
    teamColor: z.string(),
    laps: z.number().int().nullable(),
    timeText: z.string().nullable(),
    timeMillis: z.number().int().nullable(),
    gapText: z.string().nullable(),
    gapMillis: z.number().int().nullable(),
    intervalText: z.string().nullable(),
    reasonRetired: z.string().nullable(),
    points: z.number(),
    gridPosition: z.number().int().nullable(),
    gridPositionText: z.string().nullable().optional(),
    gridPenaltyPositions: z.number().int().nullable().optional(),
    positionsGained: z.number().int().nullable(),
    fastestLap: z.boolean(),
    fastestLapTime: z.string().nullable(),
    note: z.string().optional(),
  })
  .openapi("RaceResultRow");

export const QualifyingResultRowSchema = z
  .object({
    positionDisplayOrder: z.number().int(),
    positionNumber: z.number().int().nullable(),
    positionText: z.string(),
    driverId: z.string(),
    driverCode: z.string(),
    driverName: z.string(),
    driverNumber: z.number().int().nullable(),
    constructorId: z.string(),
    teamName: z.string(),
    teamColor: z.string(),
    q1Text: z.string().nullable(),
    q1Millis: z.number().int().nullable(),
    q2Text: z.string().nullable(),
    q2Millis: z.number().int().nullable(),
    q3Text: z.string().nullable(),
    q3Millis: z.number().int().nullable(),
    bestMillis: z.number().int().nullable(),
    gapMillis: z.number().int().nullable(),
    laps: z.number().int().nullable(),
  })
  .openapi("QualifyingResultRow");

export const DriverStandingRoundSchema = z
  .object({
    round: z.number().int(),
    position: z.number().int(),
    driverId: z.string(),
    driverCode: z.string(),
    driverName: z.string(),
    constructorId: z.string(),
    teamName: z.string(),
    teamColor: z.string(),
    points: z.number(),
    wins: z.number().int(),
  })
  .openapi("DriverStandingRound");

export const ConstructorStandingRoundSchema = z
  .object({
    round: z.number().int(),
    position: z.number().int(),
    constructorId: z.string(),
    teamName: z.string(),
    teamColor: z.string(),
    points: z.number(),
    wins: z.number().int(),
    note: z.string().optional(),
  })
  .openapi("ConstructorStandingRound");

export const DhlPitStopRowSchema = z
  .object({
    round: z.number().int(),
    raceShortName: z.string().optional(),
    position: z.number().int(),
    driverId: z.string().nullable(),
    driverCode: z.string().nullable(),
    driverSurname: z.string(),
    constructorId: z.string().nullable(),
    teamName: z.string(),
    teamColor: z.string(),
    lap: z.number().int(),
    durationSec: z.number(),
    dhlPoints: z.number().int(),
  })
  .openapi("DhlPitStopRow");

export const FiaPitStopRowSchema = z
  .object({
    round: z.number().int(),
    driverId: z.string(),
    driverCode: z.string(),
    driverName: z.string(),
    constructorId: z.string(),
    teamName: z.string(),
    teamColor: z.string(),
    stopNumber: z.number().int(),
    lap: z.number().int(),
    pitLaneTimeSec: z.number().nullable(),
    pitLaneTimeText: z.string().nullable(),
  })
  .openapi("FiaPitStopRow");

export const DotdRowSchema = z
  .object({
    position: z.number().int(),
    driverId: z.string(),
    driverCode: z.string(),
    driverName: z.string(),
    constructorId: z.string(),
    teamColor: z.string(),
    percentage: z.number().nullable(),
  })
  .openapi("DotdRow");

const TeammateH2HDriverSchema = z.object({
  driverId: z.string(),
  driverCode: z.string(),
  driverName: z.string(),
  qualiWins: z.number().int(),
  raceWins: z.number().int(),
  points: z.number(),
  avgFinish: z.number().nullable(),
});

export const TeammateH2HSchema = z
  .object({
    constructorId: z.string(),
    teamName: z.string(),
    teamColor: z.string(),
    driverA: TeammateH2HDriverSchema,
    driverB: TeammateH2HDriverSchema,
    sharedQualiRounds: z.number().int(),
    sharedRaceRounds: z.number().int(),
  })
  .openapi("TeammateH2H");

const SeasonMatrixRoundCellSchema = z.object({
  positionNumber: z.number().int().nullable(),
  positionText: z.string(),
  points: z.number(),
  gridPosition: z.number().int().nullable(),
  fastestLap: z.boolean(),
  reasonRetired: z.string().nullable(),
});

export const SeasonMatrixDriverSchema = z
  .object({
    driverId: z.string(),
    driverCode: z.string(),
    driverName: z.string(),
    constructorId: z.string(),
    teamColor: z.string(),
    totalPoints: z.number(),
    finalPosition: z.number().int(),
    rounds: z.record(z.string(), SeasonMatrixRoundCellSchema),
  })
  .openapi("SeasonMatrixDriver");

export const DhlTeamSummarySchema = z
  .object({
    constructorId: z.string().nullable(),
    teamName: z.string(),
    teamColor: z.string(),
    dhlPoints: z.number().int(),
    fastestSec: z.number(),
    medianSec: z.number(),
    avgSec: z.number(),
    stopCount: z.number().int(),
    durations: z.array(z.number()),
  })
  .openapi("DhlTeamSummary");

export const TeamReliabilitySchema = z
  .object({
    constructorId: z.string(),
    teamName: z.string(),
    teamColor: z.string(),
    finished: z.number().int(),
    dnf: z.number().int(),
    dsq: z.number().int(),
    dns: z.number().int(),
    completionRate: z.number().openapi({
      description: "Percentage of race starts classified as finished (0-100)",
      example: 93.8,
    }),
  })
  .openapi("TeamReliability");

export const PowerUnitSummarySchema = z
  .object({
    engineManufacturer: z.string().openapi({ example: "Mercedes" }),
    color: z.string().openapi({ example: "#00D7B6" }),
    teams: z.array(
      z.object({
        constructorId: z.string(),
        teamName: z.string(),
        teamColor: z.string(),
      }),
    ),
    points: z.number(),
    wins: z.number().int(),
    poles: z.number().int(),
    podiums: z.number().int(),
    totalLaps: z.number().int(),
    finishedStarts: z.number().int(),
    totalStarts: z.number().int(),
    completionRate: z.number().openapi({
      description: "Percentage of Grand Prix starts classified as finished (0-100)",
      example: 91.5,
    }),
  })
  .openapi("PowerUnitSummary");

// ============================================================
// Endpoint Response Schemas
// ============================================================

export const SeasonsListResponseSchema = z
  .object({
    seasons: z.array(SeasonSummarySchema),
  })
  .openapi("SeasonsListResponse");

export const SeasonOverviewResponseSchema = z
  .object({
    season: SeasonSummarySchema,
    kpis: z.object({
      wdcLeader: z
        .object({
          driverId: z.string(),
          code: z.string(),
          name: z.string(),
          teamName: z.string(),
          teamColor: z.string(),
          points: z.number(),
          wins: z.number().int(),
        })
        .nullable(),
      wccLeader: z
        .object({
          constructorId: z.string(),
          name: z.string(),
          teamColor: z.string(),
          points: z.number(),
          wins: z.number().int(),
        })
        .nullable(),
      mostPoles: z
        .object({
          driverId: z.string(),
          code: z.string(),
          name: z.string(),
          teamColor: z.string(),
          poles: z.number().int(),
        })
        .nullable(),
      fastestPitStop: z
        .object({
          driverSurname: z.string(),
          teamName: z.string(),
          teamColor: z.string(),
          durationSec: z.number(),
          round: z.number().int(),
          raceShortName: z.string(),
        })
        .nullable(),
      totalOvertakes: z.number().int(),
      totalDnfs: z.number().int(),
    }),
    races: z.array(RaceSummarySchema),
    entrants: z.array(EntrantInfoSchema),
    driverStandingsFinal: z.array(DriverStandingRoundSchema),
    constructorStandingsFinal: z.array(ConstructorStandingRoundSchema),
    driverProgression: z.array(DriverStandingRoundSchema),
    constructorProgression: z.array(ConstructorStandingRoundSchema),
    resultsMatrix: z.array(SeasonMatrixDriverSchema),
    teammateH2H: z.array(TeammateH2HSchema),
    dhlTeamSummary: z.array(DhlTeamSummarySchema),
    reliability: z.array(TeamReliabilitySchema),
    powerUnitSummary: z.array(PowerUnitSummarySchema),
  })
  .openapi("SeasonOverviewResponse");

export const SeasonStandingsResponseSchema = z
  .object({
    seasonYear: z.number().int(),
    finalRound: z.number().int(),
    drivers: z.array(DriverStandingRoundSchema),
    constructors: z.array(ConstructorStandingRoundSchema),
    driverProgression: z.array(DriverStandingRoundSchema),
    constructorProgression: z.array(ConstructorStandingRoundSchema),
  })
  .openapi("SeasonStandingsResponse");

export const SeasonRacesResponseSchema = z
  .object({
    seasonYear: z.number().int(),
    races: z.array(RaceSummarySchema),
  })
  .openapi("SeasonRacesResponse");

export const SeasonPitStopsResponseSchema = z
  .object({
    seasonYear: z.number().int(),
    dhlPitStops: z.array(DhlPitStopRowSchema),
  })
  .openapi("SeasonPitStopsResponse");

export const PirelliAllocationInfoSchema = z
  .object({
    hard: z.string().openapi({ example: "C2" }),
    medium: z.string().openapi({ example: "C3" }),
    soft: z.string().openapi({ example: "C4" }),
    era: z.string().nullable().optional(),
    sourceUrl: z.string().nullable().optional(),
  })
  .openapi("PirelliAllocationInfo");

export const RaceDetailResponseSchema = z
  .object({
    season: SeasonSummarySchema,
    race: RaceSummarySchema,
    entrants: z.array(EntrantInfoSchema),
    raceResults: z.array(RaceResultRowSchema),
    sprintResults: z.array(RaceResultRowSchema),
    qualifyingResults: z.array(QualifyingResultRowSchema),
    sprintQualifyingResults: z.array(QualifyingResultRowSchema),
    pitStopsDhl: z.array(DhlPitStopRowSchema),
    pitStopsFia: z.array(FiaPitStopRowSchema),
    driverOfTheDay: z.array(DotdRowSchema),
    pirelliAllocation: PirelliAllocationInfoSchema.nullable().optional(),
  })
  .openapi("RaceDetailResponse");

// ============================================================
// TracingInsights Edge-Cached Telemetry & Session Schemas
// ============================================================

export const TiDriverEntrySchema = z
  .object({
    driver: z.string(),
    team: z.string(),
    dn: z.string(),
    fn: z.string(),
    ln: z.string(),
    tc: z.string(),
    url: z.string().optional(),
  })
  .openapi("TiDriverEntry");

export const TiSessionInfoSchema = z
  .object({
    t0_date: z.string(),
    session_start_time: z.number(),
    total_laps: z.number().nullable(),
    track_status: z.object({
      Time: z.array(z.number()),
      Status: z.array(z.string()),
      Message: z.array(z.string()),
    }),
    session_status: z
      .object({
        Time: z.array(z.number()),
        Status: z.array(z.string()),
      })
      .optional(),
    session_info: z.record(z.string(), z.unknown()).optional(),
  })
  .openapi("TiSessionInfo");

export const TiWeatherSchema = z
  .object({
    wT: z.array(z.number()),
    wAT: z.array(z.number()),
    wH: z.array(z.number()),
    wP: z.array(z.number()),
    wR: z.array(z.union([z.number(), z.boolean()])),
    wTT: z.array(z.number()),
    wWD: z.array(z.number()),
    wWS: z.array(z.number()),
  })
  .openapi("TiWeather");

const NullableNumOrStr = z.union([z.number(), z.string(), z.null()]);
const NullableBoolOrStr = z.union([z.boolean(), z.string(), z.null()]);
const NullableMiniSector = z.union([z.string(), z.array(z.number()), z.null()]);

export const TiSessionLaptimesRawSchema = z
  .object({
    time: z.array(NullableNumOrStr),
    lap: z.array(NullableNumOrStr),
    compound: z.array(z.string().nullable()),
    stint: z.array(NullableNumOrStr),
    s1: z.array(NullableNumOrStr),
    s2: z.array(NullableNumOrStr),
    s3: z.array(NullableNumOrStr),
    ms1: z.array(NullableMiniSector).optional(),
    ms2: z.array(NullableMiniSector).optional(),
    ms3: z.array(NullableMiniSector).optional(),
    qs: z.array(z.string().nullable()).optional(),
    life: z.array(NullableNumOrStr),
    pos: z.array(NullableNumOrStr),
    status: z.array(z.string().nullable()),
    pb: z.array(NullableBoolOrStr),
    sesT: z.array(NullableNumOrStr),
    drv: z.array(z.string().nullable()),
    dNum: z.array(NullableNumOrStr),
    pout: z.array(NullableNumOrStr),
    pin: z.array(NullableNumOrStr),
    vi1: z.array(NullableNumOrStr).optional(),
    vi2: z.array(NullableNumOrStr).optional(),
    vfl: z.array(NullableNumOrStr).optional(),
    vst: z.array(NullableNumOrStr).optional(),
    fresh: z.array(NullableBoolOrStr).optional(),
    team: z.array(z.string().nullable()).optional(),
    lST: z.array(NullableNumOrStr).optional(),
    lSD: z.array(z.string().nullable()).optional(),
    del: z.array(NullableBoolOrStr).optional(),
    delR: z.array(z.string().nullable()).optional(),
    wAT: z.array(NullableNumOrStr).optional(),
    wTT: z.array(NullableNumOrStr).optional(),
    wR: z.array(z.union([z.boolean(), z.number(), z.string(), z.null()])).optional(),
  })
  .passthrough()
  .openapi("TiSessionLaptimesRaw");

export const SessionLapsBundleResponseSchema = z
  .object({
    seasonYear: z.number().int(),
    round: z.number().int(),
    eventName: z.string(),
    session: z.string(),
    releaseTag: z.string(),
    drivers: z.array(TiDriverEntrySchema),
    sessionInfo: TiSessionInfoSchema.nullable(),
    weather: TiWeatherSchema.nullable(),
    laps: TiSessionLaptimesRawSchema,
  })
  .openapi("SessionLapsBundleResponse");

export const TiOvertakesRawSchema = z
  .object({
    format: z.number().optional(),
    algo: z.number().optional(),
    source: z.string().optional(),
    year: z.number().optional(),
    event: z.string().optional(),
    session: z.string().optional(),
    loops: z.array(z.number()).optional(),
    drivers: z.array(z.string()).optional(),
    events: z
      .object({
        t: z.array(z.number()).optional(),
        lap: z.array(z.number()).optional(),
        a: z.array(z.union([z.number(), z.string()])).optional(),
        b: z.array(z.union([z.number(), z.string()])).optional(),
        s: z.array(z.number()).optional(),
        m: z.array(z.number()).optional(),
        x: z.array(z.number()).optional(),
        overtaker: z.array(z.union([z.number(), z.string()])).optional(),
        overtaken: z.array(z.union([z.number(), z.string()])).optional(),
        pos: z.array(z.number()).optional(),
        loop: z.array(z.number()).optional(),
      })
      .passthrough()
      .optional(),
    totals: z
      .object({
        made: z.array(z.number()).optional(),
        lost: z.array(z.number()).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough()
  .openapi("TiOvertakesRaw");

export const TiCornersRawSchema = z
  .object({
    CornerNumber: z.array(z.number()).optional(),
    X: z.array(z.number()).optional(),
    Y: z.array(z.number()).optional(),
    Angle: z.array(z.number()).optional(),
    Distance: z.array(z.number()).optional(),
    Rotation: z.number().optional(),
    CornerLetter: z.array(z.string()).optional(),
    CornerLabel: z.array(z.string()).optional(),
    CircuitName: z.string().optional(),
    Location: z.string().optional(),
    CountryName: z.string().optional(),
    PitLossNormal: z.number().optional(),
    PitLossSC: z.number().optional(),
    PitLossVSC: z.number().optional(),
    TrackX: z.array(z.number()).optional(),
    TrackY: z.array(z.number()).optional(),
    TrackTime: z.array(z.number()).optional(),
    MiniSectorIndex: z.array(z.number()).optional(),
    PitLaneX: z.array(z.number()).optional(),
    PitLaneY: z.array(z.number()).optional(),
    SectorX: z.array(z.number()).optional(),
    SectorY: z.array(z.number()).optional(),
    OvertakeDetectionX: z.array(z.number()).optional(),
    OvertakeDetectionY: z.array(z.number()).optional(),
    OvertakeActivationX: z.array(z.number()).optional(),
    OvertakeActivationY: z.array(z.number()).optional(),
    StraightModeZoneNumber: z.array(z.number()).optional(),
    StraightModeStartX: z.array(z.number()).optional(),
    StraightModeStartY: z.array(z.number()).optional(),
    StraightModeEndX: z.array(z.number()).optional(),
    StraightModeEndY: z.array(z.number()).optional(),
  })
  .passthrough()
  .openapi("TiCornersRaw");

export const TiRcmRawSchema = z
  .object({
    time: z.array(z.string()),
    cat: z.array(z.string()),
    msg: z.array(z.string()),
    status: z.array(z.string().nullable()),
    flag: z.array(z.string().nullable()),
    scope: z.array(z.string().nullable()),
    sector: z.array(NullableNumOrStr),
    dNum: z.array(NullableNumOrStr),
    lap: z.array(NullableNumOrStr),
  })
  .passthrough()
  .openapi("TiRcmRaw");

export const SearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(80).openapi({ description: "Words to find", example: "monaco 1988" }),
});

export const SearchResponseSchema = z
  .object({
    hits: z.array(z.object({
      type: z.enum(["Driver", "Constructor", "Race"]),
      label: z.string(),
      detail: z.string(),
      to: z.string(),
    })),
  })
  .openapi("SearchResponse");

export const RadioSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(80).optional().openapi({ description: "Phrase to find", example: "box box" }),
  year: z.coerce.number().int().min(1950).max(2100).optional().openapi({ example: 2024 }),
  driver: z.string().regex(/^[a-z0-9-]{1,80}$/).optional()
    .openapi({ description: "Canonical f1db driver ID", example: "lewis-hamilton" }),
  session: z.enum(["Race", "Qualifying", "Sprint"]).optional()
    .openapi({ description: "Sprint includes the qualifying session for the sprint" }),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export const RadioSearchResponseSchema = z
  .object({
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
    clips: z.array(z.object({
      id: z.string(),
      seasonYear: z.number().int(),
      round: z.number().int().nullable(),
      raceName: z.string().nullable(),
      session: z.string(),
      date: z.string(),
      driverId: z.string().nullable(),
      driverCode: z.string().nullable(),
      driverName: z.string().nullable(),
      teamColor: z.string().nullable(),
      transcript: z.string(),
      source: z.string(),
      audioPath: z.string().nullable(),
    })),
  })
  .openapi("RadioSearchResponse");

export const TiTeamRadioRawSchema = z
  .object({
    transcripts: z.record(z.string(), z.string()).optional(),
    transcriptSources: z.array(z.string()).optional(),
    drv: z.array(z.string()).optional(),
    dNum: z.array(z.union([z.string(), z.number()])).optional(),
    date: z.array(z.string()).optional(),
    file: z.array(z.string()).optional(),
    url: z.array(z.string()).optional(),
    clips: z
      .array(
        z
          .object({
            driver: z.string(),
            driver_number: z.union([z.string(), z.number()]).optional(),
            date: z.string().optional(),
            utc: z.string().optional(),
            path: z.string().optional(),
            file: z.string().optional(),
            url: z.string().optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough()
  .openapi("TiTeamRadioRaw");

export const TiTelemetryPayloadSchema = z
  .object({
    tel: z.object({
      time: z.array(z.number()),
      rpm: z.array(z.number()),
      speed: z.array(z.number()),
      gear: z.array(z.number()),
      throttle: z.array(z.number()),
      brake: z.array(z.union([z.number(), z.boolean()])),
      drs: z.array(z.number()),
      distance: z.array(z.number()),
      rel_distance: z.array(z.number()),
      DriverAhead: z.array(z.string().nullable()).optional(),
      DistanceToDriverAhead: z.array(z.number().nullable()).optional(),
      acc_x: z.array(z.number().nullable()).optional(),
      acc_y: z.array(z.number().nullable()).optional(),
      acc_z: z.array(z.number().nullable()).optional(),
      x: z.array(z.number()),
      y: z.array(z.number()),
      z: z.array(z.number().nullable()).optional(),
      dataKey: z.string().optional(),
    }),
  })
  .openapi("TiTelemetryPayload");

// ============================================================
// v3 Multi-Era Cross-Season Compare, Driver Dossier & World Atlas Schemas
// ============================================================

export const CircuitSeasonRaceOptionSchema = z
  .object({
    seasonYear: z.number().int(),
    round: z.number().int(),
    shortName: z.string(),
    officialName: z.string(),
    date: z.string(),
    tiEventName: z.string().nullable(),
    tiSessions: z.array(z.string()),
    poleDriverCode: z.string().nullable(),
    poleTimeText: z.string().nullable(),
    poleTimeMillis: z.number().int().nullable(),
    winnerDriverCode: z.string().nullable(),
    winnerDriverName: z.string().nullable(),
    winnerTeamColor: z.string().nullable(),
    fastestLapTime: z.string().nullable(),
  })
  .openapi("CircuitSeasonRaceOption");

export const CircuitRacesResponseSchema = z
  .object({
    circuitId: z.string(),
    circuitName: z.string(),
    races: z.array(CircuitSeasonRaceOptionSchema),
  })
  .openapi("CircuitRacesResponse");

export const ConstructorIdParamSchema = z.object({
  constructorId: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Constructor ID must be lowercase alphanumeric with hyphens")
    .openapi({
      param: { name: "constructorId", in: "path", description: "Canonical f1db constructor ID (e.g. ferrari, alpine)" },
      example: "alpine",
    }),
});

export const ConstructorHistoryResponseSchema = z
  .object({
    constructorId: z.string(),
    countryId: z.string().nullable(),
    history: z
      .object({
        totals: z.object({
          championships: z.number(),
          wins: z.number(),
          podiums: z.number(),
          poles: z.number(),
          starts: z.number(),
        }),
        firstYear: z.number().int().nullable(),
        lineage: z.array(z.object({
          constructorId: z.string(),
          name: z.string(),
          yearFrom: z.number().int(),
          yearTo: z.number().int().nullable(),
        })),
        seasons: z.array(z.object({
          year: z.number().int(),
          constructorId: z.string(),
          name: z.string(),
          position: z.number().int().nullable(),
          points: z.number(),
          wins: z.number().int(),
        })),
      })
      .nullable(),
  })
  .openapi("ConstructorHistoryResponse");

export const DriverSeasonProfileSchema = z
  .object({
    driverId: z.string(),
    driverCode: z.string(),
    driverName: z.string(),
    seasonYear: z.number().int(),
    constructorId: z.string(),
    teamName: z.string(),
    teamColor: z.string(),
    driverNumber: z.number().int().nullable(),
    headshotUrl: z.string().nullable(),
    driverImagePath: z.string().nullable(),
    carImagePath: z.string().nullable(),
    finalPosition: z.number().int().nullable(),
    points: z.number(),
    wins: z.number().int(),
    podiums: z.number().int(),
    poles: z.number().int(),
    fastestLaps: z.number().int(),
    starts: z.number().int(),
    finished: z.number().int(),
    dnfs: z.number().int(),
    pointsPerStart: z.number(),
    avgQualiPos: z.number().nullable(),
    avgFinishPos: z.number().nullable(),
    avgPositionsGained: z.number().nullable(),
    completionRate: z.number(),
    radar: z.object({
      qualiPace: z.number(),
      raceFinish: z.number(),
      pointsEfficiency: z.number(),
      podiumRate: z.number(),
      racecraft: z.number(),
      reliability: z.number(),
    }),
    progression: z.array(
      z.object({
        round: z.number().int(),
        raceShortName: z.string(),
        points: z.number(),
        position: z.number().int(),
        finishPos: z.number().int().nullable(),
        finishText: z.string(),
      }),
    ),
  })
  .openapi("DriverSeasonProfile");

export const SharedCircuitDuelSchema = z
  .object({
    circuitId: z.string(),
    circuitName: z.string(),
    countryId: z.string().nullable(),
    roundA: z.number().int(),
    roundB: z.number().int(),
    raceShortNameA: z.string(),
    raceShortNameB: z.string(),
    tiSessionsA: z.array(z.string()),
    tiSessionsB: z.array(z.string()),
    qualiPosA: z.number().int().nullable(),
    qualiPosB: z.number().int().nullable(),
    qualiBestMillisA: z.number().int().nullable(),
    qualiBestMillisB: z.number().int().nullable(),
    qualiBestTextA: z.string().nullable(),
    qualiBestTextB: z.string().nullable(),
    qualiDeltaMs: z.number().int().nullable(),
    finishPosA: z.number().int().nullable(),
    finishPosB: z.number().int().nullable(),
    finishTextA: z.string().nullable(),
    finishTextB: z.string().nullable(),
    pointsA: z.number(),
    pointsB: z.number(),
    gridPosA: z.number().int().nullable(),
    gridPosB: z.number().int().nullable(),
  })
  .openapi("SharedCircuitDuel");

export const CrossSeasonCompareResponseSchema = z
  .object({
    driverA: DriverSeasonProfileSchema,
    driverB: DriverSeasonProfileSchema,
    sharedCircuits: z.array(SharedCircuitDuelSchema),
    availableDrivers: z.array(
      z.object({
        driverId: z.string(),
        driverCode: z.string(),
        driverName: z.string(),
        seasons: z.array(z.number().int()),
        latestTeamColor: z.string(),
      }),
    ),
  })
  .openapi("CrossSeasonCompareResponse");

export const DriverDossierResponseSchema = z
  .object({
    driver: z.object({
      driverId: z.string(),
      code: z.string(),
      fullName: z.string(),
      firstName: z.string(),
      lastName: z.string(),
      permanentNumber: z.number().int().nullable(),
      nationalityCountryId: z.string().nullable(),
      dateOfBirth: z.string().nullable(),
    }),
    careerTotals: z.object({
      seasonsSynced: z.number().int(),
      starts: z.number().int(),
      points: z.number(),
      wins: z.number().int(),
      podiums: z.number().int(),
      poles: z.number().int(),
      fastestLaps: z.number().int(),
      dnfs: z.number().int(),
      bestChampionshipPos: z.number().int().nullable(),
      championships: z.number().int(),
      avgFinish: z.number().nullable(),
      avgQuali: z.number().nullable(),
    }),
    seasons: z.array(DriverSeasonProfileSchema),
    circuitStats: z.array(
      z.object({
        circuitId: z.string(),
        circuitName: z.string(),
        starts: z.number().int(),
        wins: z.number().int(),
        podiums: z.number().int(),
        poles: z.number().int(),
        bestFinish: z.number().int().nullable(),
        avgFinish: z.number().nullable(),
        totalPoints: z.number(),
        latestYear: z.number().int(),
        latestRound: z.number().int(),
      }),
    ),
  })
  .openapi("DriverDossierResponse");

export const CircuitContractInfoSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    expiry: z.number().int().nullable(),
    status: z.string(),
    type: z.string().nullable(),
    notes: z.string().nullable(),
    sourceUrl: z.string().nullable(),
  })
  .openapi("CircuitContractInfo");

export const CircuitEraPolePointSchema = z
  .object({
    year: z.number().int(),
    round: z.number().int(),
    poleMillis: z.number().int().nullable(),
    poleText: z.string().nullable(),
    poleDriverCode: z.string().nullable(),
    poleTeamColor: z.string().nullable(),
    winnerDriverCode: z.string().nullable(),
    winnerTeamColor: z.string().nullable(),
    overtakesCount: z.number().int().nullable(),
    pitStopCount: z.number().int().nullable(),
    pitLaneAvgSec: z.number().nullable(),
  })
  .openapi("CircuitEraPolePoint");

export const CircuitAtlasEntrySchema = z
  .object({
    circuitId: z.string(),
    bacingerId: z.string().nullable(),
    name: z.string(),
    fullName: z.string(),
    placeName: z.string().nullable(),
    countryId: z.string().nullable(),
    circuitType: z.string().nullable(),
    direction: z.string().nullable(),
    lengthKm: z.number().nullable(),
    turns: z.number().int().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    altitudeM: z.number().nullable(),
    openedYear: z.number().int().nullable(),
    round: z.number().int(),
    date: z.string(),
    shortName: z.string(),
    officialName: z.string(),
    hasSprint: z.boolean(),
    winnerDriverCode: z.string().nullable(),
    winnerDriverName: z.string().nullable(),
    winnerTeamColor: z.string().nullable(),
    poleDriverCode: z.string().nullable(),
    fastestLapTime: z.string().nullable(),
    overtakesCount: z.number().int().nullable(),
    svgMarkup: z.string().nullable(),
    contract: CircuitContractInfoSchema.nullable(),
    pirelliAllocation: PirelliAllocationInfoSchema.nullable(),
    eraEvolution: z.array(CircuitEraPolePointSchema),
  })
  .openapi("CircuitAtlasEntry");

export const CircuitAtlasResponseSchema = z
  .object({
    seasonYear: z.number().int(),
    totalRounds: z.number().int(),
    totalFlightDistanceKm: z.number(),
    legs: z.array(
      z.object({
        fromRound: z.number().int(),
        toRound: z.number().int(),
        fromName: z.string(),
        toName: z.string(),
        fromCoords: z.tuple([z.number(), z.number()]),
        toCoords: z.tuple([z.number(), z.number()]),
        distanceKm: z.number(),
      }),
    ),
    circuits: z.array(CircuitAtlasEntrySchema),
    contractsAttribution: z.string(),
  })
  .openapi("CircuitAtlasResponse");

export const GeoJsonFeatureCollectionSchema = z
  .object({
    type: z.literal("FeatureCollection"),
    features: z.array(z.record(z.string(), z.unknown())),
  })
  .passthrough()
  .openapi("GeoJsonFeatureCollection");
