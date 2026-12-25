import { DEFAULT_LOCALE, formatMonthDay, type Locale } from "@/lib/i18n";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatLapTime(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "—";
  const mins = Math.floor(seconds / 60);
  const rem = seconds - mins * 60;
  const secsStr = rem.toFixed(3).padStart(6, "0");
  return mins > 0 ? `${mins}:${secsStr}` : `${rem.toFixed(3)}s`;
}

export function formatMillisLap(millis: number | null | undefined): string {
  if (millis == null || !Number.isFinite(millis) || millis <= 0) return "—";
  return formatLapTime(millis / 1000);
}

export function formatDelta(seconds: number | null | undefined, digits = 3): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const sign = seconds > 0 ? "+" : seconds < 0 ? "-" : "";
  return `${sign}${Math.abs(seconds).toFixed(digits)}s`;
}

export function formatDateShort(isoDate: string | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (!isoDate) return "—";
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return formatMonthDay(d, locale, "UTC");
}
