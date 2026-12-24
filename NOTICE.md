# Third-party notices

The Slipstream **source code** is released under the [MIT License](LICENSE).
That license does **not** cover the data and assets below, which keep their
own terms. Redistributing a build or database snapshot means following them.

| Material | Source | License |
| --- | --- | --- |
| Championship data, results, FIA pit stops, circuit SVGs | [F1DB](https://github.com/f1db/f1db) | CC BY 4.0 |
| Lap timing, telemetry, weather, race control, radio, imagery | [TracingInsights](https://github.com/TracingInsights/2026) season repositories | Apache 2.0 or MIT, depending on the season |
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

The engine sound is synthesised in the browser; no recording is shipped. The overtone levels of each engine were measured from these trackside recordings.

- V6 hybrid: "[Monza track side.wav](https://freesound.org/s/410894/)" by wandererscapes, CC0.
- V8: "[F-1raceCar-IdleAndRaceStartDemo.wav](https://freesound.org/s/181187/)" by Ears68, CC0.
- V10: "[Red Bull-Cosworth RB1 (2005).ogg](https://commons.wikimedia.org/wiki/File:Red_Bull-Cosworth_RB1_(2005).ogg)" by Edvvc, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

## 3D skies and textures

`public/textures/` holds resized, recoloured copies of Poly Haven assets, all CC0: "Kloofendal 48d Partly Cloudy (Pure Sky)", "Belfast Sunset (Pure Sky)", "Leafy Grass", "Asphalt Track" and "Gravel Floor".

`trees.webp`, `leaves.webp` and the leaf positions in `src/client/lib/nightflight-tree-data.ts` are pictures and measurements taken from Poly Haven tree models, all CC0: [Fir Tree 01](https://polyhaven.com/a/fir_tree_01), [Fir Sapling Medium](https://polyhaven.com/a/fir_sapling_medium), [Jacaranda Tree](https://polyhaven.com/a/jacaranda_tree), [Tree Small 02](https://polyhaven.com/a/tree_small_02) and [Island Tree 01](https://polyhaven.com/a/island_tree_01).

## 3D landmarks

Building and shoreline positions around the Marina Bay circuit were checked against [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, ODbL. The models are our own.

## Team photos

`src/client/assets/teams/` holds resized, cropped copies of photos from Wikimedia Commons:

- 2026 Chinese GP series (Alpine, Aston Martin, Cadillac, Ferrari, Haas, McLaren, Mercedes, Racing Bulls, Red Bull, Williams) by Liauzh, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- "FIA F1 Austria 2026 Nr. 5 Bortoleto (3)" (Audi) by Lukas Raich, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The resized copy is shared under the same licence.

Exact source files are listed in `src/client/lib/photos.ts`. These photos are not covered by the MIT licence.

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

