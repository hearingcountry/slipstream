import * as React from "react";
import { Combobox as BaseCombobox } from "@base-ui/react/combobox";
import { Check, ChevronDown, Search } from "@/components/ui/icons";
import type { SelectOption } from "@/components/ui/select";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

export interface ComboboxOption extends SelectOption {
  /** Extra words the search box should match, e.g. country or city. */
  keywords?: string;
}

interface ComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  options: ComboboxOption[];
  ariaLabel: string;
  placeholder?: string;
  searchPlaceholder?: string;
  className?: string;
  disabled?: boolean;
  /** Where to render the popup; needed inside a fullscreen element, which hides the rest of the body. */
  container?: React.RefObject<HTMLElement | null>;
}

/** Rendering all 860 drivers takes most of a second, so long lists show the first rows and rely on search. */
const MAX_ROWS = 100;

const matches = (option: ComboboxOption, query: string) => {
  const text = `${option.label} ${option.sublabel ?? ""} ${option.keywords ?? ""}`.toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every((word) => text.includes(word));
};

export function Combobox({
  value, onValueChange, options, ariaLabel, placeholder, searchPlaceholder, className, disabled, container,
}: ComboboxProps) {
  const locale = useSlipstreamStore((s) => s.language);
  placeholder ??= t("ui.select", locale);
  searchPlaceholder ??= t("ui.search", locale);
  const selected = options.find((o) => o.value === value) ?? null;

  return (
    <BaseCombobox.Root
      items={options}
      value={selected}
      onValueChange={(next) => { if (next) onValueChange(next.value); }}
      isItemEqualToValue={(a, b) => a.value === b.value}
      filter={matches}
      limit={MAX_ROWS}
      autoHighlight
      disabled={disabled}
    >
      <BaseCombobox.Trigger
        aria-label={selected ? `${ariaLabel}: ${selected.label}` : ariaLabel}
        className={cn(
          "inline-flex min-h-11 min-w-0 cursor-pointer items-center justify-between gap-2 rounded-lg border border-input bg-popover px-2.5 text-xs font-medium text-zinc-100 hover:border-white/60 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-45 sm:min-h-9",
          className,
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected?.dotColor && <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: selected.dotColor }} />}
          <span className="truncate">{selected?.label ?? placeholder}</span>
        </span>
        <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-zinc-400" />
      </BaseCombobox.Trigger>

      <BaseCombobox.Portal container={container}>
        <BaseCombobox.Positioner sideOffset={6} align="start" collisionPadding={8} className="z-50">
          <BaseCombobox.Popup
            aria-label={ariaLabel}
            className="flex max-h-[min(24rem,var(--available-height))] w-[max(var(--anchor-width),18rem)] max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-lg border border-white/12 bg-surface-raised text-zinc-100 shadow-2xl shadow-black/75"
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-white/10 px-3">
              <Search aria-hidden="true" className="size-4 shrink-0 text-zinc-500" />
              {/* 16px on phones: iOS zooms the page into anything smaller */}
              <BaseCombobox.Input
                placeholder={searchPlaceholder}
                className="h-11 w-full bg-transparent text-base text-white outline-none placeholder:text-zinc-500 sm:h-10 sm:text-sm"
              />
            </div>
            <BaseCombobox.Empty className="px-3 text-sm text-zinc-400 not-empty:py-4">{t("ui.noMatch", locale)}</BaseCombobox.Empty>
            <BaseCombobox.List className="min-h-0 overflow-y-auto p-1">
              {(option: ComboboxOption) => (
                <BaseCombobox.Item
                  key={option.value}
                  value={option}
                  className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm text-zinc-200 outline-none data-[highlighted]:bg-white/15 data-[selected]:text-white"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: option.dotColor ?? "transparent" }} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{option.label}</span>
                      {option.sublabel && <span className="block truncate text-xs text-zinc-400">{option.sublabel}</span>}
                    </span>
                  </span>
                  <BaseCombobox.ItemIndicator>
                    <Check className="size-3.5 shrink-0 text-red-400" />
                  </BaseCombobox.ItemIndicator>
                </BaseCombobox.Item>
              )}
            </BaseCombobox.List>
            {options.length > MAX_ROWS && (
              <p className="shrink-0 border-t border-white/10 px-3 py-2 text-xs text-zinc-400">
                {t("ui.typeToSearch", locale, { n: options.length })}
              </p>
            )}
          </BaseCombobox.Popup>
        </BaseCombobox.Positioner>
      </BaseCombobox.Portal>
    </BaseCombobox.Root>
  );
}
