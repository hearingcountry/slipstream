import * as React from "react";
import { Select as BaseSelect } from "@base-ui/react/select";
import { Check, ChevronDown } from "@/components/ui/icons";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
  dotColor?: string;
}

interface ReuiSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
  align?: "start" | "center" | "end";
}

export function ReuiSelect({
  value,
  onValueChange,
  options,
  placeholder,
  className,
  disabled,
  ariaLabel,
  align = "start",
}: ReuiSelectProps) {
  const locale = useSlipstreamStore((s) => s.language);
  placeholder ??= t("ui.select", locale);
  const selected = options.find((o) => o.value === value);

  return (
    <BaseSelect.Root
      value={value}
      onValueChange={(next) => {
        if (next != null) onValueChange(String(next));
      }}
      disabled={disabled}
    >
      <BaseSelect.Trigger
        aria-label={ariaLabel && selected ? `${ariaLabel}: ${selected.label}` : ariaLabel}
        className={cn(
          "inline-flex min-h-11 sm:min-h-9 min-w-[110px] items-center justify-between gap-2 rounded-lg border border-input bg-popover px-2.5 text-xs font-medium text-zinc-100 hover:border-white/60 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45 cursor-pointer",
          className,
        )}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {selected?.dotColor && (
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: selected.dotColor }}
            />
          )}
          <span className="truncate">{selected?.label ?? placeholder}</span>
        </span>
        <BaseSelect.Icon className="shrink-0 text-zinc-400">
          <ChevronDown className="h-3.5 w-3.5" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>

      <BaseSelect.Portal>
        <BaseSelect.Positioner
          sideOffset={6}
          align={align}
          collisionPadding={8}
          className="z-50"
        >
          <BaseSelect.Popup className="max-h-[min(18rem,var(--available-height))] min-w-[var(--anchor-width)] max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg border border-white/12 bg-surface-raised p-1 text-zinc-100 shadow-2xl shadow-black/75">
            <BaseSelect.List>
              {options.map((opt) => (
                <BaseSelect.Item
                  key={opt.value}
                  value={opt.value}
                  className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs text-zinc-200 outline-none data-[highlighted]:bg-white/15 data-[selected]:text-white sm:min-h-8 sm:py-1.5"
                >
                  <span className="flex min-w-0 items-center gap-2 truncate">
                    {opt.dotColor && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: opt.dotColor }}
                      />
                    )}
                    <span className="truncate">{opt.label}</span>
                    {opt.sublabel && (
                      <span className="ml-1 shrink-0 font-mono text-xs text-zinc-500">
                        {opt.sublabel}
                      </span>
                    )}
                  </span>
                  <BaseSelect.ItemIndicator>
                    <Check className="h-3.5 w-3.5 shrink-0 text-red-400" />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
