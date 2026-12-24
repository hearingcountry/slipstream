/// <reference types="vite/client" />
const URLS = import.meta.glob<string>("../assets/{teams,circuits}/*.webp", { eager: true, query: "?url", import: "default" });

// Self-hosted copies (resized), from Wikimedia Commons unless `source` says otherwise. Keep NOTICE.md in step.
const china = (file: string) => ({ file, author: "Liauzh", license: "CC BY 4.0" });

type Photo = { file: string; author: string; license: string; source?: string };

const PHOTOS_2026: Record<string, Photo> = {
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

const planet = (file: string) => ({ file, author: "Planet Labs, Inc.", license: "CC BY-SA 4.0" });

const CIRCUIT_PHOTOS: Record<string, Photo> = {
  austin: { file: "Circuit of the Americas aerial view from WN4430.jpg", author: "Spheroidite", license: "CC0" },
  bahrain: planet("Bahrain International Circuit, November 2, 2017 SkySat.jpg"),
  baku: planet("Baku City Circuit, April 9, 2018 SkySat.jpg"),
  catalunya: planet("Circuit de Barcelona-Catalunya, April 19, 2018 SkySat.jpg"),
  hockenheimring: planet("Hockenheimring, April 29, 2018 SkySat.jpg"),
  hungaroring: planet("Hungaroring, April 28, 2018 SkySat.jpg"),
  imola: { file: "Autodromo aerea poster.jpg", author: "Marpol", license: "Public domain" },
  interlagos: planet("Autódromo José Carlos Pace, July 3, 2018 SkySat (cropped).jpg"),
  istanbul: { file: "Istanbul Park aerial.jpg", author: "Adbar", license: "CC BY-SA 3.0" },
  jeddah: {
    file: "S2B_37QED_20261126_0_L2A",
    author: "Contains modified Copernicus Sentinel data 2026",
    license: "Copernicus Sentinel terms",
    source: "https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_37QED_20261126_0_L2A",
  },
  "las-vegas": { file: "2024 Las Vegas Grand Prix at the Sphere - Saturday, November 23, Orbi.jpg", author: "Nascar9919", license: "CC BY 4.0" },
  lusail: { file: "WTCC 2016, Qatar.jpg", author: "Dmitry Racer", license: "CC BY-SA 4.0" },
  "marina-bay": { file: "Singapore (SG), Marina Bay Street Circuit, F1 Pit Building -- 2019 -- 4478.jpg", author: "Dietmar Rabich", license: "CC BY-SA 4.0" },
  madring: {
    file: "S2C_30TVK_20260912_0_L2A",
    author: "Contains modified Copernicus Sentinel data 2026",
    license: "Copernicus Sentinel terms",
    source: "https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2C_30TVK_20260912_0_L2A",
  },
  melbourne: planet("Melbourne Grand Prix Circuit, March 22, 2018 SkySat (cropped).jpg"),
  "mexico-city": planet("Autódromo Hermanos Rodríguez, June 4, 2018 SkySat.jpg"),
  miami: { file: "Miami Grand Prix startfinish.jpg", author: "Bassfish22", license: "CC BY-SA 4.0" },
  monaco: planet("Circuit de Monaco, April 1, 2018 SkySat (cropped).jpg"),
  montreal: planet("Circuit Gilles-Villeneuve, May 29, 2018 SkySat.jpg"),
  monza: planet("Autodromo Nazionale Monza, April 22, 2018 SkySat (cropped).jpg"),
  mugello: { file: "Mugello circuit gare in corso.jpg", author: "Anna.Massini", license: "CC BY-SA 4.0" },
  nurburgring: { file: "Nürburgring 096x.jpg", author: "Wolkenkratzer", license: "CC BY-SA 4.0" },
  "paul-ricard": planet("Circuit Paul Ricard, April 22, 2018 SkySat (cropped).jpg"),
  portimao: { file: "Autódromo Internacional do Algarve - Portimão - Portugal 🇵🇹 (53657009099).jpg", author: "Vitor Oliveira", license: "CC BY-SA 2.0" },
  sepang: { file: "Bird-eye view of Sepang F1 Circuit - panoramio.jpg", author: "CK Tan", license: "CC BY 3.0" },
  shanghai: planet("Shanghai International Circuit, April 7, 2018 SkySat (rotated).jpg"),
  silverstone: planet("Silverstone Circuit, July 2, 2018 SkySat (cropped).jpg"),
  sirius: planet("Sochi Autodrom, July 10, 2018 SkySat (cropped).jpg"),
  "spa-francorchamps": planet("Circuit de Spa-Francorchamps, April 22, 2018 SkySat (cropped).jpg"),
  spielberg: planet("Red Bull Ring, April 18, 2018 SkySat.jpg"),
  suzuka: { file: "Suzuka Circuit Grandstands Start-Finish Straight.jpg", author: "BWard 1997", license: "CC BY 4.0" },
  "yas-marina": { file: "North Grandstand at the Yas Marina circuit in Abu Dhabi.jpg", author: "TravelPhotosNL", license: "CC BY-SA 4.0" },
  zandvoort: { file: "Circuit Park Zandvoort aerial photo.jpg", author: "Quistnix", license: "CC BY-SA 3.0" },
};

function resolve(folder: string, id: string, photo: Photo | undefined) {
  if (!photo) return null;
  return {
    ...photo,
    small: URLS[`../assets/${folder}/${id}-640.webp`],
    large: URLS[`../assets/${folder}/${id}-1280.webp`],
    source: photo.source ?? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(photo.file.replaceAll(" ", "_"))}`,
  };
}

export const getTeamPhoto = (year: number, constructorId: string) =>
  resolve("teams", constructorId, year === 2026 ? PHOTOS_2026[constructorId] : undefined);

export const getCircuitPhoto = (circuitId: string) => resolve("circuits", circuitId, CIRCUIT_PHOTOS[circuitId]);

export type CreditedPhoto = NonNullable<ReturnType<typeof resolve>>;
