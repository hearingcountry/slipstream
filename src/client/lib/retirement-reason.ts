import type { Locale } from "@/lib/i18n";

// Retirement reasons come from F1DB as free English text. The set observed over 1950–2026 is stable, so the common ones are
// translated here. Anything not listed (or a name inside a pattern) is shown as the data gives it; nothing is guessed.
// Keys are lower case; lookup ignores case and outer spaces ("Spun Off" and "Spun off" are both in the data).
const REASON_ID: Record<string, string> = {
  engine: "Mesin", collision: "Tabrakan", accident: "Kecelakaan", gearbox: "Gearbox", "spun off": "Spin keluar lintasan",
  suspension: "Suspensi", electrical: "Kelistrikan", transmission: "Transmisi", brakes: "Rem", clutch: "Kopling",
  "collision damage": "Rusak akibat tabrakan", hydraulics: "Hidraulik", "fuel system": "Sistem bahan bakar", turbo: "Turbo",
  overheating: "Panas berlebih", ignition: "Pengapian", "oil leak": "Oli bocor", throttle: "Katup gas", "out of fuel": "Kehabisan bahan bakar",
  halfshaft: "As roda (halfshaft)", "oil pressure": "Tekanan oli", wheel: "Roda", "fuel pump": "Pompa bahan bakar", withdrew: "Mengundurkan diri",
  differential: "Diferensial", handling: "Handling mobil", tyre: "Ban", "fuel leak": "Bahan bakar bocor", puncture: "Ban bocor",
  steering: "Kemudi", radiator: "Radiator", "wheel bearing": "Bantalan roda", "power unit": "Power unit", exhaust: "Knalpot",
  "fuel pressure": "Tekanan bahan bakar", alternator: "Alternator", "water leak": "Air bocor", driveshaft: "Poros penggerak",
  injection: "Injeksi", physical: "Masalah fisik", chassis: "Sasis", injury: "Cedera", "accident in practice": "Kecelakaan saat latihan",
  "technical infringements": "Pelanggaran teknis", battery: "Baterai", magneto: "Magneto", "push start": "Didorong saat start", axle: "As",
  fire: "Kebakaran", spin: "Spin", "car underweight": "Mobil kurang bobot", "fatal accident": "Kecelakaan fatal", "power loss": "Tenaga hilang",
  "oil pump": "Pompa oli", mechanical: "Masalah mekanis", distributor: "Distributor", "oil pipe": "Pipa oli", vibrations: "Getaran",
  "accident damage": "Rusak akibat kecelakaan", retirement: "Gagal finis", unwell: "Kurang sehat", "broken wing": "Sayap patah",
  "rear wing": "Sayap belakang", "water pressure": "Tekanan air", "wheel nut": "Mur roda", "illegal car change": "Pergantian mobil ilegal",
  "injury in practice": "Cedera saat latihan", "received outside assistance": "Menerima bantuan dari luar",
  "illegal skid block wear": "Keausan skid block melanggar aturan", "puncture damage": "Rusak akibat ban bocor", undertray: "Undertray",
  "money dispute": "Sengketa uang", "accident in qualifying": "Kecelakaan saat kualifikasi", "engine valve": "Katup mesin", "water pump": "Pompa air",
  "illegal rear wing": "Sayap belakang ilegal", "loose wheel": "Roda lepas", "ignored red light": "Menerobos lampu merah", turbocharger: "Turbocharger",
  "fatal accident in qualifying": "Kecelakaan fatal saat kualifikasi", "illegal pit stop": "Pit stop ilegal", "illegal start": "Start ilegal",
  "illegal brake ducts": "Saluran rem ilegal", compressor: "Kompresor", "front wing": "Sayap depan", "safety concerns": "Masalah keselamatan",
  "wheel rim": "Pelek roda", fuel: "Bahan bakar", "water pipe": "Pipa air", "reserve driver": "Pembalap cadangan", "fatal collision": "Tabrakan fatal",
  "car damaged in practice": "Mobil rusak saat latihan", "practice only": "Hanya ikut latihan", "fuel pipe": "Pipa bahan bakar",
  "reversed in pits": "Mundur di pit", unfit: "Tidak fit", "spark plugs": "Busi", "missed weight check": "Melewatkan penimbangan",
  "illegal bodywork": "Bodi ilegal", "illegal fuel": "Bahan bakar ilegal", "fuel rig": "Rig bahan bakar", pneumatics: "Pneumatik",
  "technical defect": "Cacat teknis", "oil line": "Saluran oli", supercharger: "Supercharger", "fatal accident in practice": "Kecelakaan fatal saat latihan",
  illness: "Sakit", camshaft: "Camshaft", "push start in pits": "Didorong start di pit", "camera car": "Mobil kamera", "fuel injection": "Injeksi bahan bakar",
  "illegal race entry": "Ikut balapan secara ilegal", "overtaking on formation lap": "Menyalip saat lap formasi", "accident in warm-up": "Kecelakaan saat pemanasan",
  "ignored black flag": "Mengabaikan bendera hitam", "broken floor": "Lantai mobil patah", "fire extinguisher": "Alat pemadam api",
  drivetrain: "Drivetrain", "launch control": "Launch control", "power steering": "Power steering", "brake bias": "Brake bias", electronics: "Elektronik",
  "coolant leak": "Pendingin bocor", stalled: "Mesin mati", "fatal accident in support race": "Kecelakaan fatal di balapan pendukung",
  "car unraceworthy": "Mobil tidak layak balap", starter: "Starter", "driving too slowly": "Terlalu lambat", "illegal tyre change": "Pergantian ban ilegal",
  "car seized by police": "Mobil disita polisi", "car not ready": "Mobil belum siap", "tyre dispute": "Sengketa ban",
  "incorrect grid formation": "Formasi grid salah", "ignored yellow flags": "Mengabaikan bendera kuning", "water radiator": "Radiator air",
  "incorrect starting procedure": "Prosedur start salah", "failed scrutineering": "Gagal pemeriksaan teknis",
  "rejoined track illegally": "Kembali ke lintasan secara ilegal", "additional brake fluid": "Cairan rem tambahan", "illegal car repairs": "Perbaikan mobil ilegal",
  "pit fire": "Kebakaran di pit", "failed to serve stop-go penalty": "Tidak menjalani penalti stop-go", "car damaged": "Mobil rusak", "safety belt": "Sabuk pengaman",
  "ignored yellow flags in practice": "Mengabaikan bendera kuning saat latihan", "illegal undertray mounting": "Pemasangan undertray ilegal",
  "wrong tyres": "Ban salah", "illegal front wing endplates": "Endplate sayap depan ilegal", "traction control": "Traction control", crankshaft: "Poros engkol",
  "ignored blue flags": "Mengabaikan bendera biru", "misled stewards": "Menyesatkan steward", airbox: "Airbox", "track rod": "Track rod",
  "kers failure": "KERS rusak", "illegal fuel meter": "Alat ukur bahan bakar ilegal", "hybrid system": "Sistem hibrida", "tyre temperature": "Suhu ban",
  "wheel hub": "Hub roda", mechenical: "Masalah mekanis", "fuel cell": "Fuel cell", "illegal floor": "Lantai mobil ilegal", "tyre shortage": "Kekurangan ban",
  "driveshaft hub": "Hub poros penggerak", "fuel sample": "Sampel bahan bakar", "cooling system": "Sistem pendingin",
  "car damaged in qualifying": "Mobil rusak saat kualifikasi", "accident on formation lap": "Kecelakaan di lap formasi", "pit stop issue": "Masalah pit stop",
  "safety switch": "Sakelar pengaman", "broken seat": "Jok patah",
};

// "Car raced by Hobbs" and "Caused collision with Trulli" carry a driver name, which stays as written.
const REASON_PATTERNS_ID: Array<[RegExp, string]> = [
  [/^car raced by (.+)$/i, "Mobil dikendarai $1"],
  [/^caused collision with (.+)$/i, "Menyebabkan tabrakan dengan $1"],
];

/** True when `raw` has an Indonesian text (a listed reason or a name pattern). The check uses it to find values the table misses. */
export function hasReasonTranslation(raw: string): boolean {
  const text = raw.trim();
  return text.toLowerCase() in REASON_ID || REASON_PATTERNS_ID.some(([pattern]) => pattern.test(text));
}

/** The reason a car stopped, in the reader's language. English and unknown values come back as the data wrote them. */
export function localizeReason(raw: string | null | undefined, locale: Locale): string {
  const text = (raw ?? "").trim();
  if (locale === "en" || !text) return text;
  const known = REASON_ID[text.toLowerCase()];
  if (known) return known;
  for (const [pattern, out] of REASON_PATTERNS_ID) if (pattern.test(text)) return text.replace(pattern, out);
  return text;
}
