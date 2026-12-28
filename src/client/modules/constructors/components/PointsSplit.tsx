import { Link } from "react-router";
import type { ConstructorStandingRound } from "@shared/types";
import { formatPointsValue } from "@/modules/compare";
import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

/** Share of a season's constructor points per team. The bar shows the split; the row under it opens each team. */
export function PointsSplit({ year, standings, colorOf }: {
  year: number;
  standings: ConstructorStandingRound[];
  colorOf: (constructorId: string) => string;
}) {
  const locale = useSlipstreamStore((s) => s.language);
  const scored = standings.filter((row) => row.points > 0);
  const total = scored.reduce((sum, row) => sum + row.points, 0);
  if (total === 0) return null;
  return (
    <div>
      <h2 className="text-xs font-medium text-zinc-300">{t("ctor.split.heading", locale)}</h2>
      <ul aria-hidden className="mt-2 flex gap-0.5">
        {scored.map((row) => {
          const share = (row.points / total) * 100;
          return (
            <li key={row.constructorId} className="min-w-1.5" style={{ flex: `${row.points} 1 0` }} title={t("ctor.split.tip", locale, { team: row.teamName, points: formatPointsValue(row.points, locale), pct: share.toFixed(0) })}>
              <span className="block h-3 rounded-sm" style={{ backgroundColor: colorOf(row.constructorId) }} />
              {share >= 9 && (
                <span className="mt-1.5 block truncate text-xs text-zinc-300">
                  <span className="hidden sm:inline">{row.teamName} </span>
                  <span className="font-semibold tabular-nums text-white">{share.toFixed(0)}%</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {/* The thin segments are 6 px and up, too small to tap, so each team links from this row instead. */}
      <ul className="mt-1 flex flex-wrap gap-x-1">
        {scored.map((row) => (
          <li key={row.constructorId}>
            <Link
              to={`/constructors/${encodeURIComponent(row.constructorId)}?year=${year}`}
              aria-label={t("ctor.split.label", locale, { team: row.teamName, points: formatPointsValue(row.points, locale), pct: ((row.points / total) * 100).toFixed(0) })}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-sm px-1.5 text-xs text-zinc-300 hover:text-white"
            >
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: colorOf(row.constructorId) }} />
              {row.teamName}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
