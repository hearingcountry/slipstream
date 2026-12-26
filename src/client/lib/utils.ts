import { DEFAULT_LOCALE, formatMonthDay, formatNumber, type Locale } from "@/lib/i18n";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** A time written with a dot ("1:23.456", "+0.512s") in the reader's number style: Indonesian uses a decimal comma (DEC-007). Text without a dot stays as it is. */
export function localizeTimeText(text: string, locale: Locale = DEFAULT_LOCALE): string {
  return locale === "en" ? text : text.replace(/(\d)\.(\d)/g, "$1,$2");
}

export function formatLapTime(seconds: number | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "—";
  const mins = Math.floor(seconds / 60);
  const rem = seconds - mins * 60;
  const secsStr = rem.toFixed(3).padStart(6, "0");
  return localizeTimeText(mins > 0 ? `${mins}:${secsStr}` : `${rem.toFixed(3)}s`, locale);
}

export function formatMillisLap(millis: number | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (millis == null || !Number.isFinite(millis) || millis <= 0) return "—";
  return formatLapTime(millis / 1000, locale);
}

export function formatDelta(seconds: number | null | undefined, digits = 3, locale: Locale = DEFAULT_LOCALE): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const sign = seconds > 0 ? "+" : seconds < 0 ? "-" : "";
  return `${sign}${formatNumber(Math.abs(seconds), digits, locale)}s`;
}

export function formatDateShort(isoDate: string | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (!isoDate) return "—";
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return formatMonthDay(d, locale, "UTC");
}
