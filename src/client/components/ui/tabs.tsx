import * as React from "react";
import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import { cn } from "@/lib/utils";

function Tabs({ className, ...props }: React.ComponentProps<typeof BaseTabs.Root>) {
  return <BaseTabs.Root data-slot="tabs" className={cn("flex flex-col gap-4", className)} {...props} />;
}

function TabsList({
  className,
  children,
  ...props
}: React.ComponentProps<typeof BaseTabs.List>) {
  return (
    <BaseTabs.List
      data-slot="tabs-list"
      className={cn(
        "relative inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-surface-sunken p-1",
        className,
      )}
      {...props}
    >
      {children}
    </BaseTabs.List>
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof BaseTabs.Tab>) {
  return (
    <BaseTabs.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative z-10 inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md min-h-11 px-3 py-2 sm:min-h-0 sm:py-1.5 text-xs font-medium text-zinc-400 cursor-pointer select-none",
        // Selection reads as a lift, not a flat swap: the chip rises and the
        // label brightens, both animated with the app's shared easing.
        "transition-[color,background-color,box-shadow,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
        // No focus-visible override here: the shared outline in index.css shows on the active tab too (its ring-1 hides a focus ring).
        "hover:bg-white/[0.05] hover:text-zinc-200",
        "data-[active]:bg-surface-elevated data-[active]:text-zinc-50 data-[active]:shadow-[0_1px_0_rgba(255,255,255,0.08)_inset] data-[active]:ring-1 data-[active]:ring-white/10",
        "data-[active]:-translate-y-px",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
        // Phones show the label only, so tab rows stay short and calm.
        "max-sm:[&_svg]:hidden",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof BaseTabs.Panel>) {
  return (
    <BaseTabs.Panel
      data-slot="tabs-content"
      // The panel keeps the shared focus outline: a focused panel with no outline gave no visible focus (2.4.7).
      className={cn(className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
