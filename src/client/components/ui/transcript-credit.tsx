/** Says who made the radio transcripts on screen. They are automatic, so they contain mistakes. */
export function TranscriptCredit({ sources }: { sources: readonly string[] }) {
  if (sources.length === 0) return null;
  return (
    <p className="text-xs leading-relaxed text-zinc-400">
      Transcripts are automatic and can be wrong. Source:{" "}
      {sources.includes("mikcil") && (
        <a className="underline underline-offset-2" href="https://huggingface.co/datasets/MikCil/f1-team-radio" target="_blank" rel="noreferrer">
          MikCil F1 Team Radio, CC BY 4.0
        </a>
      )}
      {sources.length > 1 && ", and "}
      {sources.includes("whisper") && "Whisper, run by this project"}.
    </p>
  );
}
