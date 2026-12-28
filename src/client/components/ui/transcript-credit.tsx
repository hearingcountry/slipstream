import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

/** Says who made the radio transcripts on screen. They are automatic, so they contain mistakes. */
export function TranscriptCredit({ sources }: { sources: readonly string[] }) {
  const locale = useSlipstreamStore((s) => s.language);
  if (sources.length === 0) return null;
  return (
    <p className="text-xs leading-relaxed text-zinc-400">
      {t("radio.transcript.lead", locale)}{" "}
      {sources.includes("mikcil") && (
        <a className="underline underline-offset-2" href="https://huggingface.co/datasets/MikCil/f1-team-radio" target="_blank" rel="noreferrer">
          MikCil F1 Team Radio, CC BY 4.0
        </a>
      )}
      {sources.length > 1 && t("radio.transcript.and", locale)}
      {sources.includes("whisper") && t("radio.transcript.whisper", locale)}.
    </p>
  );
}
