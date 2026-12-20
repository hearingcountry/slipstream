import * as React from "react";
import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import { cn } from "@/lib/utils";

export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return <BaseTooltip.Provider delay={150}>{children}</BaseTooltip.Provider>;
}

export function SimpleTooltip({
  content,
  children,
  className,
}: {
  content: React.ReactNode;
  children: React.ReactElement;
  className?: string;
}) {
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner sideOffset={6} collisionPadding={8} className="z-50">
          <BaseTooltip.Popup
            className={cn(
              "max-w-[min(320px,calc(100vw-16px))] origin-[var(--transform-origin)] rounded-md border border-white/12 bg-surface-raised px-2.5 py-1.5 text-[11px] text-zinc-200 shadow-xl motion-safe:transition-[scale,opacity] duration-125 ease-[var(--interaction-ease-out)] data-[instant]:duration-0 motion-safe:data-[starting-style]:scale-97 data-[starting-style]:opacity-0 motion-safe:data-[ending-style]:scale-97 data-[ending-style]:opacity-0",
              className,
            )}
          >
            {content}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
