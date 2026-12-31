import { BookOpen, Sparkles, X } from "@/components/ui/icons";
import { openF1Guide } from "@/components/guide/F1GuideDialog";
import { Switch } from "@/components/ui/switch";
import type { Locale } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import type { SeasonOverviewResponse } from "@shared/types";

const COPY: Record<
  Locale,
  {
    eyebrow: string;
    title: string;
    desc: string;
    langLabel: string;
    spoilerLabel: string;
    pickDriver: string;
    anyDriver: string;
    openGuide: string;
    done: string;
    dismiss: string;
  }
> = {
  en: {
    eyebrow: "Quick setup · 10 seconds",
    title: "New to F1 or watching on a phone?",
    desc: "Set your language, spoiler protection, and an optional driver to follow — saved on this device only.",
    langLabel: "Language",
    spoilerLabel: "Spoiler-free mode (hide race winners until I tap Reveal)",
    pickDriver: "Follow a driver (optional)",
    anyDriver: "Skip for now — just browsing",
    openGuide: "Open F1 101 Guide",
    done: "Start exploring",
    dismiss: "Dismiss welcome card",
  },
  id: {
    eyebrow: "Pengaturan cepat · 10 detik",
    title: "Baru mengikuti F1 atau membuka lewat HP?",
    desc: "Atur bahasa, mode bebas spoiler, dan pembalap favorit opsional — tersimpan di perangkat ini tanpa akun.",
    langLabel: "Bahasa",
    spoilerLabel: "Mode bebas spoiler (sembunyikan pemenang sampai saya ketuk Buka)",
    pickDriver: "Ikuti pembalap (opsional)",
    anyDriver: "Lewati dulu — lihat-lihat saja",
    openGuide: "Buka Panduan F1 101",
    done: "Mulai jelajahi",
    dismiss: "Tutup sambutan",
  },
};

export function OnboardingWelcome({ overview }: { overview: SeasonOverviewResponse }) {
  const locale = useSlipstreamStore((s) => s.language);
  const setLanguage = useSlipstreamStore((s) => s.setLanguage);
  const spoilerFree = useSlipstreamStore((s) => s.spoilerFree);
  const setSpoilerFree = useSlipstreamStore((s) => s.setSpoilerFree);
  const followedDriverId = useSlipstreamStore((s) => s.followedDriverId);
  const setFollowedDriverId = useSlipstreamStore((s) => s.setFollowedDriverId);
  const onboardingSeen = useSlipstreamStore((s) => s.onboardingSeen);
  const setOnboardingSeen = useSlipstreamStore((s) => s.setOnboardingSeen);

  if (onboardingSeen) return null;

  const copy = COPY[locale];
  const drivers = overview.resultsMatrix
    .filter((d) => Object.keys(d.rounds).length > 0)
    .sort((a, b) => a.driverName.localeCompare(b.driverName));

  return (
    <section
      aria-label={copy.title}
      className="relative rounded-2xl border border-red-500/25 bg-surface-raised p-4 shadow-lg sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-red-400">
            <Sparkles className="size-3.5" />
            {copy.eyebrow}
          </p>
          <h2 className="mt-1 font-display text-base font-bold text-white sm:text-lg">
            {copy.title}
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-zinc-300">{copy.desc}</p>
        </div>
        <button
          type="button"
          onClick={() => setOnboardingSeen(true)}
          aria-label={copy.dismiss}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col justify-between gap-2 rounded-xl border border-white/[0.08] bg-surface-sunken p-3">
          <span className="text-xs font-medium text-zinc-300">{copy.langLabel}</span>
          <div className="inline-flex rounded-lg border border-white/10 bg-card p-0.5">
            {(["id", "en"] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                aria-pressed={locale === lang}
                onClick={() => setLanguage(lang)}
                className={`min-h-10 flex-1 rounded-md px-3 text-xs font-semibold transition sm:min-h-8 ${
                  locale === lang ? "bg-brand text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                {lang === "id" ? "Indonesia" : "English"}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center rounded-xl border border-white/[0.08] bg-surface-sunken p-3">
          <Switch
            checked={spoilerFree}
            onCheckedChange={setSpoilerFree}
            label={copy.spoilerLabel}
            className="min-h-11 text-xs text-zinc-200"
          />
        </div>

        {drivers.length > 0 && (
          <div className="flex flex-col justify-between gap-1.5 rounded-xl border border-white/[0.08] bg-surface-sunken p-3 sm:col-span-2 lg:col-span-1">
            <label htmlFor="onboarding-driver-pick" className="text-xs font-medium text-zinc-300">
              {copy.pickDriver}
            </label>
            <select
              id="onboarding-driver-pick"
              value={followedDriverId ?? ""}
              onChange={(e) => setFollowedDriverId(e.target.value || null)}
              className="min-h-11 rounded-lg border border-white/15 bg-card px-3 text-base text-zinc-100 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none sm:text-sm"
            >
              <option value="">{copy.anyDriver}</option>
              {drivers.map((d) => (
                <option key={d.driverId} value={d.driverId}>
                  {d.driverName}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => openF1Guide("format")}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/15 bg-surface-sunken px-4 text-xs font-semibold text-zinc-100 hover:bg-white/10"
        >
          <BookOpen className="size-4 text-red-400" />
          {copy.openGuide}
        </button>
        <button
          type="button"
          onClick={() => setOnboardingSeen(true)}
          className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 text-xs font-semibold text-white hover:bg-brand/90"
        >
          {copy.done}
        </button>
      </div>
    </section>
  );
}
