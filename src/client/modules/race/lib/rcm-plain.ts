import type { Locale } from "@/lib/i18n";

/**
 * Translates common ALL-CAPS FIA Race Control messages into a 1-line plain-language hint for beginners.
 * Returns null when no known pattern matches so nothing is guessed.
 */
export function explainRcmMessage(message: string, locale: Locale): string | null {
  const upper = message.toUpperCase();

  if (upper.includes("DELETED") && upper.includes("TRACK LIMITS")) {
    return locale === "id"
      ? "Waktu lap dihapus karena keempat roda mobil keluar melewati garis putih batas lintasan."
      : "Lap time deleted because all four wheels went outside the white track-limit lines.";
  }
  if (upper.includes("BLACK AND WHITE FLAG")) {
    return locale === "id"
      ? "Peringatan terakhir (bendera hitam-putih) untuk perilaku kurang sportif atau batas lintasan — pelanggaran berikutnya bisa kena penalti."
      : "Final warning (black-and-white flag) for driving conduct or track limits — another breach risks a penalty.";
  }
  if (upper.includes("TIME PENALTY") || upper.includes("PENALTY")) {
    return locale === "id"
      ? "Penalti waktu atau grid dari stewards; penalti waktu ditambahkan ke hasil akhir atau dijalani saat pit stop."
      : "Penalty issued by the stewards; time penalties are added at the finish or served during a pit stop.";
  }
  if (upper.includes("UNDER INVESTIGATION")) {
    return locale === "id"
      ? "Insiden sedang diselidiki stewards; keputusan penalti atau bebas sanksi menyusul."
      : "Incident is under stewards' investigation; a penalty or no-further-action decision will follow.";
  }
  if (upper.includes("NOTED")) {
    return locale === "id"
      ? "Kejadian dicatat oleh pengawas balapan (Race Control) untuk diperiksa apakah perlu investigasi."
      : "Incident noted by Race Control to decide whether a formal investigation is needed.";
  }
  if (upper.includes("NO FURTHER ACTION") || upper.includes("NO INVESTIGATION NECESSARY")) {
    return locale === "id"
      ? "Stewards memutuskan tidak ada pelanggaran — tidak ada penalti diberikan."
      : "Stewards decided no rule was breached — no penalty will be applied.";
  }
  if (upper.includes("VIRTUAL SAFETY CAR") || upper.includes("VSC")) {
    return locale === "id"
      ? "Virtual Safety Car: semua pembalap wajib melambat mengikuti batas waktu minimum tanpa Safety Car fisik."
      : "Virtual Safety Car: all drivers must slow to a set delta speed without a physical Safety Car.";
  }
  if (upper.includes("SAFETY CAR")) {
    return locale === "id"
      ? "Safety Car masuk lintasan — semua mobil berbaris melambat dan tidak boleh menyalip."
      : "Safety Car deployed — cars queue behind it at reduced speed with no overtaking.";
  }
  if (upper.includes("RED FLAG")) {
    return locale === "id"
      ? "Bendera merah: sesi dihentikan sementara karena bahaya di lintasan atau cuaca buruk."
      : "Red flag: session suspended due to a track hazard or severe weather.";
  }
  if (upper.includes("STRAIGHT MODE") || upper.includes("DRS ENABLED") || upper.includes("DRS DISABLED")) {
    return locale === "id"
      ? "Status sistem pengurang hambatan sayap (Straight Mode / DRS) di zona lintasan lurus."
      : "Status update for low-drag straight-line wing deployment (Straight Mode / DRS).";
  }
  return null;
}
