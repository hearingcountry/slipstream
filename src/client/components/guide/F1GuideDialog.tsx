import { useEffect, useRef, useState } from "react";
import { BookOpen, RotateCcw, Sparkles, Trophy, X } from "@/components/ui/icons";
import type { Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

type GuideTab = "format" | "points" | "tyres" | "rules2026" | "quiz";

interface QuizQuestion {
  q: Record<Locale, string>;
  options: Record<Locale, string[]>;
  answer: number;
  explain: Record<Locale, string>;
}

const QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    q: {
      en: "In a standard F1 weekend, which session decides the starting grid for Sunday's Grand Prix?",
      id: "Pada akhir pekan F1 standar, sesi mana yang menentukan posisi start (grid) balapan hari Minggu?",
    },
    options: {
      en: ["FP1–FP3 (Free Practice)", "Qualifying (Q1–Q3)", "Sprint Shootout"],
      id: ["FP1–FP3 (Latihan Bebas)", "Kualifikasi (Q1–Q3)", "Sprint Shootout"],
    },
    answer: 1,
    explain: {
      en: "Qualifying uses three knockout rounds (Q1, Q2, Q3). Practice times never set the grid.",
      id: "Kualifikasi memakai sistem gugur Q1–Q3. Waktu latihan bebas tidak menentukan posisi start.",
    },
  },
  {
    q: {
      en: "Which dry tyre compound gives the most grip and fastest single-lap speed, but wears out quickest?",
      id: "Kompon ban kering mana yang memberi grip paling tinggi dan tercepat, tetapi paling cepat habis?",
    },
    options: {
      en: ["Soft (Red)", "Medium (Yellow)", "Hard (White)"],
      id: ["Soft / Lunak (Merah)", "Medium / Sedang (Kuning)", "Hard / Keras (Putih)"],
    },
    answer: 0,
    explain: {
      en: "Soft tyres heat up fast for qualifying and short stints; Hard tyres last longest in the race.",
      id: "Ban Soft cepat panas untuk kualifikasi dan stint pendek; ban Hard paling awet untuk jarak jauh.",
    },
  },
  {
    q: {
      en: "What replaced traditional DRS overtaking wings on 2026 Formula 1 cars?",
      id: "Apa yang menggantikan sayap DRS tradisional pada mobil Formula 1 musim 2026?",
    },
    options: {
      en: ["Active Aero (Straight Mode) + Override Mode", "Refuelling pit stops", "Manual gearbox shifts"],
      id: ["Active Aero (Straight Mode) + Override Mode", "Isi ulang bahan bakar di pit", "Transmisi manual"],
    },
    answer: 0,
    explain: {
      en: "2026 cars open front & rear wings in Straight Mode on straights and use electrical Override Mode when chasing closely.",
      id: "Mobil 2026 membuka sayap depan & belakang di Straight Mode dan memakai tenaga listrik Override Mode saat menyalip.",
    },
  },
];

const GUIDE_COPY: Record<
  Locale,
  {
    title: string;
    subtitle: string;
    close: string;
    tabs: Record<GuideTab, string>;
    formatTitle: string;
    formatBullets: string[];
    pointsTitle: string;
    pointsBullets: string[];
    tyresTitle: string;
    tyresBullets: string[];
    rulesTitle: string;
    rulesBullets: string[];
    quizTitle: string;
    quizScore: (score: number, total: number) => string;
    quizRetry: string;
  }
> = {
  en: {
    title: "F1 101 Pocket Guide",
    subtitle: "Everything you need to enjoy a race weekend without memorizing jargon.",
    close: "Close",
    tabs: {
      format: "Weekend",
      points: "Points",
      tyres: "Tyres",
      rules2026: "2026 Rules",
      quiz: "60s Quiz",
    },
    formatTitle: "How an F1 weekend works",
    formatBullets: [
      "Standard weekend: 3 Practice sessions (FP1–FP3) for setup, Qualifying (Q1 → Q2 → Q3 knockout) to set Sunday's grid, then the Grand Prix.",
      "Sprint weekend: 1 Practice (FP1), Sprint Qualifying (SQ), a shorter ~100 km Sprint race on Saturday, then main Qualifying and the Grand Prix.",
      "Q1 & Q2 eliminate the slowest cars; Q3 decides the Top 10 and Pole Position (P1).",
    ],
    pointsTitle: "Points & the two championships",
    pointsBullets: [
      "Grand Prix Top 10 score: 25 – 18 – 15 – 12 – 10 – 8 – 6 – 4 – 2 – 1.",
      "Sprint Top 8 score: 8 – 7 – 6 – 5 – 4 – 3 – 2 – 1.",
      "Drivers' Championship (WDC): individual driver points. Constructors' Championship (WCC): combined points of both cars in a team.",
    ],
    tyresTitle: "Tyres & pit strategy",
    tyresBullets: [
      "Soft (Red): fastest grip, shortest life. Medium (Yellow): balanced. Hard (White): slowest warm-up, longest stint.",
      "Pirelli picks 3 dry compounds per race from C1 (hardest) to C6 (softest) to suit the track.",
      "Dry races require using at least 2 different dry compounds (you must pit at least once). Wet races use Intermediate (Green) or Full Wet (Blue).",
    ],
    rulesTitle: "What changed in 2026?",
    rulesBullets: [
      "Active Aero (Straight Mode): front and rear wings flatten on designated straights to cut drag for every car.",
      "Override Mode: replaces DRS as the overtaking aid — chasing within 1 second unlocks extra electrical boost.",
      "50/50 Power Unit: roughly half of total power now comes from the electric MGU-K battery.",
    ],
    quizTitle: "60-Second F1 Mini Quiz",
    quizScore: (score, total) => `Score: ${score} / ${total}`,
    quizRetry: "Try again",
  },
  id: {
    title: "Panduan Saku F1 101",
    subtitle: "Ringkasan cepat untuk menikmati akhir pekan balapan tanpa harus hafal istilah teknis.",
    close: "Tutup",
    tabs: {
      format: "Format",
      points: "Poin",
      tyres: "Ban",
      rules2026: "Aturan 2026",
      quiz: "Kuis 60 dtk",
    },
    formatTitle: "Alur akhir pekan balapan F1",
    formatBullets: [
      "Akhir pekan standar: 3 sesi latihan (FP1–FP3) untuk setelan mobil, Kualifikasi (sistem gugur Q1 → Q2 → Q3) penentu urutan start, lalu Grand Prix hari Minggu.",
      "Akhir pekan Sprint: 1 sesi latihan (FP1), Sprint Qualifying (SQ), balapan pendek Sprint ~100 km, lalu Kualifikasi utama dan Grand Prix.",
      "Q1 & Q2 menyisihkan mobil paling lambat; Q3 memperebutkan 10 besar dan Pole Position (start P1).",
    ],
    pointsTitle: "Sistem poin & dua kejuaraan",
    pointsBullets: [
      "Poin Grand Prix (10 besar): 25 – 18 – 15 – 12 – 10 – 8 – 6 – 4 – 2 – 1.",
      "Poin Sprint (8 besar): 8 – 7 – 6 – 5 – 4 – 3 – 2 – 1.",
      "Juara Pembalap (WDC): poin individu. Juara Konstruktor (WCC): gabungan poin kedua pembalap dalam satu tim.",
    ],
    tyresTitle: "Ban & strategi pit stop",
    tyresBullets: [
      "Soft / Lunak (Merah): paling lengket & cepat, paling cepat aus. Medium (Kuning): seimbang. Hard / Keras (Putih): paling awet untuk stint panjang.",
      "Pirelli memilih 3 kompon kering per balapan dari skala C1 (paling keras) sampai C6 (paling lunak) sesuai karakter sirkuit.",
      "Balapan kering wajib memakai minimal 2 kompon berbeda (harus pit minimal 1 kali). Saat hujan dipakai ban Intermediate (Hijau) atau Full Wet (Biru).",
    ],
    rulesTitle: "Apa yang baru di musim 2026?",
    rulesBullets: [
      "Active Aero (Straight Mode): sayap depan & belakang membuka di lintasan lurus untuk mengurangi hambatan udara bagi semua mobil.",
      "Override Mode: menggantikan DRS sebagai alat bantu salip — saat membuntuti di bawah 1 detik, pembalap mendapat tambahan tenaga listrik.",
      "Power Unit 50/50: sekitar separuh tenaga mobil kini berasal dari motor listrik MGU-K.",
    ],
    quizTitle: "Kuis Mini F1 60 Detik",
    quizScore: (score, total) => `Skor: ${score} / ${total}`,
    quizRetry: "Ulangi kuis",
  },
};

export function F1GuideDialog() {
  const locale = useSlipstreamStore((s) => s.language);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<GuideTab>("format");
  const [answers, setAnswers] = useState<Record<number, number>>({});

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: GuideTab }>).detail;
      if (detail?.tab) setTab(detail.tab);
      dialogRef.current?.showModal();
    };
    window.addEventListener("slipstream:guide", onOpen);
    return () => window.removeEventListener("slipstream:guide", onOpen);
  }, []);

  const copy = GUIDE_COPY[locale];
  const answeredCount = Object.keys(answers).length;
  const score = QUIZ_QUESTIONS.reduce((acc, q, idx) => (answers[idx] === q.answer ? acc + 1 : acc), 0);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="f1-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) dialogRef.current?.close();
      }}
      className="fixed inset-x-0 top-4 mx-auto max-h-[85dvh] w-[min(94vw,600px)] overflow-hidden rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/75 backdrop:backdrop-blur-sm sm:inset-0 sm:m-auto"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border p-4">
        <div className="min-w-0">
          <h2 id="f1-guide-title" className="flex items-center gap-2 font-display text-base font-bold text-white">
            <BookOpen className="size-4 shrink-0 text-red-400" />
            {copy.title}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">{copy.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label={copy.close}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" />
        </button>
      </div>

      <div role="tablist" aria-label={copy.title} className="flex gap-1 overflow-x-auto border-b border-border px-4 py-2">
        {(Object.keys(copy.tabs) as GuideTab[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "min-h-11 shrink-0 rounded-lg px-3 text-xs font-semibold transition sm:min-h-9",
              tab === key ? "bg-brand text-white" : "text-zinc-400 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            {copy.tabs[key]}
          </button>
        ))}
      </div>

      <div className="max-h-[58dvh] space-y-3 overflow-y-auto p-4 text-sm text-zinc-200">
        {tab === "format" && (
          <Section title={copy.formatTitle} bullets={copy.formatBullets} />
        )}
        {tab === "points" && (
          <Section title={copy.pointsTitle} bullets={copy.pointsBullets} />
        )}
        {tab === "tyres" && (
          <Section title={copy.tyresTitle} bullets={copy.tyresBullets} />
        )}
        {tab === "rules2026" && (
          <Section title={copy.rulesTitle} bullets={copy.rulesBullets} />
        )}
        {tab === "quiz" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-white">
                <Sparkles className="size-4 text-amber-400" />
                {copy.quizTitle}
              </h3>
              {answeredCount === QUIZ_QUESTIONS.length && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                  <Trophy className="size-3.5" />
                  {copy.quizScore(score, QUIZ_QUESTIONS.length)}
                </span>
              )}
            </div>

            {QUIZ_QUESTIONS.map((item, qIdx) => {
              const picked = answers[qIdx];
              const isAnswered = picked !== undefined;
              return (
                <div key={qIdx} className="space-y-2 rounded-xl border border-white/10 bg-surface-sunken p-3">
                  <p className="text-xs font-semibold text-white">
                    {qIdx + 1}. {item.q[locale]}
                  </p>
                  <div className="grid gap-1.5">
                    {item.options[locale].map((opt, oIdx) => {
                      const isCorrect = oIdx === item.answer;
                      const isPicked = picked === oIdx;
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          disabled={isAnswered}
                          onClick={() => setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                          className={cn(
                            "min-h-11 rounded-lg border px-3 py-2 text-left text-xs transition",
                            !isAnswered && "border-white/10 bg-card text-zinc-200 hover:border-white/30",
                            isAnswered && isCorrect && "border-emerald-500/50 bg-emerald-500/15 text-emerald-200",
                            isAnswered && isPicked && !isCorrect && "border-red-500/50 bg-red-500/15 text-red-200",
                            isAnswered && !isPicked && !isCorrect && "border-white/5 bg-card/40 text-zinc-500",
                          )}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {isAnswered && (
                    <p className="text-xs text-zinc-300">{item.explain[locale]}</p>
                  )}
                </div>
              );
            })}

            {answeredCount > 0 && (
              <button
                type="button"
                onClick={() => setAnswers({})}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/15 bg-surface-raised px-3 text-xs font-semibold text-zinc-200 hover:bg-white/10"
              >
                <RotateCcw className="size-3.5" />
                {copy.quizRetry}
              </button>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}

function Section({ title, bullets }: { title: string; bullets: string[] }) {
  return (
    <div className="space-y-2.5">
      <h3 className="font-display text-sm font-bold text-white">{title}</h3>
      <ul className="space-y-2">
        {bullets.map((line, i) => (
          <li key={i} className="flex items-start gap-2 rounded-xl border border-white/[0.07] bg-surface-sunken p-3 text-xs leading-relaxed text-zinc-200">
            <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-red-500" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function openF1Guide(tab?: GuideTab) {
  window.dispatchEvent(new CustomEvent("slipstream:guide", { detail: { tab } }));
}
