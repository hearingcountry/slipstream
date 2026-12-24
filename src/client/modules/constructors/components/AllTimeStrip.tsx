import type { ConstructorHistory } from "@shared/types";

/** F1DB career totals. `history` is undefined while loading, so the strip holds its height. */
export function AllTimeStrip({ name, history }: { name: string; history: ConstructorHistory | undefined }) {
  const totals = history?.totals;
  const stats: Array<[string, number | undefined]> = [
    ["Titles", totals?.championships],
    ["Wins", totals?.wins],
    ["Podiums", totals?.podiums],
    ["Poles", totals?.poles],
    ["Race starts", totals?.starts],
  ];
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-8">
      <h2 className="text-xs font-medium text-zinc-300 sm:max-w-28">
        All time as {name}{history?.firstYear ? `, since ${history.firstYear}` : ""}
      </h2>
      <dl className="grid flex-1 grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-5">
        {stats.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-xs text-zinc-300">{label}</dt>
            <dd className="text-2xl font-bold leading-tight tabular-nums text-white">{value ?? "–"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
