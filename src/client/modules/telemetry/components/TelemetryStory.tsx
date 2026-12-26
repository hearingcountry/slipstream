import { BookOpen, CircleHelp, Flag } from "@/components/ui/icons";
import { Term, withTerms } from "@/components/ui/term";
import { applyWatermark } from "@/lib/watermark";
import { type LapStory } from "@/modules/telemetry/lib/lap-story";
import { TELEMETRY_GLOSSARY, glossaryTermName, lookupGlossary } from "@/lib/telemetry-glossary";
import { cn } from "@/lib/utils";
import { formatNumber, t, type Locale } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

export type TelemetryViewMode = "story" | "pro";

interface ModeToggleProps {
  mode: TelemetryViewMode;
  onChange: (mode: TelemetryViewMode) => void;
}

export function TelemetryModeToggle({ mode, onChange }: ModeToggleProps) {
  const locale = useSlipstreamStore((s) => s.language);
  const options: Array<{ value: TelemetryViewMode; label: string; hint: string }> = [
    { value: "story", label: t("lab.story.mode.story", locale), hint: t("lab.story.mode.storyHint", locale) },
    { value: "pro", label: t("lab.story.mode.pro", locale), hint: t("lab.story.mode.proHint", locale) },
  ];
  return (
    <div role="group" aria-label={t("lab.story.toggleAria", locale)} className="inline-flex rounded-lg border border-border bg-surface-sunken p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          title={option.hint}
          aria-pressed={mode === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-9 rounded-md px-3.5 text-sm font-medium transition-colors sm:min-h-8",
            mode === option.value ? "bg-white/10 text-white" : "text-zinc-400 hover:text-zinc-100",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}


function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Draw the story onto a canvas, stamp the Slipstream mark, and download a PNG. */
export function exportStoryPng(story: LapStory, locale: Locale = "en"): void {
  const scale = 2;
  const width = 1200;
  const pad = 56;
  const font = "'Geist', ui-sans-serif, system-ui, sans-serif";
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) return;

  const sections: Array<{ lines: string[]; size: number; weight: number; color: string; gap: number; bullet?: string }> = [];
  const add = (text: string, size: number, weight: number, color: string, gap: number, bullet?: string) => {
    measure.font = `${weight} ${size}px ${font}`;
    sections.push({ lines: wrapLines(measure, text, width - pad * 2 - (bullet ? 28 : 0)), size, weight, color, gap, bullet });
  };

  add(t("lab.story.title", locale), 22, 500, "#a8a8b3", 14);
  add(story.headline, 44, 700, "#ffffff", 14);
  if (story.gapExplainer) add(story.gapExplainer, 26, 400, "#d4d4d8", 28);
  const bulletColor = { gain: "#34d399", loss: "#f87171", neutral: "#8b8b96" } as const;
  for (const finding of story.findings) add(finding.text, 24, 400, "#e4e4e7", 12, bulletColor[finding.tone]);
  for (const corner of story.corners) {
    add(
      t("lab.story.exportCorner", locale, {
        label: corner.label,
        name: corner.winner.name,
        kph: formatNumber(corner.apexDeltaKph, 1, locale),
        apex: Math.round(corner.winnerApexKph),
      }),
      22, 400, "#d4d4d8", 10, corner.winner.color);
  }

  let height = pad;
  for (const section of sections) height += section.lines.length * section.size * 1.3 + section.gap;
  height += pad + 40;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = Math.ceil(height) * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(scale, scale);
  ctx.fillStyle = "#101011";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#c5161c";
  ctx.fillRect(0, 0, width, 6);
  ctx.textBaseline = "top";

  let y = pad;
  for (const section of sections) {
    ctx.font = `${section.weight} ${section.size}px ${font}`;
    section.lines.forEach((line, index) => {
      if (section.bullet && index === 0) {
        ctx.fillStyle = section.bullet;
        ctx.beginPath();
        ctx.arc(pad + 6, y + section.size * 0.65, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = section.color;
      ctx.fillText(line, pad + (section.bullet ? 28 : 0), y);
      y += section.size * 1.3;
    });
    y += section.gap;
  }

  const dpr = window.devicePixelRatio || 1;
  applyWatermark(canvas, { height: 44 / dpr, padding: 28 / dpr, opacity: 0.8 });

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `slipstream-lap-story-${story.faster.code}-vs-${story.slower.code}.png`.toLowerCase();
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}

export function TelemetryStory({ story, loading }: { story: LapStory | null; loading: boolean }) {
  const locale = useSlipstreamStore((s) => s.language);
  if (!story) {
    return (
      <section aria-live="polite" className="rounded-2xl border border-border bg-card p-5 text-sm text-zinc-400">
        <p className="font-semibold text-zinc-200">{t("lab.story.title", locale)}</p>
        <p className="mt-1">{loading ? t("lab.story.loading", locale) : t("lab.story.empty", locale)}</p>
      </section>
    );
  }

  const toneClass = { gain: "bg-emerald-400", loss: "bg-red-400", neutral: "bg-zinc-500" } as const;

  return (
    <section aria-labelledby="story-title" className="rounded-2xl border border-border bg-card">
      <div className="space-y-1.5 p-5 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id="story-title" className="flex items-center gap-1.5 text-sm font-medium text-zinc-400">
            <BookOpen aria-hidden="true" className="size-4" />
            {t("lab.story.title", locale)}
          </p>
        </div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-white">
          <span style={{ color: story.faster.color }}>{story.faster.name}</span>
          {story.headline.slice(story.faster.name.length)}
        </h2>
        {story.gapExplainer && <p className="max-w-3xl text-base text-zinc-300">{story.gapExplainer}</p>}
      </div>

      {story.findings.length > 0 && (
        <ul className="space-y-2.5 border-t border-border px-5 py-4">
          {story.findings.map((finding) => (
            <li key={finding.text} className="flex items-start gap-3 text-[15px] leading-snug text-zinc-200">
              <span className={cn("mt-[7px] size-2 shrink-0 rounded-full", toneClass[finding.tone])} aria-hidden="true" />
              <span>{withTerms(finding.text)}</span>
            </li>
          ))}
        </ul>
      )}

      {story.corners.length > 0 && (
        <div className="border-t border-border px-5 py-4">
          <p className="flex items-center gap-1.5 text-sm font-medium text-zinc-300">
            <Flag aria-hidden="true" className="size-4" />
            {t("lab.story.corners", locale)}
          </p>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-3">
            {story.corners.map((corner) => (
              <li key={corner.label} className="rounded-xl border border-border bg-surface-sunken p-3.5">
                <p className="text-sm text-zinc-400">{corner.label}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-white">+{formatNumber(corner.apexDeltaKph, 1, locale)} km/h</p>
                <p className="mt-1 text-sm leading-snug text-zinc-300">
                  <span className="font-semibold" style={{ color: corner.winner.color }}>
                    {corner.winner.name}
                  </span>{" "}
                  {t("lab.story.cornerQuicker", locale)} <Term>apex</Term>
                  {t("lab.story.cornerAt", locale, { kph: Math.round(corner.winnerApexKph) })}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {story.fact && (
        <p className="border-t border-border px-5 py-3.5 text-sm text-zinc-400">
          <span className="font-semibold text-zinc-300">{t("lab.story.didYouKnow", locale)} </span>
          {withTerms(story.fact)}
        </p>
      )}

      <details className="group border-t border-border px-5 py-3.5">
        <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white [&::-webkit-details-marker]:hidden">
          <CircleHelp aria-hidden="true" className="size-4" />
          {t("lab.story.terms", locale)}
        </summary>
        <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {TELEMETRY_GLOSSARY.map((entry) => (
            <div key={entry.term}>
              <dt className="text-sm font-semibold text-zinc-100">{glossaryTermName(entry.term, locale)}</dt>
              <dd className="text-sm leading-snug text-zinc-400">{lookupGlossary(entry.term, locale) ?? entry.meaning}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
