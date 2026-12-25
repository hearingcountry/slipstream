# 03. Peta berkas dan yang sudah otomatis

[Daftar isi](../README.md) · [← 02-concepts](02-concepts.md) · [04-steps →](04-steps.md)

Semua ada di `src/client/lib/` kecuali disebut lain.

## Yang akan kamu ubah

| Berkas | Isinya |
| --- | --- |
| `nightflight-venue-<nama>.ts` | **Berkas barumu.** Satu sirkuit, satu berkas |
| `nightflight-venues.ts` | Daftar semua tempat. Tambahkan satu impor dan satu baris |
| `nightflight-scenery.ts` | Tabel `SCENERY`: warna tanah, jenis pohon, bukit, kota, arah laut |
| `nightflight-light.ts` | Tabel `RACE_LIGHT`: siang, senja, atau malam |
| `nightflight-track.ts` | Tabel lebar jalan, terowongan, jalur pit, dan tikungan miring |

## Yang kamu pakai, tetapi jangan diubah untuk satu sirkuit

| Berkas | Isinya |
| --- | --- |
| `nightflight-scene-builders.ts` | Aspal, kerb, bahu, `surfaceMaterial`, `mergeGeometries`, `makeBox` |
| `nightflight-barriers.ts` | Pagar baja, tembok beton, jaring, papan, busa, pos marshal |
| `nightflight-buildings.ts` | Gedung dari satu shader: `createTowers`, `planBox`, `planRound` |
| `nightflight-people.ts` | Orang dan penonton tribun |
| `nightflight-vegetation.ts` | Pohon: `buildForest` |
| `nightflight-water.ts` | Permukaan air |
| `nightflight-boats.ts` | Dermaga dan kapal: `buildMarina` |
| `nightflight-town.ts` | Kota asli dari berkas peta: `buildMapTown` |
| `nightflight-map.ts` | Memuat berkas peta dan memasangnya di lap: `loadMap`, `fitMap` |
| `nightflight-heli.ts` | Jalur helikopter melewati rumah tinggi: `planHelicopter` |
| `src/client/vendor/riviera/` | Kotanya sendiri: dinding rumah, balkon, pohon, kapal, dan bangunan khas Monaco. Diambil dari game Astra dengan izin |
| `nightflight-sky.ts` | Langit dan arah matahari `SUN_DIR` |
| `nightflight-noise.ts` | `mulberry` (dadu tetap), `smooth`, `fbm` (acak halus) |
| `src/client/components/nightflight/NightFlightCanvas.tsx` | Kamera, cahaya utama, efek akhir |

Berkas ini dipakai **semua** sirkuit. Kalau kamu mengubahnya, periksa juga Monaco, Marina Bay, dan satu sirkuit permanen seperti Silverstone.

## Yang bagus untuk ditiru

| Berkas | Contoh untuk |
| --- | --- |
| `nightflight-venue-lusail.ts` (180 baris) | Malam sederhana |
| `nightflight-venue-jeddah.ts` (188 baris) | Kota tepi laut sederhana |
| `nightflight-venue-monza.ts` (192 baris) | Sirkuit permanen di hutan |
| `nightflight-venue-baku.ts` | Kota asli dengan Resep L dan bangunan khas sendiri |
| `nightflight-venue-monaco.ts` dan tiga berkas `-tunnel`, `-pool`, `-mason` | Siang kelas atas |
| `nightflight-venue-marina-bay.ts` dan dua berkas `-landmarks`, `-lights` | Malam kelas atas |

Mulailah dari yang pendek. Berkas Monaco dan Marina Bay padat sekali, jadi baca setelah [08-monaco](08-monaco.md) dan 12.

## Yang sudah dibuat otomatis

Tanpa menulis apa pun, setiap sirkuit sudah punya jalan, kerb, pagar, tanah, pohon, pit, tribun, dan langit. Tugasmu menambahkan yang khas.

Urutan pembuatannya di `buildNightEnvironment` (`nightflight-scenery.ts`):

| No | Yang dibuat | Yang bisa kamu atur |
| --- | --- | --- |
| 1 | Tinggi tanah: ikut ketinggian jalan, lalu bukit, lalu laut | `hillsM`, `waterDeg`, dan `shape` |
| 2 | Medan kotak-kotak: 14 m di dekat lintasan, makin lebar sampai 8,2 km | |
| 3 | Tanah yang menembus jalan ditenggelamkan minimal 0,6 m di bawahnya | |
| 4 | Lereng dari bahu jalan ke tanah | |
| 5 | Air, kalau `waterDeg` diisi | `waterDeg` |
| 6 | **`build(kit)` milikmu** | Semuanya |
| 7 | Gedung pit, garasi tiap 12 m | `skip: ["pit"]` |
| 8 | Tribun umum | `skip: ["stands"]` |
| 9 | Tiang lampu tiap 62 m | `skip: ["masts"]` |
| 10 | Dua jembatan sponsor | `skip: ["bridges"]` |
| 11 | Bangunan acak | `skip: ["city"]` atau `city: 0` |
| 12 | Pohon dan hutan | `skip: ["trees"]`, `trees`, `treeCount`, `woods` |

Dua hal penting dari urutan ini:

- `build` milikmu jalan **sebelum** bagian umum. Tempat yang kamu tandai dengan `claim` tidak akan ditempati bagian umum.
- `skip` mematikan bagian umum yang sudah kamu ganti. Monaco dan Marina Bay mematikan semuanya.
