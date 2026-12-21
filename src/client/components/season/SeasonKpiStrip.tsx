import { useState } from "react";
import { Link } from "react-router";
import { HERO, heroBackground, seasonHeadline, tiAssetUrl } from "@shared/season-headline";
import type { SeasonOverviewResponse } from "@shared/types";
import { cn } from "@/lib/utils";
import { buildConstructorAssetMap } from "./season-helpers";

const formatInteger = new Intl.NumberFormat("en-US");
const formatPoints = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

function BannerImage({ src, className }: { src: string; className: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return null;
  return <img src={src} alt="" decoding="async" onError={() => setFailedSrc(src)} className={className} />;
}

export function SeasonKpiStrip({
  overview,
}: {
  overview: SeasonOverviewResponse;
}) {
  const { season, kpis, races, entrants, reliability } = overview;
  const { completed, isComplete, title, meta, champion } = seasonHeadline(overview);
  const team = kpis.wccLeader;
  const pit = kpis.fastestPitStop;
  const poles = kpis.mostPoles;
  const carImagePath = team ? buildConstructorAssetMap(entrants).get(team.constructorId)?.carImagePath : null;
  const tracked = races.filter((race) => race.overtakesCount != null);
  const totalFinishes = reliability.reduce((sum, row) => sum + row.finished, 0);
  const totalStarts = reliability.reduce((sum, row) => sum + row.finished + row.dnf + row.dsq + row.dns, 0);
  const finishRate = totalStarts > 0 ? (100 * totalFinishes) / totalStarts : null;

  return (
    <section className="space-y-4">
      {/* Keep this header and the champion banner in step with src/worker/first-paint.ts. */}
      <div className={HERO.header}>
        <h1 className={HERO.title}>{title}</h1>
        <p className={HERO.meta}>{meta}</p>
      </div>

      {champion && (
        <Link to={`/drivers/${champion.driverId}`} className={HERO.banner} style={{ background: heroBackground(champion.color) }}>
          {champion.number != null && <span aria-hidden="true" className={HERO.number}>{champion.number}</span>}
          {champion.image && <BannerImage src={champion.image.src} className={champion.image.cutout ? HERO.cutout : HERO.photo} />}
          <span className={HERO.shade} />
          <span className={HERO.label}>{champion.label}</span>
          <h2>
            <span className={HERO.first}>{champion.firstName}</span>{" "}
            <span className={HERO.last}>{champion.lastName}</span>
          </h2>
          <p className={HERO.stats}>
            <span><b className={HERO.points}>{champion.points}</b> points</span>
            <span>{champion.wins}</span>
            <span>{champion.teamName}</span>
            {champion.gap && <span>{champion.gap}</span>}
          </p>
        </Link>
      )}

      {team && (
        <Link
          to={`/constructors/${encodeURIComponent(team.constructorId)}?year=${season.year}`}
          className="@container relative isolate flex min-h-80 flex-col overflow-hidden rounded-2xl p-5 text-white sm:min-h-[30rem] sm:p-8"
          style={{ background: heroBackground(team.teamColor) }}
        >
          <span className={HERO.label}>{isComplete ? "Constructors’ champion" : "Constructors’ championship leader"}</span>
          {/* Long names ("Red Bull Racing") wrap onto a second line instead of shrinking. */}
          <h2 className="mt-1 text-[13.5cqi] leading-[0.95] font-extrabold tracking-[-0.04em] uppercase sm:text-[11cqi]">{team.name}</h2>
          <div className="flex flex-1 items-center justify-center py-4">
            {carImagePath && (
              <BannerImage
                src={tiAssetUrl(season.year, carImagePath, 1280)}
                // Cars before 2024 are only about 465 px wide, so they are not stretched across the banner.
                className={cn("w-full drop-shadow-[0_18px_18px_rgba(0,0,0,0.55)]", carImagePath.endsWith(".webp") ? "max-w-5xl" : "max-w-xl")}
              />
            )}
          </div>
          <p className={cn(HERO.stats, "mt-0")}>
            <span><b className={HERO.points}>{formatPoints.format(team.points)}</b> points</span>
            <span>{team.wins} {team.wins === 1 ? "win" : "wins"}</span>
          </p>
        </Link>
      )}

      <dl className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-xl border border-border bg-card xl:grid-cols-4 xl:divide-y-0">
        {[
          {
            label: "Most poles",
            value: poles ? formatInteger.format(poles.poles) : "—",
            note: poles ? <Link className="rounded-md hover:text-white hover:underline" to={`/drivers/${poles.driverId}`}>{poles.name}</Link> : "No qualifying data",
          },
          {
            label: "Fastest pit stop",
            value: pit ? `${pit.durationSec.toFixed(2)}s` : "—",
            note: pit ? <Link className="rounded-md hover:text-white hover:underline" to={`/${season.year}/race/${pit.round}`}>{pit.driverSurname} · {pit.teamName}</Link> : "No pit timing",
          },
          {
            label: "Overtakes",
            value: tracked.length ? formatInteger.format(kpis.totalOvertakes) : "—",
            note: tracked.length ? `across ${tracked.length} races` : "No overtake data",
          },
          {
            label: "Retirements",
            value: completed.length ? formatInteger.format(kpis.totalDnfs) : "—",
            note: finishRate == null ? "No finish data" : `${finishRate.toFixed(0)}% of starts finished`,
          },
        ].map((stat) => (
          <div key={stat.label} className="min-w-0 p-4 sm:p-5">
            <dt className="text-sm text-zinc-400">{stat.label}</dt>
            <dd className="mt-1.5 text-2xl font-semibold tabular-nums text-white">{stat.value}</dd>
            <dd className="mt-1 truncate text-sm text-zinc-400">{stat.note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
