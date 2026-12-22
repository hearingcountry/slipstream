import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/useViewport";

/** Secondary content: a single button on phones until tapped, always shown on larger screens. */
export function MobileFold({ label, children }: { label: string; children: ReactNode }) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  if (!isMobile || open) return children;
  return (
    <Button variant="secondary" className="min-h-12 w-full" onClick={() => setOpen(true)}>
      {label}
    </Button>
  );
}
