import { Fragment, type ReactNode } from "react";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { TELEMETRY_GLOSSARY } from "@/lib/telemetry-glossary";
import { cn } from "@/lib/utils";

/** Alternative spellings that should resolve to a glossary entry. */
const ALIASES: Record<string, string> = {
  apex: "Apex",
  throttle: "Throttle and brake",
  brake: "Throttle and brake",
  delta: "Delta",
  "dirty air": "Dirty air",
  "straight mode": "Straight mode / DRS",
  drs: "Straight mode / DRS",
  gear: "Gear and RPM",
  rpm: "Gear and RPM",
  "g-force": "G-force",
};

const BY_TERM = new Map(TELEMETRY_GLOSSARY.map((entry) => [entry.term, entry.meaning]));

export function glossaryMeaning(word: string): string | null {
  const key = ALIASES[word.trim().toLowerCase()] ?? word.trim();
  return BY_TERM.get(key) ?? null;
}

/**
 * Wraps a jargon word with a keyboard-focusable definition tooltip. Unknown
 * words render unchanged so it is always safe to wrap.
 */
export function Term({ children, word, className }: { children: ReactNode; word?: string; className?: string }) {
  const label = word ?? (typeof children === "string" ? children : "");
  const meaning = glossaryMeaning(label);
  if (!meaning) return <>{children}</>;
  return (
    <SimpleTooltip
      content={
        <span className="block max-w-[260px] text-xs leading-snug">
          <span className="block font-semibold text-white">{label}</span>
          {meaning}
        </span>
      }
    >
      <span
        tabIndex={0}
        role="note"
        aria-label={`${label}: ${meaning}`}
        className={cn(
          "cursor-help rounded-sm underline decoration-dotted decoration-zinc-500 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
          className,
        )}
      >
        {children}
      </span>
    </SimpleTooltip>
  );
}

const TERM_PATTERN = new RegExp(`\\b(${Object.keys(ALIASES).map((k) => k.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")).join("|")})\\b`, "gi");

/** Turn a plain sentence into nodes with glossary words wrapped in <Term>. */
export function withTerms(text: string): ReactNode {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(TERM_PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) parts.push(text.slice(last, index));
    parts.push(<Term key={`${index}-${match[0]}`}>{match[0]}</Term>);
    last = index + match[0].length;
  }
  if (last === 0) return text;
  if (last < text.length) parts.push(text.slice(last));
  return parts.map((node, i) => <Fragment key={i}>{node}</Fragment>);
}
