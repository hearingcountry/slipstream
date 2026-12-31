import * as React from "react";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { cn } from "@/lib/utils";

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}

export function Switch({ checked, onCheckedChange, label, ariaLabel, className, disabled }: SwitchProps) {
  return (
    <label
      className={cn(
        "inline-flex items-center gap-2 text-xs text-zinc-300 select-none",
        disabled && "opacity-45 pointer-events-none",
        className,
      )}
    >
      {/* The cursor belongs to the focusable switch, not the label text (2.1.1). Each stays 24 px tall (2.5.8). */}
      <BaseSwitch.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-label={ariaLabel}
        className="relative inline-flex h-6 w-9 shrink-0 cursor-pointer items-center rounded-full border border-white/12 bg-surface-raised p-0.5 transition-colors data-[checked]:border-red-500/50 data-[checked]:bg-brand"
      >
        <BaseSwitch.Thumb className="block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform data-[checked]:translate-x-4" />
      </BaseSwitch.Root>
      {label && <span>{label}</span>}
    </label>
  );
}
