import { useEffect, useId, useMemo, useState } from "react";
import { buttonVariants, Button } from "@/components/ui/button";
import { t, type MessageKey } from "@/lib/i18n";
import { buildShareCard, SHARE_FORMAT_SIZE, SHARE_FORMATS, type ShareCardInput, type ShareFormat } from "@/lib/share-card";
import { canvasToPngBlob, drawShareCard } from "@/lib/share-card-render";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

const FORMAT_KEY: Record<ShareFormat, MessageKey> = { story: "share.format.story", square: "share.format.square" };

interface Made {
  blob: Blob;
  url: string;
  name: string;
  alt: string;
}

function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: Array<{ value: T; label: string }>; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-lg border border-border bg-surface-sunken p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-10 rounded-md px-3 text-sm font-medium transition-colors sm:min-h-8",
            value === option.value ? "bg-white/10 text-white" : "text-zinc-400 hover:text-zinc-100",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Opens a PNG share card (9:16 or 1:1) for the given cards. The PNG is drawn in the browser;
 * the download link saves it, and "Open image" is the fallback on phones that ignore downloads.
 * `resultVisible` is the spoiler decision made by the caller: false withholds every result.
 */
export function ShareCardPanel({ cards, resultVisible, fileBase }: { cards: ShareCardInput[]; resultVisible: boolean; fileBase: string }) {
  const locale = useSlipstreamStore((s) => s.language);
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [kindIndex, setKindIndex] = useState(0);
  const [format, setFormat] = useState<ShareFormat>("story");
  const [made, setMade] = useState<Made | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const card = cards[Math.min(kindIndex, cards.length - 1)];
  const copy = useMemo(() => (key: MessageKey, vars?: Record<string, string | number>) => t(key, locale, vars), [locale]);
  const cardKey = JSON.stringify([card, resultVisible, format, locale, fileBase]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let url: string | null = null;
    setMade(null);
    setFailed(false);
    const layout = buildShareCard(card, format, resultVisible, copy);
    const canvas = drawShareCard(layout);
    if (!canvas) {
      setFailed(true);
      return;
    }
    canvasToPngBlob(canvas)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        const ratio = SHARE_FORMAT_SIZE[format].ratio.replace(":", "x");
        setMade({ blob, url, name: `${fileBase}-${layout.kind}-${ratio}.png`, alt: t("share.previewAlt", locale, { kind: layout.eyebrow, format: copy(FORMAT_KEY[format]) }) });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // `card` is read through cardKey, its serialised form, so the effect re-runs on any change.
  }, [open, cardKey]);

  return (
    <div className="mt-4">
      <Button variant="secondary" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)}>
        {t("share.open", locale)}
      </Button>
      {open && (
        <section id={panelId} aria-label={t("share.title", locale)} className="mt-3 space-y-3 rounded-xl border border-white/10 bg-surface-raised p-3">
          {cards.length > 1 && (
            <Segmented
              label={t("share.kind.label", locale)}
              value={String(kindIndex)}
              onChange={(value) => setKindIndex(Number(value))}
              options={cards.map((item, index) => ({ value: String(index), label: copy(`share.kind.${item.kind}` as MessageKey) }))}
            />
          )}
          <Segmented
            label={t("share.format.label", locale)}
            value={format}
            onChange={setFormat}
            options={SHARE_FORMATS.map((value) => ({ value, label: copy(FORMAT_KEY[value]) }))}
          />
          {made ? (
            <img src={made.url} alt={made.alt} className="mx-auto max-h-[60vh] w-auto rounded-md" />
          ) : (
            <p role="status" className="text-sm text-zinc-400">
              {failed ? t("share.failed", locale) : t("share.making", locale)}
            </p>
          )}
          {made && (
            <div className="flex flex-wrap gap-2">
              {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
                <Button
                  type="button"
                  onClick={() => {
                    const file = new File([made.blob], made.name, { type: "image/png" });
                    const canShareFiles = navigator.canShare?.({ files: [file] }) ?? false;
                    void navigator
                      .share(
                        canShareFiles
                          ? { files: [file], title: document.title, url: window.location.href }
                          : { title: document.title, url: window.location.href },
                      )
                      .catch(() => {});
                  }}
                >
                  {locale === "id" ? "Bagikan" : "Share"}
                </Button>
              )}
              <a href={made.url} download={made.name} className={buttonVariants({ variant: typeof navigator !== "undefined" && typeof navigator.share === "function" ? "secondary" : "default" })}>
                {t("share.download", locale)}
              </a>
              <a href={made.url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}>
                {t("share.openImage", locale)}
              </a>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard?.writeText(window.location.href).then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  }).catch(() => {});
                }}
              >
                {copied ? (locale === "id" ? "Tersalin!" : "Copied!") : (locale === "id" ? "Salin tautan" : "Copy link")}
              </Button>
            </div>
          )}
          <p className="text-xs text-zinc-400">{t("share.saveHint", locale)}</p>
        </section>
      )}
    </div>
  );
}
