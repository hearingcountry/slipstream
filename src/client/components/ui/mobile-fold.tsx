import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/useViewport";

/** Secondary content: a single button on phones until tapped, always shown on larger screens. */
export function MobileFold({ label, children }: { label: string; children: ReactNode }) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isMobile && open) {
      contentRef.current?.focus({ preventScroll: true });
    }
  }, [isMobile, open]);

  if (!isMobile) return children;
  if (open) {
    return (
      <div ref={contentRef} tabIndex={-1} className="outline-none">
        {children}
      </div>
    );
  }
  return (
    <Button variant="secondary" aria-expanded={false} className="min-h-12 w-full" onClick={() => setOpen(true)}>
      {label}
    </Button>
  );
}
