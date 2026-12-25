import { Activity } from "@/components/ui/icons";
import { formatLapTime } from "@/lib/utils";
import type { CircuitDna, CircuitDnaRow } from "../lib/circuit-dna";
import { formatAltitude } from "./atlas-utils";

function seasonsLabel(row: CircuitDnaRow): string | null {
  if (row.firstSeason == null || row.lastSeason == null) return null;
  return row.firstSeason === row.lastSeason
    ? String(row.firstSeason)
    : `${row.firstSeason}–${row.lastSeason}`;
}

function formatCount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function rowCopy(row: CircuitDnaRow): { label: string; value: string; detail: string } {
  const races = `${row.sample} ${row.sample === 1 ? "race" : "races"}`;
  const parts = (...items: Array<string | null | false>) => items.filter(Boolean).join(" · ");
  switch (row.id) {
    case "pole":
      return {
        label: "Median pole lap",
        value: formatLapTime(row.headline),
        detail: parts(seasonsLabel(row), races),
      };
    case "overtakes":
      return {
        label: "Overtakes per race (median)",
        value: formatCount(row.headline),
        detail: parts(`most ${row.detail} in one race`, seasonsLabel(row), races),
      };
    case "pitLane":
      return {
        label: "Pit lane time per stop (median)",
        value: `${row.headline.toFixed(1)} s`,
        detail: parts(`${row.detail} stops`, seasonsLabel(row), races),
      };
    case "elevation":
      return {
        label: "Venue altitude",
        value: formatAltitude(row.headline),
        detail: "Fixed for the venue · 1 record",
      };
  }
}

export function CircuitDnaCard({ dna }: { dna: CircuitDna }) {
  const missing = dna.missing.map((item) => item.toLowerCase()).join(", ");
  return (
    <section className="rounded-xl border border-white/[0.08] bg-surface-sunken p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
        <Activity className="h-3.5 w-3.5 text-cyan-400" />
        <h3>Circuit DNA</h3>
      </div>
      <p className="mt-0.5 text-xs text-zinc-400">
        Every season this venue has hosted. Each line shows its own seasons and sample.
      </p>

      {dna.rows.length > 0 && (
        <div className="mt-2 divide-y divide-white/[0.06]">
          {dna.rows.map((row) => {
            const copy = rowCopy(row);
            return (
              <div key={row.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-zinc-300">{copy.label}</div>
                  <div className="mt-0.5 text-xs text-zinc-400">{copy.detail}</div>
                </div>
                <div className="shrink-0 font-mono text-sm font-semibold tabular-nums text-zinc-100">
                  {copy.value}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-2 border-t border-white/[0.06] pt-2 text-xs text-zinc-400">
        Not in the data yet: {missing}.
      </p>
    </section>
  );
}
