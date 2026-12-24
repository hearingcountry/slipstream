import type { CSSProperties, ReactNode } from "react";
import { PhotoCredit } from "@/components/ui/photo-credit";
import type { getTeamPhoto } from "@/lib/team-photos";
import { cn } from "@/lib/utils";

/** Cut bottom-right corner; dropped on keyboard focus so the outline stays visible. */
export const NOTCH = "[clip-path:polygon(0_0,100%_0,100%_calc(100%-28px),calc(100%-28px)_100%,0_100%)] focus-visible:[clip-path:none]";

interface ConstructorHeroProps {
  photo: ReturnType<typeof getTeamPhoto>;
  color: string;
  car: ReactNode;
  /** Oversized backdrop text: the season on the list page, the position on a team page. */
  backdrop: string;
  eyebrow: ReactNode;
  title: string;
  summary: string | null;
  /** Full-width strip along the bottom edge. */
  footer?: ReactNode;
}

export function ConstructorHero({ photo, color, car, backdrop, eyebrow, title, summary, footer }: ConstructorHeroProps) {
  return (
    <section
      className={cn("relative isolate flex flex-col overflow-hidden rounded-2xl border-b-4 bg-surface-raised", NOTCH)}
      style={{ borderColor: color, "--team": color } as CSSProperties}
    >
      {photo ? (
        <>
          <img src={photo.large} srcSet={`${photo.small} 640w, ${photo.large} 1280w`} sizes="100vw" alt=""
            style={{ objectPosition: `50% ${photo.focusY}%` }}
            className="absolute inset-x-0 top-0 -z-10 aspect-[4/3] w-full object-cover [mask-image:linear-gradient(#000_65%,transparent)] sm:aspect-auto sm:h-[calc(100%-4rem)] sm:[mask-image:linear-gradient(#000_80%,transparent)]" />
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-black/20" />
        </>
      ) : (
        <>
          {/* Team-colour light behind the car, with speed lines that fade towards the text */}
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_70%_90%_at_78%_38%,color-mix(in_srgb,var(--team)_48%,transparent),transparent_72%),linear-gradient(100deg,color-mix(in_srgb,var(--team)_22%,transparent),transparent_45%)]" />
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[repeating-linear-gradient(-62deg,color-mix(in_srgb,var(--team)_22%,transparent)_0_2px,transparent_2px_26px)] [mask-image:linear-gradient(to_left,#000_10%,transparent_70%)]" />
          <p aria-hidden="true" className="pointer-events-none absolute right-3 top-0 -z-10 select-none text-[7.5rem] font-black italic leading-none tracking-tighter text-white/15 sm:right-16 sm:top-0 sm:text-[17rem]">
            {backdrop}
          </p>
          <div className="px-5 pb-1 pt-14 sm:absolute sm:right-6 sm:top-20 sm:w-[54%] sm:max-w-2xl sm:p-0 [&>span]:block [&_img]:drop-shadow-[0_22px_18px_rgba(0,0,0,0.65)]">{car}</div>
        </>
      )}
      {/* The scrim belongs to the text, so it stays dark behind every line however tall the text gets.
          Wide screens have room beside the text, so there the right side stays lighter. */}
      <div className={cn("p-5 sm:p-8", photo
        ? "mt-[34%] bg-[linear-gradient(to_top,rgb(0_0_0/0.92)_35%,rgb(0_0_0/0.6)_calc(100%-6rem),transparent)] pt-24 sm:mt-64 sm:pt-24 xl:bg-[radial-gradient(ellipse_88%_100%_at_bottom_left,rgb(0_0_0/0.85),rgb(0_0_0/0.66)_80%,transparent),linear-gradient(to_top,rgb(0_0_0/0.75),transparent_60%)]"
        : "sm:flex sm:min-h-[380px] sm:flex-col sm:justify-end")}>
        <div className={cn(!photo && "sm:max-w-[44%]")}>
          <p className="text-sm font-medium text-zinc-200">{eyebrow}</p>
          <h1 className="mt-1 text-balance text-4xl font-bold tracking-tight text-white sm:text-5xl xl:text-6xl">{title}</h1>
          {summary && <p className="mt-3 max-w-2xl text-pretty text-base leading-snug text-zinc-100 sm:text-lg">{summary}</p>}
          {photo && <PhotoCredit photo={photo} className="mt-3 text-zinc-300" />}
        </div>
      </div>
      {footer && <div className={cn("border-t border-white/10 px-5 py-4 sm:px-8", photo ? "bg-black/80" : "bg-black/45")}>{footer}</div>}
    </section>
  );
}
