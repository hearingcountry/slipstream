// Plain-English glossary shared by the telemetry story and the term tooltips.
export const TELEMETRY_GLOSSARY: Array<{ term: string; meaning: string }> = [
  { term: "Apex", meaning: "The slowest, innermost point of a corner. Carrying more speed through it usually means a quicker exit." },
  { term: "Throttle and brake", meaning: "How hard the driver presses each pedal, from 0% (off) to 100% (flat out or full braking)." },
  { term: "Delta", meaning: "The running time gap between two laps. When the line rises, the other driver is falling behind." },
  { term: "Dirty air", meaning: "Turbulent air behind another car. It reduces grip, so following closely costs lap time." },
  { term: "Straight mode / DRS", meaning: "A low-drag wing setting on straights that adds top speed. 2026 cars use Straight mode; older cars use DRS." },
  { term: "Gear and RPM", meaning: "Gear is the transmission ratio (1 to 8). RPM is how fast the engine spins, topping out around 12,000." },
  { term: "G-force", meaning: "A push on the body. 1 G is normal weight, and 5 G in a corner feels like five times heavier." },
];

// Race and season words. Kept apart from the telemetry list, which is shown in full on the telemetry page.
export const SEASON_GLOSSARY: Array<{ term: string; meaning: string }> = [
  { term: "P1", meaning: "Position 1, first place. In a race it is the winner; in the standings it is the leader." },
  { term: "Pole position", meaning: "The first spot on the grid, won by the fastest qualifying lap. Qualifying has been a Q1 to Q3 knockout since 2006; earlier seasons used other formats, and sprint weekends set a separate Sprint grid." },
  { term: "Lap", meaning: "One full trip round the circuit. A race is a set number of laps, and lap time is how long one takes." },
  { term: "Grid", meaning: "The starting order on the track, set by qualifying. P1 on the grid is pole position; a grid penalty moves a driver back." },
  { term: "Pit", meaning: "The pit lane and garages beside the track. A pit stop is the pause there to change tyres, or to repair the car." },
  { term: "Safety Car", meaning: "A road car that leads the field at a set speed after a crash or hazard, so marshals can work safely. Gaps between cars close up behind it." },
  { term: "DNF", meaning: "Did not finish: the car stopped before the race ended, for example after a crash or mechanical failure. Some tables show it as RET (retired)." },
  { term: "DNS", meaning: "Did not start: the driver was entered but never took the start, for example after a pre-race failure or a withdrawal." },
  { term: "DSQ", meaning: "Disqualified: the result was removed after the race, usually by the stewards for a rule breach. The driver loses that finish and its points." },
  { term: "VSC", meaning: "Virtual Safety Car: a race-wide slow-down where drivers must keep to a set minimum lap time, without a Safety Car bunching the field. It was introduced for the 2015 season. Pit stops lose less time under it." },
  { term: "FP", meaning: "Free Practice: the sessions before qualifying. A standard weekend has three (FP1 and FP2 on Friday, FP3 on Saturday); in the current format a sprint weekend has one (FP1). Practice times do not set the grid." },
  { term: "Stint", meaning: "One continuous run on one set of tyres, from the start to the first pit stop, or between two stops." },
  { term: "Undercut", meaning: "Pitting before a rival so your fresh tyres gain time on them. Works best when the new tyres are noticeably faster." },
  { term: "WDC", meaning: "World Drivers' Championship: the season's driver title, held since 1950 and won by the driver with the most points under that season's rules. Until 1991 only a set number of each driver's best results counted, so compare titles across eras with care." },
];

// Indonesian definitions for both lists, keyed by the English term. Terms stay as written (P1, DNF, Pole position).
const SEASON_MEANING_ID: Record<string, string> = {
  // Telemetry lab terms
  "Apex": "Titik paling lambat dan paling dalam di tikungan. Membawa lebih banyak kecepatan lewat sini biasanya berarti keluar tikungan lebih cepat.",
  "Throttle and brake": "Seberapa dalam pembalap menekan tiap pedal, dari 0% (lepas) sampai 100% (gas penuh atau rem penuh).",
  "Delta": "Selisih waktu berjalan antara dua lap. Saat garis naik, pembalap yang lain mulai tertinggal.",
  "Dirty air": "Udara bergejolak di belakang mobil lain. Udara ini mengurangi grip, jadi membuntuti terlalu dekat memakan waktu lap.",
  "Straight mode / DRS": "Pengaturan sayap berhambatan rendah di lintasan lurus yang menambah kecepatan puncak. Mobil 2026 memakai Straight mode; mobil lama memakai DRS.",
  "Gear and RPM": "Gigi adalah rasio transmisi (1 sampai 8). RPM adalah seberapa cepat mesin berputar, maksimal sekitar 12000.",
  "G-force": "Dorongan pada tubuh. 1 G sama dengan berat normal, dan 5 G di tikungan terasa lima kali lebih berat.",
  // Race and season terms
  "P1": "Posisi 1, tempat pertama. Dalam balapan berarti pemenang; dalam klasemen berarti pemimpin.",
  "Pole position": "Posisi pertama di grid, diraih lewat putaran kualifikasi tercepat. Kualifikasi memakai sistem gugur Q1 sampai Q3 sejak 2006; musim sebelumnya memakai format lain, dan akhir pekan sprint menentukan grid Sprint terpisah.",
  "Lap": "Satu putaran penuh mengelilingi sirkuit. Balapan berlangsung beberapa lap, dan waktu lap adalah lama satu putaran. Istilah ini dipakai apa adanya di liputan F1 berbahasa Indonesia.",
  "Grid": "Urutan start di lintasan, ditentukan kualifikasi. P1 di grid berarti pole position; penalti grid memundurkan pembalap.",
  "Pit": "Jalur pit dan garasi di samping lintasan. Pit stop adalah berhenti di sana untuk ganti ban atau memperbaiki mobil.",
  "Safety Car": "Mobil jalan raya yang memimpin barisan dengan kecepatan tetap setelah kecelakaan atau bahaya, agar petugas lintasan bisa bekerja aman. Jarak antarmobil merapat di belakangnya.",
  "DNF": "Tidak finis: mobil berhenti sebelum balapan berakhir, misalnya karena kecelakaan atau kerusakan mekanis. Sebagian tabel menulisnya RET (retired).",
  "DNS": "Tidak start: pembalap terdaftar tetapi tidak pernah ikut start, misalnya karena kegagalan sebelum balapan atau mengundurkan diri.",
  "DSQ": "Didiskualifikasi: hasil dicabut setelah balapan, biasanya oleh stewards karena melanggar aturan. Pembalap kehilangan finis dan poinnya.",
  "VSC": "Virtual Safety Car: perlambatan untuk seluruh balapan. Pembalap harus menjaga waktu putaran minimum, tanpa Safety Car yang merapatkan barisan. Diperkenalkan untuk musim 2015. Pit stop kehilangan waktu lebih sedikit saat VSC.",
  "FP": "Free Practice: sesi latihan sebelum kualifikasi. Akhir pekan standar punya tiga sesi (FP1 dan FP2 hari Jumat, FP3 hari Sabtu); pada format saat ini akhir pekan sprint hanya punya satu (FP1). Waktu latihan tidak menentukan grid.",
  "Stint": "Satu rangkaian putaran dengan satu set ban, dari start sampai pit stop pertama, atau di antara dua pit stop.",
  "Undercut": "Masuk pit lebih dulu dari lawan agar ban baru memberi keunggulan waktu. Paling efektif jika ban baru jauh lebih cepat.",
  "WDC": "World Drivers' Championship: gelar juara dunia pembalap untuk musim itu, diraih pembalap dengan poin terbanyak menurut aturan musim tersebut. Diberikan sejak 1950. Sampai 1991 hanya sejumlah hasil terbaik tiap pembalap yang dihitung, jadi bandingkan gelar lintas era dengan hati-hati.",
};

// Indonesian names for the telemetry terms shown in the lab's glossary list. Terms not listed keep their English name.
const TELEMETRY_TERM_ID: Record<string, string> = {
  "Throttle and brake": "Throttle dan rem",
  "Gear and RPM": "Gigi dan RPM",
};

/** The name of a telemetry term in the reader's language. */
export function glossaryTermName(term: string, locale: "en" | "id" = "en"): string {
  return (locale === "id" && TELEMETRY_TERM_ID[term]) || term;
}

/** Definition for a term from either list, matched ignoring case. Returns null for unknown terms. Indonesian falls back to English where no translation exists. */
export function lookupGlossary(term: string, locale: "en" | "id" = "en"): string | null {
  const key = term.trim().toLowerCase();
  const entry = [...TELEMETRY_GLOSSARY, ...SEASON_GLOSSARY].find((item) => item.term.toLowerCase() === key);
  if (!entry) return null;
  return (locale === "id" && SEASON_MEANING_ID[entry.term]) || entry.meaning;
}
