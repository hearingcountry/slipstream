import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ChevronDown } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

/** Secondary telemetry actions behind one disclosure button. Escape or a tap outside closes it. */
export function TelemetryMoreMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const locale = useSlipstreamStore((s) => s.language);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    // shortcut: the panel anchors to the nearest positioned ancestor, which must be the command bar (position: relative); move to a portal if the menu is placed elsewhere
    <div ref={wrapRef}>
      <Button
        ref={buttonRef}
        variant="secondary"
        size="sm"
        aria-label={t("lab.menu.moreAria", locale)}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="h-9 px-2.5 text-xs sm:h-7 sm:px-2"
      >
        {t("lab.menu.more", locale)}
        <ChevronDown aria-hidden="true" className={cn("h-3 w-3 transition", open && "rotate-180")} />
      </Button>
      {open && (
        <div
          id={panelId}
          className="absolute right-0 top-full z-30 mt-1.5 max-h-[70vh] w-[min(18rem,calc(100vw-24px))] space-y-3 overflow-y-auto rounded-xl border border-white/12 bg-surface-raised p-3 shadow-2xl shadow-black/60"
        >
          {children}
        </div>
      )}
    </div>
  );
}
