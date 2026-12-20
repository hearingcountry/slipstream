import * as React from "react";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { cn } from "@/lib/utils";

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  className?: string;
  disabled?: boolean;
}

export function Switch({ checked, onCheckedChange, label, className, disabled }: SwitchProps) {
  return (
    <label
      className={cn(
        "inline-flex items-center gap-2 text-xs text-zinc-300 select-none cursor-pointer",
        disabled && "opacity-45 pointer-events-none",
        className,
      )}
    >
      <BaseSwitch.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-white/12 bg-surface-raised p-0.5 transition-colors data-[checked]:border-red-500/50 data-[checked]:bg-brand"
      >
        <BaseSwitch.Thumb className="block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform data-[checked]:translate-x-4" />
      </BaseSwitch.Root>
      {label && <span>{label}</span>}
    </label>
  );
}
