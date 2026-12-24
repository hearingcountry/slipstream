/// <reference types="vite/client" />
import { credit, type Photo } from "./photos";

const URLS = import.meta.glob<string>("../assets/teams/*/*.webp", { eager: true, query: "?url", import: "default" });

/** `focusY` is the vertical object-position (%) that keeps the car or crew above the text in a wide header. */
type TeamPhoto = Photo & { focusY: number };

const by = (author: string, license: string) => (file: string, focusY = 80): TeamPhoto => ({ file, author, license, focusY });
const alberto = by("Alberto-g-rovi", "CC BY 3.0");
const bagge = by("Eustace Bagge", "CC BY-SA 4.0");
const china = by("Liauzh", "CC BY 4.0");
const jenRoss = by("Jen Ross", "CC BY 2.0");
const jenRoss83 = by("Jen_ross83", "CC BY 4.0");
const liauzh = by("Liauzh", "CC BY-SA 4.0");
const proessdorf = by("Steffen Prößdorf", "CC BY-SA 4.0");
const raich = by("Lukas Raich", "CC BY-SA 4.0");

// Self-hosted copies (resized, cropped) from Wikimedia Commons. Keep NOTICE.md in step.
const TEAM_PHOTOS: Record<number, Record<string, TeamPhoto>> = {
  2018: {
    ferrari: alberto("Sebastian Vettel-Test Days 2018 (5).jpg", 10),
    "force-india": alberto("Sergio Pérez-Test Days 2018 Circuit Barcelona (3).jpg", 60),
    haas: alberto("Kevin Magnussen-Test Days 2018 Circuit Barcelona (2).jpg", 20),
    mclaren: alberto("Stoffel Vandoorne-Test Days 2018 Circuit Barcelona (3).jpg", 100),
    mercedes: raich("FIA F1 Austria 2018 Bottas car.jpg", 20),
    "red-bull": raich("FIA F1 Austria 2018 Nr. 33 Verstappen.jpg", 80),
    renault: alberto("Niko Hulkenberg-Test Days 2018 Circuit Barcelona (2).jpg", 20),
    sauber: raich("FIA F1 Austria 2018 Nr. 16 Leclerc.jpg", 80),
    "toro-rosso": alberto("Pierre Gasly-Test Days 2018 Circuit Barcelona (4).jpg", 20),
    williams: alberto("Sergey SirotkinTest Days 2018 Circuit Barcelona (2).jpg", 60),
  },
  2019: {
    "alfa-romeo": by("Artes Max from Spain", "CC BY-SA 2.0")("Alfa Romeo C38 Antonio Giovinazzi ITA ALFA ROMEO RACING (46388731925).jpg", 60),
    ferrari: raich("FIA F1 Austria 2019 beide Ferrari.jpg", 40),
    haas: by("Steve Melnyk", "CC BY 2.0")("2019 Canadian Grand Prix Magnussen (48089395876).jpg", 90),
    mclaren: alberto("Carlos Sainz-Mclaren-2019 (1).jpg", 40),
    mercedes: by("emperornie", "CC BY-SA 2.0")("2019 Chinese Grand Prix Mercedes team (47606621861).jpg", 60),
    "racing-point": alberto("Sergio Perez-Racing Poin UK-2019 (1).jpg", 100),
    "red-bull": alberto("Max Verstappen-Red Bull-2019 (5).jpg", 40),
    renault: liauzh("Daniel Ricciardo, 2019 Chinese GP.jpg", 40),
    "toro-rosso": by("Renzopaso", "CC BY-SA 2.0")("2019 Formula One tests Barcelona, Kvyat (32341574547).jpg", 90),
    williams: raich("FIA F1 Austria 2019 Nr. 88 Kubica 1.jpg", 80),
  },
  2020: {
    "alfa-romeo": jenRoss("2020 F1 Pre-Season Testing Catalonia (49629597546).jpg", 80),
    alphatauri: bagge("Daniil Kvyat 2020 Tuscan Grand Prix - race day.jpg", 100),
    ferrari: jenRoss("2020 F1 Pre-Season Testing Catalonia (49629830792).jpg", 20),
    haas: alberto("Romain Grosjean-Haas VF-20 (1).jpg", 100),
    mclaren: jenRoss("Carlos Sainz, 2020 pre-season testing.jpg", 100),
    mercedes: bagge("Valtteri Bottas 2020 Tuscan Grand Prix - race day.jpg", 90),
    "racing-point": jenRoss("2020 F1 Pre-Season Testing Catalonia (49629872137).jpg", 20),
    "red-bull": jenRoss("Max Verstappen, 2020 pre-season testing.jpg", 20),
    renault: bagge("Daniel Ricciardo 2020 Tuscan Grand Prix 2 (cropped).jpg", 70),
    williams: bagge("George Russell 2020 Tuscan Grand Prix - race day.jpg", 100),
  },
  2021: {
    "alfa-romeo": raich("FIA F1 Austria 2021 Nr. 7 Räikkönen (side).jpg", 90),
    alphatauri: jenRoss("Alpha Tauri F1 Team Garage, British GP, Silverstone 2021 (51349286631).jpg", 20),
    alpine: raich("FIA F1 Austria 2021 Nr. 14 Alonso.jpg", 70),
    "aston-martin": jenRoss("2021 British Grand Prix (51349506563).jpg", 20),
    ferrari: jenRoss("2021 British Grand Prix (51349542978).jpg", 100),
    haas: raich("FIA F1 Austria 2021 Nr. 47 Schumacher.jpg"),
    mclaren: jenRoss("2021 British Grand Prix (51349530123).jpg", 80),
    mercedes: jenRoss("Mercedes F1 Team Garage, British GP, Silverstone 2021 (51348557562).jpg", 60),
    "red-bull": raich("FIA F1 Austria 2021 Nr. 33 Verstappen.jpg"),
    williams: jenRoss("2021 British Grand Prix (51348536677).jpg", 100),
  },
  2022: {
    "alfa-romeo": raich("FIA F1 Austria 2022 Nr. 77 Bottas.jpg", 70),
    alphatauri: raich("FIA F1 Austria 2022 Nr. 10 Gasly.jpg", 70),
    alpine: raich("FIA F1 Austria 2022 Nr. 14 Alonso.jpg", 70),
    "aston-martin": raich("FIA F1 Austria 2022 Nr. 18 Stroll.jpg", 70),
    ferrari: raich("FIA F1 Austria 2022 Nr. 55 Sainz (1).jpg", 70),
    haas: raich("FIA F1 Austria 2022 Nr. 20 Magnussen.jpg", 70),
    mclaren: raich("FIA F1 Austria 2022 Nr. 3 Ricciardo.jpg", 70),
    mercedes: raich("FIA F1 Austria 2022 Nr. 63 Russell.jpg", 70),
    "red-bull": raich("FIA F1 Austria 2022 Nr. 1 Verstappen.jpg", 70),
    williams: raich("FIA F1 Austria 2022 Nr. 6 Latifi.jpg", 70),
  },
  2023: {
    "alfa-romeo": raich("FIA F1 Austria 2023 Nr. 24 (1).jpg", 80),
    alphatauri: raich("FIA F1 Austria 2023 Nr. 21 (1).jpg", 80),
    alpine: raich("FIA F1 Austria 2023 Nr. 10 (1).jpg", 80),
    "aston-martin": raich("FIA F1 Austria 2023 Nr. 14 (1).jpg", 80),
    ferrari: raich("FIA F1 Austria 2023 Nr. 16 (1).jpg", 80),
    haas: raich("FIA F1 Austria 2023 Nr. 20 (1).jpg", 80),
    mclaren: raich("FIA F1 Austria 2023 Nr. 81 (1).jpg", 80),
    mercedes: raich("FIA F1 Austria 2023 Nr. 44 (1).jpg", 80),
    "red-bull": raich("FIA F1 Austria 2023 Nr. 1 (1).jpg", 80),
    williams: raich("FIA F1 Austria 2023 Nr. 23 (1).jpg", 80),
  },
  2024: {
    alpine: raich("FIA F1 Austria 2024 Nr. 31 Ocon.jpg", 90),
    "aston-martin": liauzh("AMR24 2024 Chinese GP.jpg", 60),
    ferrari: raich("FIA F1 Austria 2024 Nr. 55 Sainz.jpg", 80),
    haas: raich("FIA F1 Austria 2024 Nr. 20 Magnussen.jpg", 90),
    "kick-sauber": liauzh("Bottas & Zhou on the grid - Sprint race, Chinese GP 2024.jpg", 60),
    mclaren: liauzh("McLaren MCL38.jpg", 80),
    mercedes: proessdorf("2024-08-25 Motorsport, Formel 1, Großer Preis der Niederlande 2024 STP 3628 by Stepro.jpg", 30),
    rb: liauzh("RB VCARB01 2024 Chinese GP.jpg", 80),
    "red-bull": proessdorf("2024-08-25 Motorsport, Formel 1, Großer Preis der Niederlande 2024 STP 3630 by Stepro.jpg", 30),
    williams: by("JazzyJoeyD", "CC BY-SA 4.0")("Williams Racing 2024.jpg", 10),
  },
  2025: {
    alpine: jenRoss83("FIA F1 Imola 2025 No. 43 Colapinto (2).jpg", 80),
    "aston-martin": liauzh("2025 Japan GP - Aston Martin - AMR25 - Thursday.jpg", 40),
    ferrari: liauzh("2025 Japan GP - Ferrari - SF-25 - Thursday.jpg", 50),
    haas: jenRoss83("FIA F1 Imola 2025 No. 31 Ocon.jpg", 80),
    "kick-sauber": liauzh("2025 Japan GP - Sauber - Nico Hulkenberg - FP1.jpg", 80),
    mclaren: liauzh("2025 Japan GP - McLaren - MCL39 - Thursday.jpg", 50),
    mercedes: liauzh("2025 Japan GP - Mercedes - W16 - Thursday.jpg", 50),
    "racing-bulls": jenRoss83("FIA F1 Imola 2025 No. 30 Lawson (3).jpg", 90),
    "red-bull": jenRoss83("FIA F1 Imola 2025 No. 1 Verstappen (2).jpg", 90),
    williams: jenRoss83("FIA F1 Imola 2025 No. 55 Sainz.jpg", 100),
  },
  2026: {
    alpine: china("2026 Chinese GP - Alpine - Pierre Gasly - Qualifying.jpg"),
    "aston-martin": china("2026 Chinese GP - Aston Martin - Fernando Alonso - Qualifying.jpg"),
    audi: raich("FIA F1 Austria 2026 Nr. 5 Bortoleto (3).jpg"),
    cadillac: proessdorf("2026-08-21 Motorsport, Formel 1, Großer Preis der Niederlande 2026 STP 2069.jpg", 30),
    ferrari: china("2026 Chinese GP - Ferrari - Lewis Hamilton - Qualifying.jpg"),
    haas: china("2026 Chinese GP - Haas - Oliver Bearman - Qualifying.jpg"),
    mclaren: proessdorf("2026-08-23 Motorsport, Formel 1, Großer Preis der Niederlande 2026 STP 2889.jpg", 20),
    mercedes: china("2026 Chinese GP - Mercedes - George Russell - Qualifying.jpg"),
    "racing-bulls": china("2026 Chinese GP - Racing Bulls - Arvid Lindblad - Qualifying.jpg"),
    "red-bull": china("2026 Chinese GP - Red Bull - Max Verstappen - Qualifying.jpg"),
    williams: china("2026 Chinese GP - Williams - Alex Albon - Qualifying.jpg"),
  },
};

export function getTeamPhoto(year: number, constructorId: string) {
  const photo = TEAM_PHOTOS[year]?.[constructorId];
  if (!photo) return null;
  const path = `../assets/teams/${year}/${constructorId}`;
  return { ...credit(photo, URLS[`${path}-640.webp`], URLS[`${path}-1280.webp`]), focusY: photo.focusY };
}
