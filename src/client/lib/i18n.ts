// Small typed dictionary for the Season and Race pages. English is the default and the fallback for any missing key.

export const LOCALES = ["en", "id"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

const en = {
  "season.tab.standings": "Standings",
  "season.tab.teams": "Teams",
  "season.tab.pitstops": "Pit stops",
  "season.tab.calendar": "Calendar",
  "season.syncing": "Syncing {year}…",
  "season.error.title": "Unable to load {year} Season Telemetry",
  "season.error.retry": "Retry Telemetry Sync",
  "season.error.return": "Return to 2026 Season",
  "season.resultsFold": "Show every result, race by race",

  "race.round": "Round {round} · {year}",
  "tour.start": "Corner tour",
  "tour.label": "Corner tour",
  "tour.count": "{n} corners",
  "tour.step": "{step} of {n}",
  "tour.reason.first": "First corner after the line",
  "tour.reason.slowest": "Slowest apex",
  "tour.reason.braking": "Biggest braking drop",
  "tour.apex": "Apex {speed} km/h",
  "tour.entry": "In {speed} km/h",
  "tour.exit": "Out {speed} km/h",
  "tour.noSpeeds": "No entry or exit speed on the pole lap",
  "tour.direction.Left": "Left",
  "tour.direction.Right": "Right",
  "tour.direction.Chicane": "Chicane",
  "tour.prev": "Previous",
  "tour.next": "Next",
  "tour.done": "Finish",
  "tour.skip": "Skip tour",
  "race.sprintWeekend": "Sprint weekend",
  "race.resultHidden": "Result hidden",
  "race.reveal": "Reveal",
  "race.wonBy": "Won by",
  "race.spoilerFree": "Spoiler-free",
  "race.weatherLoading": "Loading weather…",
  "race.noWeather": "No weather data",
  "race.wet": "Wet",
  "race.dry": "Dry",
  "race.track": "track",
  "race.air": "air",
  "race.humidity": "humidity",
  "race.tyres": "Tyres",
  "race.laps": "laps",
  "race.turns": "turns",
  "race.overtakes": "Overtakes",
  "race.sprintPasses": "Sprint Passes",
  "race.raceOvertakes": "Race Overtakes",
  "race.session": "Session",
  "race.syncing": "Syncing {session}…",
  "race.telemetryLab": "Telemetry Lab",
  "race.circuit3d": "3D Circuit",
  "race.explore3d": "Explore circuit in 3D",
  "race.replay": "Replay",
  "race.circuitTab": "Circuit",
  "race.story.race": "Race story",
  "race.story.sprint": "Sprint story",

  "view.result": "Result",
  "view.replay": "Replay",
  "view.radio-control": "Radio & race control",
  "view.strategy": "Strategy",
  "view.overtakes-pits": "Overtakes & pits",
  "view.pit-stops": "Pit stops",
  "view.simulator": "Simulator",
  "view.pace": "Pace & gaps",
  "view.speed-weather": "Speed & weather",

  "noun.race": "race",
  "noun.sprint": "sprint",
  "story.winner": "{names} won the {noun}",
  "story.and": " and ",
  "story.fromPole": " from pole",
  "story.byMargin": " by {gap}",
  "story.climb": ", up {places} from P{grid}",
  "story.leadAll": ", ahead at the end of all {total} laps",
  "story.biggestClimb": "Biggest climb: {name}, P{from} to P{to} (+{gained}).",
  "story.pit": "Fastest pit stop: {name}, {time}s.",
  "story.fastest": "Fastest lap: {name}, {time}.",
  "story.wet": "Wet {noun}: rain in {pct}% of the weather readings.",
  "story.points": "Points: {list}.",

  "unit.lap.one": "{n} lap",
  "unit.lap.other": "{n} laps",
  "unit.place.one": "{n} place",
  "unit.place.other": "{n} places",
  "unit.safetyCar.one": "{n} safety car",
  "unit.safetyCar.other": "{n} safety cars",
  "unit.vsc.one": "{n} VSC",
  "unit.vsc.other": "{n} VSCs",
  "unit.redFlag.one": "{n} red flag",
  "unit.redFlag.other": "{n} red flags",
};

export type MessageKey = keyof typeof en;

const id: Record<MessageKey, string> = {
  "season.tab.standings": "Klasemen",
  "season.tab.teams": "Tim",
  "season.tab.pitstops": "Pit stop",
  "season.tab.calendar": "Kalender",
  "season.syncing": "Memuat {year}…",
  "season.error.title": "Telemetri musim {year} tidak bisa dimuat",
  "season.error.retry": "Coba lagi",
  "season.error.return": "Kembali ke musim 2026",
  "season.resultsFold": "Tampilkan semua hasil, balapan demi balapan",

  "race.round": "Putaran {round} · {year}",
  "tour.start": "Tur tikungan",
  "tour.label": "Tur tikungan",
  "tour.count": "{n} tikungan",
  "tour.step": "{step} dari {n}",
  "tour.reason.first": "Tikungan pertama setelah start",
  "tour.reason.slowest": "Apex paling pelan",
  "tour.reason.braking": "Pengereman paling tajam",
  "tour.apex": "Apex {speed} km/jam",
  "tour.entry": "Masuk {speed} km/jam",
  "tour.exit": "Keluar {speed} km/jam",
  "tour.noSpeeds": "Tidak ada kecepatan masuk dan keluar di lap pole",
  "tour.direction.Left": "Kiri",
  "tour.direction.Right": "Kanan",
  "tour.direction.Chicane": "Chicane",
  "tour.prev": "Sebelumnya",
  "tour.next": "Berikutnya",
  "tour.done": "Selesai",
  "tour.skip": "Lewati tur",
  "race.sprintWeekend": "Akhir pekan sprint",
  "race.resultHidden": "Hasil disembunyikan",
  "race.reveal": "Tampilkan",
  "race.wonBy": "Pemenang",
  "race.spoilerFree": "Tanpa spoiler",
  "race.weatherLoading": "Memuat cuaca…",
  "race.noWeather": "Tidak ada data cuaca",
  "race.wet": "Basah",
  "race.dry": "Kering",
  "race.track": "lintasan",
  "race.air": "udara",
  "race.humidity": "kelembapan",
  "race.tyres": "Ban",
  "race.laps": "lap",
  "race.turns": "tikungan",
  "race.overtakes": "Penyalipan",
  "race.sprintPasses": "Penyalipan sprint",
  "race.raceOvertakes": "Penyalipan balapan",
  "race.session": "Sesi",
  "race.syncing": "Memuat {session}…",
  "race.telemetryLab": "Lab telemetri",
  "race.circuit3d": "Sirkuit 3D",
  "race.explore3d": "Jelajahi sirkuit dalam 3D",
  "race.replay": "Putar ulang",
  "race.circuitTab": "Sirkuit",
  "race.story.race": "Cerita balapan",
  "race.story.sprint": "Cerita sprint",

  "view.result": "Hasil",
  "view.replay": "Putar ulang",
  "view.radio-control": "Radio & kontrol balapan",
  "view.strategy": "Strategi",
  "view.overtakes-pits": "Penyalipan & pit",
  "view.pit-stops": "Pit stop",
  "view.simulator": "Simulator",
  "view.pace": "Ritme & selisih",
  "view.speed-weather": "Kecepatan & cuaca",

  "noun.race": "balapan",
  "noun.sprint": "sprint",
  "story.winner": "{names} memenangi {noun}",
  "story.and": " dan ",
  "story.fromPole": " dari pole",
  "story.byMargin": " dengan selisih {gap}",
  "story.climb": ", naik {places} dari P{grid}",
  "story.leadAll": ", memimpin di semua {total} lap",
  "story.biggestClimb": "Kenaikan terbesar: {name}, dari P{from} ke P{to} (+{gained}).",
  "story.pit": "Pit stop tercepat: {name}, {time} dtk.",
  "story.fastest": "Lap tercepat: {name}, {time}.",
  "story.wet": "Kondisi basah saat {noun}: hujan pada {pct}% pembacaan cuaca.",
  "story.points": "Poin: {list}.",

  "unit.lap.one": "{n} lap",
  "unit.lap.other": "{n} lap",
  "unit.place.one": "{n} posisi",
  "unit.place.other": "{n} posisi",
  "unit.safetyCar.one": "{n} safety car",
  "unit.safetyCar.other": "{n} safety car",
  "unit.vsc.one": "{n} VSC",
  "unit.vsc.other": "{n} VSC",
  "unit.redFlag.one": "{n} bendera merah",
  "unit.redFlag.other": "{n} bendera merah",
};

export type MessageTable = Record<Locale, Partial<Record<MessageKey, string>>>;

export const MESSAGES: MessageTable = { en, id };

/**
 * The text for `key` in `locale`, with `{name}` placeholders filled from `vars`.
 * A key missing in the locale falls back to English. `table` is for tests.
 */
export function t(
  key: MessageKey,
  locale: Locale = DEFAULT_LOCALE,
  vars?: Record<string, string | number>,
  table: MessageTable = MESSAGES,
): string {
  const raw = table[locale][key] ?? en[key];
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

export type CountUnit = "lap" | "place" | "safetyCar" | "vsc" | "redFlag";

/** "1 lap", "2 laps": English adds an s, Indonesian keeps the word. */
export function count(unit: CountUnit, n: number, locale: Locale = DEFAULT_LOCALE): string {
  return t(`unit.${unit}.${n === 1 ? "one" : "other"}` as MessageKey, locale, { n });
}

const INTL_LOCALE: Record<Locale, string> = { en: "en-US", id: "id-ID" };

/** The BCP 47 tag for Intl and toLocale* calls. */
export function intlLocale(locale: Locale = DEFAULT_LOCALE): string {
  return INTL_LOCALE[locale];
}

/** A fixed number of decimals: "1.672" in English, "1,672" in Indonesian. English keeps toFixed, so its text does not change. */
export function formatNumber(value: number, digits: number, locale: Locale = DEFAULT_LOCALE): string {
  if (locale === "en") return value.toFixed(digits);
  return new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }).format(value);
}

/** Short month and day: "Mar 8" in English, "8 Mar" in Indonesian. */
export function formatMonthDay(date: Date, locale: Locale = DEFAULT_LOCALE, timeZone?: string): string {
  return date.toLocaleDateString(intlLocale(locale), { month: "short", day: "numeric", timeZone });
}
