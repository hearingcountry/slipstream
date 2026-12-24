import { Link } from "react-router";
import type { ConstructorStandingRound } from "@shared/types";

/** Share of a season's constructor points per team. Each segment opens that team. */
export function PointsSplit({ year, standings, colorOf }: {
  year: number;
  standings: ConstructorStandingRound[];
  colorOf: (constructorId: string) => string;
}) {
  const scored = standings.filter((row) => row.points > 0);
  const total = scored.reduce((sum, row) => sum + row.points, 0);
  if (total === 0) return null;
  return (
    <div>
      <h2 className="text-xs font-medium text-zinc-300">Share of all constructor points</h2>
      <ul className="mt-2 flex gap-0.5">
        {scored.map((row) => {
          const share = (row.points / total) * 100;
          return (
            <li key={row.constructorId} className="min-w-1.5" style={{ flex: `${row.points} 1 0` }}>
              <Link
                to={`/constructors/${encodeURIComponent(row.constructorId)}?year=${year}`}
                aria-label={`${row.teamName}: ${row.points} points, ${share.toFixed(0)}% of the total`}
                title={`${row.teamName}: ${row.points} points (${share.toFixed(0)}%)`}
                className="group block"
              >
                <span className="block h-3 rounded-sm transition-[filter] group-hover:brightness-125" style={{ backgroundColor: colorOf(row.constructorId) }} />
                {share >= 9 && (
                  <span className="mt-1.5 block truncate text-xs text-zinc-300 group-hover:text-white">
                    <span className="hidden sm:inline">{row.teamName} </span>
                    <span className="font-semibold tabular-nums text-white">{share.toFixed(0)}%</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
