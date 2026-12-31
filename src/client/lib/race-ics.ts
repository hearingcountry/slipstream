import type { RaceSummary } from "@shared/types";

function toIcsUtc(dateStr: string, timeStr?: string | null): string | null {
  const iso = timeStr
    ? `${dateStr}T${timeStr.length === 5 ? `${timeStr}:00` : timeStr}Z`
    : dateStr.includes("T")
      ? dateStr
      : `${dateStr}T14:00:00Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function addHoursIcs(icsStart: string, hours: number): string {
  const y = Number(icsStart.slice(0, 4));
  const m = Number(icsStart.slice(4, 6)) - 1;
  const d = Number(icsStart.slice(6, 8));
  const hh = Number(icsStart.slice(9, 11));
  const mm = Number(icsStart.slice(11, 13));
  const ss = Number(icsStart.slice(13, 15));
  const end = new Date(Date.UTC(y, m, d, hh + hours, mm, ss));
  return end.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function buildRaceIcs(race: RaceSummary): string {
  const events: Array<{ summary: string; start: string; hours: number }> = [];
  const s = race.schedule;
  if (s?.fp1) { const t = toIcsUtc(s.fp1); if (t) events.push({ summary: `${race.shortName} — FP1`, start: t, hours: 1 }); }
  if (s?.fp2) { const t = toIcsUtc(s.fp2); if (t) events.push({ summary: `${race.shortName} — FP2`, start: t, hours: 1 }); }
  if (s?.fp3) { const t = toIcsUtc(s.fp3); if (t) events.push({ summary: `${race.shortName} — FP3`, start: t, hours: 1 }); }
  if (s?.sq) { const t = toIcsUtc(s.sq); if (t) events.push({ summary: `${race.shortName} — Sprint Qualifying`, start: t, hours: 1 }); }
  if (s?.sprint) { const t = toIcsUtc(s.sprint); if (t) events.push({ summary: `${race.shortName} — Sprint`, start: t, hours: 1 }); }
  if (s?.quali) { const t = toIcsUtc(s.quali); if (t) events.push({ summary: `${race.shortName} — Qualifying`, start: t, hours: 1 }); }

  const raceStart = toIcsUtc(race.date, race.time);
  if (raceStart) {
    events.push({ summary: `${race.shortName} — Grand Prix`, start: raceStart, hours: 2 });
  }

  const vevents = events.map((ev, i) => [
    "BEGIN:VEVENT",
    `UID:slipstream-${race.seasonYear}-r${race.round}-${i}@slipstream`,
    `DTSTAMP:${ev.start}`,
    `DTSTART:${ev.start}`,
    `DTEND:${addHoursIcs(ev.start, ev.hours)}`,
    `SUMMARY:${ev.summary}`,
    `LOCATION:${race.circuitName}`,
    "END:VEVENT",
  ].join("\r\n"));

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Slipstream//F1 Schedule//EN",
    ...vevents,
    "END:VCALENDAR",
  ].join("\r\n");
}

export function downloadRaceIcs(race: RaceSummary): void {
  const ics = buildRaceIcs(race);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `f1-${race.seasonYear}-r${race.round}-${race.grandPrixId}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
