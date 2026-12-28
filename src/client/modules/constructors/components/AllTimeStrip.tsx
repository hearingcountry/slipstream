import type { ConstructorHistory } from "@shared/types";
import { t, type MessageKey } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

/** F1DB career totals. `history` is undefined while loading, so the strip holds its height. */
export function AllTimeStrip({ name, history }: { name: string; history: ConstructorHistory | undefined }) {
  const locale = useSlipstreamStore((s) => s.language);
  const totals = history?.totals;
  const stats: Array<[MessageKey, number | undefined]> = [
    ["ctor.stat.titles", totals?.championships],
    ["ctor.stat.wins", totals?.wins],
    ["ctor.stat.podiums", totals?.podiums],
    ["ctor.stat.poles", totals?.poles],
    ["ctor.stat.starts", totals?.starts],
  ];
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-8">
      <h2 className="text-xs font-medium text-zinc-300 sm:max-w-28">
        {history?.firstYear
          ? t("ctor.allTime.since", locale, { name, year: history.firstYear })
          : t("ctor.allTime", locale, { name })}
      </h2>
      <dl className="grid flex-1 grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-5">
        {stats.map(([key, value]) => (
          <div key={key} className="flex flex-col-reverse">
            <dt className="text-xs text-zinc-300">{t(key, locale)}</dt>
            <dd className="text-2xl font-bold leading-tight tabular-nums text-white">{value ?? "–"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
