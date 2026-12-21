/// <reference types="vite/client" />
const URLS = import.meta.glob<string>("../assets/teams/*.webp", { eager: true, query: "?url", import: "default" });

// Self-hosted copies (resized) of Wikimedia Commons photos. Keep NOTICE.md in step.
const china = (file: string) => ({ file, author: "Liauzh", license: "CC BY 4.0" });

const PHOTOS_2026: Record<string, { file: string; author: string; license: string }> = {
  alpine: china("2026 Chinese GP - Alpine - Pierre Gasly - Qualifying.jpg"),
  "aston-martin": china("2026 Chinese GP - Aston Martin - Fernando Alonso - Qualifying.jpg"),
  audi: { file: "FIA F1 Austria 2026 Nr. 5 Bortoleto (3).jpg", author: "Lukas Raich", license: "CC BY-SA 4.0" },
  cadillac: china("2026 Chinese GP - Cadillac - Valtteri Bottas - Qualifying.jpg"),
  ferrari: china("2026 Chinese GP - Ferrari - Lewis Hamilton - Qualifying.jpg"),
  haas: china("2026 Chinese GP - Haas - Oliver Bearman - Qualifying.jpg"),
  mclaren: china("2026 Chinese GP - McLaren - Lando Norris - Qualifying.jpg"),
  mercedes: china("2026 Chinese GP - Mercedes - George Russell - Qualifying.jpg"),
  "racing-bulls": china("2026 Chinese GP - Racing Bulls - Arvid Lindblad - Qualifying.jpg"),
  "red-bull": china("2026 Chinese GP - Red Bull - Max Verstappen - Qualifying.jpg"),
  williams: china("2026 Chinese GP - Williams - Alex Albon - Qualifying.jpg"),
};

export function getTeamPhoto(year: number, constructorId: string) {
  const photo = year === 2026 ? PHOTOS_2026[constructorId] : undefined;
  if (!photo) return null;
  return {
    ...photo,
    small: URLS[`../assets/teams/${constructorId}-640.webp`],
    large: URLS[`../assets/teams/${constructorId}-1280.webp`],
    source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(photo.file.replaceAll(" ", "_"))}`,
  };
}
