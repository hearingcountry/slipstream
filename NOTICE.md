# Third-party notices

The Slipstream **source code** is released under the [MIT License](LICENSE).
That license does **not** cover the data and assets below, which keep their
own terms. Redistributing a build or database snapshot means following them.

| Material | Source | License |
| --- | --- | --- |
| Championship data, results, FIA pit stops, circuit SVGs | [F1DB](https://github.com/f1db/f1db) | CC BY 4.0 |
| Lap timing, telemetry, weather, race control, radio, imagery, penalty points | [TracingInsights](https://github.com/TracingInsights/2026) season repositories & [PenaltyPoints](https://github.com/TracingInsights/PenaltyPoints) | Apache 2.0, MIT, or creator permission |
| DHL pit-stop timings | [TracingInsights PitStops](https://github.com/TracingInsights-Archive/PitStops) | MIT |
| Team-radio transcripts | [MikCil/f1-team-radio](https://huggingface.co/datasets/MikCil/f1-team-radio); clips it does not cover, including qualifying and sprints, are transcribed with [Whisper](https://github.com/openai/whisper) | CC BY 4.0; Whisper is MIT |
| 3D car models in `public/models/` | CarlosCG31 on Sketchfab: [Formula F222 Ultimate](https://sketchfab.com/3d-models/formula-f222-ultimate-de780743451748d6b5567b1e190c7908), [Formula F226](https://sketchfab.com/3d-models/formula-f226-a4dd03155ab64a6a9b7c677af189c1a1) | CC BY 4.0 |
| 3D skies, trees and ground textures in `public/textures/` | [Poly Haven](https://polyhaven.com) | CC0 |
| Engine sound measurements in `src/client/lib/nightflight-engine-synth.ts` | see [Engine sounds](#engine-sounds) | CC0, CC BY-SA 3.0 |
| Circuit boundaries, world map | [f1-circuits](https://github.com/bacinger/f1-circuits), [world-atlas](https://github.com/topojson/world-atlas) | see upstream |

Formula 1, F1, FIA, team names, driver names and logos are trademarks of their
respective owners. Slipstream is unofficial and not affiliated with or endorsed
by Formula 1, the FIA or any team.

## Engine sounds

The V6 uses the original motor sample bank from [Vegas GP 2026 Replay by osadavc](https://github.com/osadavc/vegas-gp-2026-replay/blob/7da92b44b1f327f29b22460ae425ff1f592a145b/docs/SOUND.md). The unmodified `motors.bin` in `public/audio/vegas-replay/` contains crank-angle textures derived from Vegas onboards, Bahrain practice starts, and Spa trackside recordings. Slipstream reads those textures in sync with its own telemetry.

The V8, V10 and the fallback V6 are synthesised in the browser. Their overtone levels were measured from these recordings.

- V6 hybrid: "[Monza track side.wav](https://freesound.org/s/410894/)" by wandererscapes, CC0.
- V8: "[F-1raceCar-IdleAndRaceStartDemo.wav](https://freesound.org/s/181187/)" by Ears68, CC0.
- V10: "[Red Bull-Cosworth RB1 (2005).ogg](https://commons.wikimedia.org/wiki/File:Red_Bull-Cosworth_RB1_(2005).ogg)" by Edvvc, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

## 3D skies and textures

`public/textures/` holds resized, recoloured copies of Poly Haven assets, all CC0: "Kloofendal 48d Partly Cloudy (Pure Sky)", "Belfast Sunset (Pure Sky)", "Leafy Grass", "Asphalt Track" and "Gravel Floor".

`trees.webp`, `leaves.webp` and the leaf positions in `src/client/lib/nightflight-tree-data.ts` are pictures and measurements taken from Poly Haven tree models, all CC0: [Fir Tree 01](https://polyhaven.com/a/fir_tree_01), [Fir Sapling Medium](https://polyhaven.com/a/fir_sapling_medium), [Jacaranda Tree](https://polyhaven.com/a/jacaranda_tree), [Tree Small 02](https://polyhaven.com/a/tree_small_02) and [Island Tree 01](https://polyhaven.com/a/island_tree_01).

## 3D landmarks

Building and shoreline positions around the Marina Bay circuit were checked against [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, ODbL. The models are our own.

## 3D towns and maps

The town code in `src/client/vendor/riviera/` and the first version of the Monaco map come from [experiments_and_benchmarks](https://github.com/diegocp01/experiments_and_benchmarks) by diegocp01, folder `monaco/gpt-6.3-astra-persistent`, changed by us. The maker announced that it may be used freely. The data inside keeps its own licences:

| Files | Source | Licence |
| --- | --- | --- |
| `public/3d/*.bin`: houses, streets, trees, shoreline | [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). These files are derived databases and stay under the ODbL |
| `public/3d/*.bin`: line of the circuit | [f1-circuits](https://github.com/bacinger/f1-circuits), © Tomislav Bacinger | MIT |
| `public/3d/monaco.bin`: heights of houses. `monaco-town.webp`, `monaco-hills.webp`: aerial photos, and their smaller copies `*-mid.webp`, `*-low.webp` made by `scripts/make-photo-tiers.mjs` | BD TOPO and BD ORTHO, © [IGN](https://geoservices.ign.fr/), read on 20 and 21 December 2026 | [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) |
| `public/3d/monaco.bin`: height of the ground | Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved | Copernicus DEM licence |
| `public/textures/rock-wall.webp`, `harbour-env.webp` | Poly Haven: [Rock Wall 09](https://polyhaven.com/a/rock_wall_09), [Simons Town Harbour](https://polyhaven.com/a/simons_town_harbour) | CC0 |

The 3D page shows these credits at the bottom of the screen for circuits with such a map.

## Team photos

`src/client/assets/teams/<year>/` holds resized, cropped copies of photos from Wikimedia Commons. File names on Commons are in quotes:

- Lukas Raich, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/):
  - 2018: Mercedes "FIA F1 Austria 2018 Bottas car"; Red Bull "FIA F1 Austria 2018 Nr. 33 Verstappen"; Sauber "FIA F1 Austria 2018 Nr. 16 Leclerc".
  - 2019: Ferrari "FIA F1 Austria 2019 beide Ferrari"; Williams "FIA F1 Austria 2019 Nr. 88 Kubica 1".
  - 2021: Alfa Romeo "FIA F1 Austria 2021 Nr. 7 Räikkönen (side)"; Alpine "FIA F1 Austria 2021 Nr. 14 Alonso"; Haas "FIA F1 Austria 2021 Nr. 47 Schumacher"; Red Bull "FIA F1 Austria 2021 Nr. 33 Verstappen".
  - 2022: Alfa Romeo "FIA F1 Austria 2022 Nr. 77 Bottas"; AlphaTauri "FIA F1 Austria 2022 Nr. 10 Gasly"; Alpine "FIA F1 Austria 2022 Nr. 14 Alonso"; Aston Martin "FIA F1 Austria 2022 Nr. 18 Stroll"; Ferrari "FIA F1 Austria 2022 Nr. 55 Sainz (1)"; Haas "FIA F1 Austria 2022 Nr. 20 Magnussen"; McLaren "FIA F1 Austria 2022 Nr. 3 Ricciardo"; Mercedes "FIA F1 Austria 2022 Nr. 63 Russell"; Red Bull "FIA F1 Austria 2022 Nr. 1 Verstappen"; Williams "FIA F1 Austria 2022 Nr. 6 Latifi".
  - 2023: Alfa Romeo "FIA F1 Austria 2023 Nr. 24 (1)"; AlphaTauri "FIA F1 Austria 2023 Nr. 21 (1)"; Alpine "FIA F1 Austria 2023 Nr. 10 (1)"; Aston Martin "FIA F1 Austria 2023 Nr. 14 (1)"; Ferrari "FIA F1 Austria 2023 Nr. 16 (1)"; Haas "FIA F1 Austria 2023 Nr. 20 (1)"; McLaren "FIA F1 Austria 2023 Nr. 81 (1)"; Mercedes "FIA F1 Austria 2023 Nr. 44 (1)"; Red Bull "FIA F1 Austria 2023 Nr. 1 (1)"; Williams "FIA F1 Austria 2023 Nr. 23 (1)".
  - 2024: Alpine "FIA F1 Austria 2024 Nr. 31 Ocon"; Ferrari "FIA F1 Austria 2024 Nr. 55 Sainz"; Haas "FIA F1 Austria 2024 Nr. 20 Magnussen".
  - 2026: Audi "FIA F1 Austria 2026 Nr. 5 Bortoleto (3)".
- Jen Ross, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/):
  - 2020: Alfa Romeo "2020 F1 Pre-Season Testing Catalonia (49629597546)"; Ferrari "2020 F1 Pre-Season Testing Catalonia (49629830792)"; McLaren "Carlos Sainz, 2020 pre-season testing"; Racing Point "2020 F1 Pre-Season Testing Catalonia (49629872137)"; Red Bull "Max Verstappen, 2020 pre-season testing".
  - 2021: AlphaTauri "Alpha Tauri F1 Team Garage, British GP, Silverstone 2021 (51349286631)"; Aston Martin "2021 British Grand Prix (51349506563)"; Ferrari "2021 British Grand Prix (51349542978)"; McLaren "2021 British Grand Prix (51349530123)"; Mercedes "Mercedes F1 Team Garage, British GP, Silverstone 2021 (51348557562)"; Williams "2021 British Grand Prix (51348536677)".
- Alberto-g-rovi, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/):
  - 2018: Ferrari "Sebastian Vettel-Test Days 2018 (5)"; Force India "Sergio Pérez-Test Days 2018 Circuit Barcelona (3)"; Haas "Kevin Magnussen-Test Days 2018 Circuit Barcelona (2)"; McLaren "Stoffel Vandoorne-Test Days 2018 Circuit Barcelona (3)"; Renault "Niko Hulkenberg-Test Days 2018 Circuit Barcelona (2)"; Toro Rosso "Pierre Gasly-Test Days 2018 Circuit Barcelona (4)"; Williams "Sergey SirotkinTest Days 2018 Circuit Barcelona (2)".
  - 2019: McLaren "Carlos Sainz-Mclaren-2019 (1)"; Racing Point "Sergio Perez-Racing Poin UK-2019 (1)"; Red Bull "Max Verstappen-Red Bull-2019 (5)".
  - 2020: Haas "Romain Grosjean-Haas VF-20 (1)".
- Liauzh, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/):
  - 2019: Renault "Daniel Ricciardo, 2019 Chinese GP".
  - 2024: Aston Martin "AMR24 2024 Chinese GP"; Kick Sauber "Bottas & Zhou on the grid - Sprint race, Chinese GP 2024"; McLaren "McLaren MCL38"; RB "RB VCARB01 2024 Chinese GP".
  - 2025: Aston Martin "2025 Japan GP - Aston Martin - AMR25 - Thursday"; Ferrari "2025 Japan GP - Ferrari - SF-25 - Thursday"; Kick Sauber "2025 Japan GP - Sauber - Nico Hulkenberg - FP1"; McLaren "2025 Japan GP - McLaren - MCL39 - Thursday"; Mercedes "2025 Japan GP - Mercedes - W16 - Thursday".
- Liauzh, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/):
  - 2026: Alpine "2026 Chinese GP - Alpine - Pierre Gasly - Qualifying"; Aston Martin "2026 Chinese GP - Aston Martin - Fernando Alonso - Qualifying"; Ferrari "2026 Chinese GP - Ferrari - Lewis Hamilton - Qualifying"; Haas "2026 Chinese GP - Haas - Oliver Bearman - Qualifying"; Mercedes "2026 Chinese GP - Mercedes - George Russell - Qualifying"; Racing Bulls "2026 Chinese GP - Racing Bulls - Arvid Lindblad - Qualifying"; Red Bull "2026 Chinese GP - Red Bull - Max Verstappen - Qualifying"; Williams "2026 Chinese GP - Williams - Alex Albon - Qualifying".
- Jen_ross83, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/):
  - 2025: Alpine "FIA F1 Imola 2025 No. 43 Colapinto (2)"; Haas "FIA F1 Imola 2025 No. 31 Ocon"; Racing Bulls "FIA F1 Imola 2025 No. 30 Lawson (3)"; Red Bull "FIA F1 Imola 2025 No. 1 Verstappen (2)"; Williams "FIA F1 Imola 2025 No. 55 Sainz".
- Eustace Bagge, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/):
  - 2020: AlphaTauri "Daniil Kvyat 2020 Tuscan Grand Prix - race day"; Mercedes "Valtteri Bottas 2020 Tuscan Grand Prix - race day"; Renault "Daniel Ricciardo 2020 Tuscan Grand Prix 2 (cropped)"; Williams "George Russell 2020 Tuscan Grand Prix - race day".
- Steffen Prößdorf, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/):
  - 2024: Mercedes "2024-08-25 Motorsport, Formel 1, Großer Preis der Niederlande 2024 STP 3628 by Stepro"; Red Bull "2024-08-25 Motorsport, Formel 1, Großer Preis der Niederlande 2024 STP 3630 by Stepro".
  - 2026: Cadillac "2026-08-21 Motorsport, Formel 1, Großer Preis der Niederlande 2026 STP 2069"; McLaren "2026-08-23 Motorsport, Formel 1, Großer Preis der Niederlande 2026 STP 2889".
- Artes Max from Spain, [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/):
  - 2019: Alfa Romeo "Alfa Romeo C38 Antonio Giovinazzi ITA ALFA ROMEO RACING (46388731925)".
- Steve Melnyk, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/):
  - 2019: Haas "2019 Canadian Grand Prix Magnussen (48089395876)".
- emperornie, [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/):
  - 2019: Mercedes "2019 Chinese Grand Prix Mercedes team (47606621861)".
- Renzopaso, [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/):
  - 2019: Toro Rosso "2019 Formula One tests Barcelona, Kvyat (32341574547)".
- JazzyJoeyD, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/):
  - 2024: Williams "Williams Racing 2024".

`src/client/lib/team-photos.ts` holds the same list and builds the link shown on each team page. Resized copies of CC BY-SA photos are shared under the same licence. These photos are not covered by the MIT licence.

## Circuit photos

`src/client/assets/circuits/` holds resized, cropped copies from Wikimedia Commons, except Jeddah and Madring. Some are also rotated:

- Planet Labs, Inc. SkySat images (Bahrain, Baku, Catalunya, Hockenheimring, Hungaroring, Interlagos, Melbourne, Mexico City, Monaco, Montreal, Monza, Paul Ricard, Shanghai, Silverstone, Sochi, Spa-Francorchamps, Spielberg), CC BY-SA 4.0.
- Austin by Spheroidite, CC0.
- Marina Bay by Dietmar Rabich, Yas Marina by TravelPhotosNL, Miami by Bassfish22 and Lusail by Dmitry Racer, CC BY-SA 4.0.
- Suzuka by BWard 1997 and Las Vegas by Nascar9919, CC BY 4.0.
- Sepang by CK Tan, CC BY 3.0.
- Zandvoort by Quistnix and Istanbul by Adbar, CC BY-SA 3.0.
- Mugello by Anna.Massini and Nürburgring by Wolkenkratzer, CC BY-SA 4.0.
- Portimão by Vitor Oliveira, CC BY-SA 2.0.
- Imola by Marpol, public domain.
- Jeddah (not from Commons): [Sentinel-2 image of 26 November 2026](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_37QED_20261126_0_L2A), rotated (north is to the left), cropped and upscaled. Contains modified Copernicus Sentinel data 2026. Same terms as Madring below.
- Madring (not from Commons): [Sentinel-2 image of 12 September 2026](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2C_30TVK_20260912_0_L2A), cropped and upscaled. Contains modified Copernicus Sentinel data 2026. Free to reproduce, distribute and adapt under the [Copernicus Sentinel legal notice](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice).

Resized copies of CC BY-SA photos are shared under the same licence.

