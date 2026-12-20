import { useState } from "react";
import { BookOpen, CircleHelp, Download, Flag } from "@/components/ui/icons";
import { Term, withTerms } from "@/components/ui/term";
import { applyWatermark } from "@/lib/watermark";
import { TELEMETRY_GLOSSARY, type LapStory } from "@/lib/lap-story";
import { cn } from "@/lib/utils";

export type TelemetryViewMode = "story" | "pro";

interface ModeToggleProps {
  mode: TelemetryViewMode;
  onChange: (mode: TelemetryViewMode) => void;
}

export function TelemetryModeToggle({ mode, onChange }: ModeToggleProps) {
  const options: Array<{ value: TelemetryViewMode; label: string; hint: string }> = [
    { value: "story", label: "Story", hint: "Plain-English summary" },
    { value: "pro", label: "Pro", hint: "Every chart and table" },
  ];
  return (
    <div role="group" aria-label="Telemetry detail level" className="inline-flex rounded-lg border border-border bg-surface-sunken p-0.5">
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
function exportStoryPng(story: LapStory): void {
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

  add("The lap in plain English", 22, 500, "#a8a8b3", 14);
  add(story.headline, 44, 700, "#ffffff", 14);
  if (story.gapExplainer) add(story.gapExplainer, 26, 400, "#d4d4d8", 28);
  const bulletColor = { gain: "#34d399", loss: "#f87171", neutral: "#8b8b96" } as const;
  for (const finding of story.findings) add(finding.text, 24, 400, "#e4e4e7", 12, bulletColor[finding.tone]);
  for (const corner of story.corners) {
    add(`${corner.label}: ${corner.winner.name} +${corner.apexDeltaKph.toFixed(1)} km/h at the apex (${Math.round(corner.winnerApexKph)} km/h)`, 22, 400, "#d4d4d8", 10, corner.winner.color);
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
  const [saving, setSaving] = useState(false);
  if (!story) {
    return (
      <section aria-live="polite" className="rounded-2xl border border-border bg-card p-5 text-sm text-zinc-400">
        <p className="font-semibold text-zinc-200">The lap in plain English</p>
        <p className="mt-1">
          {loading
            ? "Reading the telemetry…"
            : "Pick two drivers and a lap above and this panel will explain, in plain words, who was quicker and where."}
        </p>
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
            The lap in plain English
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setSaving(true);
              try {
                exportStoryPng(story);
              } finally {
                setTimeout(() => setSaving(false), 600);
              }
            }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-surface-raised px-3 text-sm font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white disabled:opacity-60 sm:min-h-9"
          >
            <Download aria-hidden="true" className="size-4" />
            Save as image
          </button>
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
            Corners that made the difference
          </p>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-3">
            {story.corners.map((corner) => (
              <li key={corner.label} className="rounded-xl border border-border bg-surface-sunken p-3.5">
                <p className="text-sm text-zinc-400">{corner.label}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-white">+{corner.apexDeltaKph.toFixed(1)} km/h</p>
                <p className="mt-1 text-sm leading-snug text-zinc-300">
                  <span className="font-semibold" style={{ color: corner.winner.color }}>
                    {corner.winner.name}
                  </span>{" "}
                  was quicker through the <Term>apex</Term>, at {Math.round(corner.winnerApexKph)} km/h.
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {story.fact && (
        <p className="border-t border-border px-5 py-3.5 text-sm text-zinc-400">
          <span className="font-semibold text-zinc-300">Did you know? </span>
          {withTerms(story.fact)}
        </p>
      )}

      <details className="group border-t border-border px-5 py-3.5">
        <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white [&::-webkit-details-marker]:hidden">
          <CircleHelp aria-hidden="true" className="size-4" />
          What do these terms mean?
        </summary>
        <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {TELEMETRY_GLOSSARY.map((entry) => (
            <div key={entry.term}>
              <dt className="text-sm font-semibold text-zinc-100">{entry.term}</dt>
              <dd className="text-sm leading-snug text-zinc-400">{entry.meaning}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
