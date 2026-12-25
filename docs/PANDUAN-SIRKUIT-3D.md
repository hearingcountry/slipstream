# Panduan membuat sirkuit 3D

Panduan ini menjelaskan cara membuat sirkuit 3D sekelas **Monaco** (siang) dan **Marina Bay** (malam) di Slipstream, dari nol sampai siap di-merge. Pembacanya developer junior: kamu cukup bisa TypeScript dasar. Three.js dan shader dijelaskan seperlunya.

Isinya diambil dari kode kita sendiri dan dari pelajaran game acuan. Kamu tidak perlu membuka repo acuan lagi.

![Empat gambar Monaco: jalan di pelabuhan, terowongan, alun-alun kasino, dan tribun di tepi dermaga](screenshots/3d-monaco.jpg)
*Target siang: Monaco.*

![Empat gambar Marina Bay: deretan lampu, roda pengamatan, jalan kota, dan jembatan di malam hari](screenshots/3d-singapura.jpg)
*Target malam: Marina Bay, Singapura.*

## Daftar isi

1. [Baca ini dulu](#1-baca-ini-dulu)
2. [Persiapan](#2-persiapan)
3. [Konsep dasar](#3-konsep-dasar)
4. [Peta berkas](#4-peta-berkas)
5. [Yang sudah dibuat otomatis](#5-yang-sudah-dibuat-otomatis)
6. [Langkah demi langkah](#6-langkah-demi-langkah)
7. [Isi `VenueKit`](#7-isi-venuekit)
8. [Alat bantu lain](#8-alat-bantu-lain)
9. [Resep siap tempel](#9-resep-siap-tempel)
10. [Material, tekstur, dan shader](#10-material-tekstur-dan-shader)
11. [Studi kasus siang: Monaco](#11-studi-kasus-siang-monaco)
12. [Studi kasus malam: Marina Bay](#12-studi-kasus-malam-marina-bay)
13. [Kamera dan komposisi](#13-kamera-dan-komposisi)
14. [Lakukan dan jangan](#14-lakukan-dan-jangan)
15. [Masalah yang sering muncul](#15-masalah-yang-sering-muncul)
16. [Performa](#16-performa)
17. [Cara memeriksa hasil](#17-cara-memeriksa-hasil)
18. [Git, PR, dan rilis](#18-git-pr-dan-rilis)
19. [Lisensi dan merek](#19-lisensi-dan-merek)
20. [Daftar periksa sebelum selesai](#20-daftar-periksa-sebelum-selesai)
21. [Latihan](#21-latihan)
22. [Kamus istilah](#22-kamus-istilah)
23. [Acuan](#23-acuan)

Dokumen lain yang melengkapi, dan tidak diulang di sini:

- [3D-CIRCUIT.md](3D-CIRCUIT.md): fitur halaman 3D dari sisi pengguna.
- [playbook-3d/RULES.md](../playbook-3d/RULES.md): aturan umum pekerjaan 3D di projek apa pun.
- [PROGRESS-3D.md](PROGRESS-3D.md): catatan kemajuan dan angka performa.
- [ARCHITECTURE.md](ARCHITECTURE.md): susunan modul aplikasi.

---

## 1. Baca ini dulu

### Cara memakai panduan

- **Baru pertama kali:** baca bab 1 sampai 6 berurutan sambil mengerjakan contoh Imola. Di akhir bab 6 kamu punya sirkuit yang jalan.
- **Sedang mengerjakan sirkuit:** pakai bab 7 sampai 10 sebagai rujukan, lalu bab 11 (siang) atau bab 12 (malam).
- **Ada yang rusak:** langsung ke bab 15.
- **Merasa selesai:** centang bab 20.

### Lima belas aturan utama

1. **Lintasan adalah data asli.** Bentuk, panjang, dan ketinggian datang dari telemetri. Jangan pernah menggeser jalan supaya cocok dengan bangunan. Bangunanlah yang menyesuaikan.
2. **Tidak boleh ada benda di jalan** atau di antara jalan dan pagar. `pnpm check:3d` memeriksanya.
3. **Tempelkan benda ke tikungan atau ke peta yang dipaskan**, bukan ke koordinat mati. Koordinat bergeser setiap musim.
4. **Riset dulu, baru koding.** Tulis 3 sampai 5 ciri khas tempat itu. Kerjakan ciri itu lebih dulu.
5. **Satuan selalu meter.** Orang 1,75 m, lantai rumah 3 sampai 3,5 m, pagar 3,65 m. Ukuran yang salah langsung terasa seperti mainan.
6. **Yang dekat jalan paling penting.** Kamera kejar berada 1,7 m di atas jalan. Detail di 0 sampai 30 m dari pagar jauh lebih terlihat daripada gedung yang jauh.
7. **Aspal harus tenang.** Tidak ada garis gelap, retakan, sambungan, atau bekas rem di aspal. Ini permintaan pemilik projek.
8. **Malam bukan siang yang digelapkan.** Lampu harus benar-benar menerangi jalan. Lihat bab 12.
9. **Jangan menumpuk dua permukaan yang hampir rata.** Hasilnya berkedip. Ubah material yang di bawahnya.
10. **Gabungkan.** Benda yang sama digambar dengan instancing, benda kecil digabung per material.
11. **Hasil harus sama setiap kali dibuka.** Pakai `rand` dari kit, jangan `Math.random()`.
12. **Hanya nama kita sendiri di papan:** SLIPSTREAM, PIT WALL, NIGHT FLIGHT, dan seterusnya. Tidak ada merek atau logo asli.
13. **Periksa sambil bergerak.** Satu gambar diam bisa menipu.
14. **Jangan bilang "sudah beres" sebelum melihatnya sendiri** dari kamera helikopter dan kamera kejar, sepanjang satu lap.
15. **Jangan mengabaikan acuan.** Kalau pemilik memberi tiga contoh, bandingkan hasilmu dengan ketiganya.

---

## 2. Persiapan

### Yang dibutuhkan

- Node 24 dan pnpm 10
- Google Chrome (untuk alat foto)
- Editor dengan dukungan TypeScript, misalnya VS Code

### Menjalankan projek

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm run sync --archive
pnpm dev
```

`pnpm run sync --archive` mengisi database lokal. Tanpa ini, halaman 3D tidak punya balapan untuk dibuka.

Buka salah satu alamat ini:

| Alamat | Isinya |
| --- | --- |
| <http://localhost:5173/2025/race/8/3d> | Monaco |
| <http://localhost:5173/2025/race/18/3d> | Marina Bay |
| <http://localhost:5173/2025/race/7/3d> | Imola, belum punya tempat buatan sendiri. Kita pakai untuk latihan |

Pola alamatnya `/{tahun}/race/{ronde}/3d`. Halaman 3D butuh telemetri, jadi hanya jalan untuk **2018 ke atas**.

### Yang perlu dibuka berdampingan

1. Halaman 3D sirkuitmu.
2. Halaman 3D Monaco atau Marina Bay sebagai pembanding.
3. DevTools (F12), tab Console. Harus bersih dari error.

---

## 3. Konsep dasar

### 3.1 Koordinat

Three.js memakai sumbu **y ke atas**. Semua angka dalam meter.

```
            utara (z negatif)
                 ↑
 barat           |           timur
 (x negatif) ----+----→ (x positif)
                 |
                 ↓
            selatan (z positif)

 y = ketinggian, ke arah langit
```

Hati-hati: **z positif mengarah ke selatan**. Kalau bangunanmu muncul terbalik utara-selatan, tanda z-nya salah.

Titik (0, 0) berada kira-kira di tengah lintasan. Titik terendah lintasan ada di `y = 0`.

Rumus dari telemetri (sudah dikerjakan di `nightflight-track.ts`, kamu tidak perlu menulisnya):

```
x =  (X - pusatX) * 0,1
y =  (Z - Zterendah) * skala
z = -(Y - pusatY) * 0,1
```

### 3.2 Progress `u`

Posisi di sepanjang lap ditulis sebagai angka 0 sampai 1, biasa disebut `u`.

- `u = 0`: garis start.
- `u = 0.5`: setengah lap.
- `u = 1`: kembali ke garis start, sama dengan 0.

Mengubah meter ke `u`: `u = meter / circuit.totalLengthM`.

### 3.3 Frame

Lintasan dipotong menjadi 420 titik yang disebut **frame**. Setiap frame (`SplineFrame3D`) berisi:

| Kolom | Arti |
| --- | --- |
| `pos` | Titik tengah jalan `[x, y, z]` |
| `tangent` | Arah mobil melaju, panjang 1 |
| `right` | Arah ke kanan mobil, panjang 1 |
| `up` | Arah ke atas |
| `progress`, `sMeters` | Posisi di lap, sebagai 0..1 dan sebagai meter |
| `curvature` | Kelengkungan. **Positif = belok kiri, negatif = belok kanan** |
| `bank` | Kemiringan tikungan, dalam radian. Kosong kalau datar |

Titik apa pun di samping jalan dihitung begini:

```
titik = pos + right * jarak      // jarak positif = kanan, negatif = kiri
```

Ada tiga tingkat kerapatan:

| Dipakai untuk | Kerapatan |
| --- | --- |
| Medan dan perhitungan umum | 420 frame |
| Pagar dan semua yang berdiri di pinggir jalan | `densifyCircuit(circuit, 3)` |
| Aspal dan bahu jalan | `densifyCircuit(circuit, 6)` |

**Penting:** benda di pinggir jalan harus memakai frame yang sama rapatnya dengan pagar (`densifyCircuit(circuit, 3)`). Kalau memakai 420 frame, benda itu memotong tikungan.

### 3.4 Sisi jalan

`0` = kiri, `1` = kanan, dilihat dari arah laju mobil. Aturan ini berlaku di semua fungsi.

### 3.5 Irisan jalan

`computeTrackside(fine, sc.street)` menghitung pinggir jalan untuk setiap frame:

```
 tengah jalan
      |<-- hw -->|                 hw   = setengah lebar jalan (6,75 m; Monaco 5,4 m)
      |==========|~~~~~~~~|####|........ tanah
      |  aspal   | bahu   |pagar|
      |<------- wall ---->|        wall = jarak pagar dari tengah jalan
      |<-------- edge --------->|  edge = tempat bahu bertemu tanah
```

| Kolom | Arti |
| --- | --- |
| `wall[i]` | Jarak pagar dari tengah jalan |
| `edge[i]` | Jarak sampai tanah umum mulai, sedikit di belakang pagar |
| `gap[i]` | 1 = tidak ada pagar di sini, misalnya di jalan masuk pit |
| `runoff[i]` | 0..1, luasnya area aman di luar tikungan |
| `kerb[i]` | Di atas 0,5 berarti ada kerb |
| `pit[i]` | 1 = jalur pit ada di samping |

Jarak pagar dasarnya: `hw + 1,7 m` di sirkuit jalan raya dan `hw + 8,5 m` di sirkuit permanen, lalu ditambah area aman di tikungan.

### 3.6 Dua kelompok benda

- `group`: selalu terlihat. Untuk tanah, air, dan pohon.
- `arch`: bisa dimatikan pengguna lewat menu Layers. Untuk bangunan, tribun, tiang, dan orang.

Semua yang masuk ke dua kelompok ini dibersihkan otomatis saat halaman ditutup. Tekstur buatan sendiri didaftarkan lewat `keep(...)` supaya ikut dibersihkan.

---

## 4. Peta berkas

Semua ada di `src/client/lib/` kecuali disebut lain.

### Yang akan kamu ubah

| Berkas | Isinya |
| --- | --- |
| `nightflight-venue-<nama>.ts` | **Berkas barumu.** Satu sirkuit, satu berkas |
| `nightflight-venues.ts` | Daftar semua tempat. Tambahkan satu impor dan satu baris |
| `nightflight-scenery.ts` | Tabel `SCENERY`: warna tanah, jenis pohon, bukit, kota, arah laut |
| `nightflight-light.ts` | Tabel `RACE_LIGHT`: siang, senja, atau malam |
| `nightflight-track.ts` | Tabel lebar jalan, terowongan, jalur pit, dan tikungan miring |

### Yang kamu pakai, tetapi jangan diubah untuk satu sirkuit

| Berkas | Isinya |
| --- | --- |
| `nightflight-scene-builders.ts` | Aspal, kerb, bahu, `surfaceMaterial`, `mergeGeometries`, `makeBox` |
| `nightflight-barriers.ts` | Pagar baja, tembok beton, jaring, papan, busa, pos marshal |
| `nightflight-buildings.ts` | Gedung dari satu shader: `createTowers`, `planBox`, `planRound` |
| `nightflight-people.ts` | Orang dan penonton tribun |
| `nightflight-vegetation.ts` | Pohon: `buildForest` |
| `nightflight-water.ts` | Permukaan air |
| `nightflight-boats.ts` | Dermaga dan kapal: `buildMarina` |
| `nightflight-sky.ts` | Langit dan arah matahari `SUN_DIR` |
| `nightflight-noise.ts` | `mulberry` (dadu tetap), `smooth`, `fbm` (acak halus) |
| `src/client/components/nightflight/NightFlightCanvas.tsx` | Kamera, cahaya utama, efek akhir |

Berkas ini dipakai **semua** sirkuit. Kalau kamu mengubahnya, periksa juga Monaco, Marina Bay, dan satu sirkuit permanen seperti Silverstone.

### Yang bagus untuk ditiru

| Berkas | Contoh untuk |
| --- | --- |
| `nightflight-venue-lusail.ts` (180 baris) | Malam sederhana |
| `nightflight-venue-jeddah.ts` (188 baris) | Kota tepi laut sederhana |
| `nightflight-venue-monza.ts` (192 baris) | Sirkuit permanen di hutan |
| `nightflight-venue-monaco.ts` dan tiga berkas `-tunnel`, `-landmarks`, `-harbour` | Siang kelas atas |
| `nightflight-venue-marina-bay.ts` dan dua berkas `-landmarks`, `-lights` | Malam kelas atas |

Mulailah dari yang pendek. Berkas Monaco dan Marina Bay padat sekali, jadi baca setelah bab 11 dan 12.

---

## 5. Yang sudah dibuat otomatis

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

---

## 6. Langkah demi langkah

Contohnya Imola: ada datanya, tetapi belum punya tempat buatan sendiri.

### Langkah 0: buat branch

```sh
git switch main
git pull
git switch -c feat/3d-imola
```

### Langkah 1: riset

Jangan buka editor dulu. Kumpulkan bahan, lalu isi lembar ini dan simpan. Isinya nanti masuk ke komentar di atas berkas venue.

```
Sirkuit         : Imola
Waktu balapan   : 15.00 waktu setempat, siang
Jenis           : permanen, di taman dan lembah sungai
Ciri khas (3-5) :
  1. ...
  2. ...
  3. ...
Di dekat pagar  : (rel baja atau beton? ada jaring? rumput, kerikil, atau trotoar?)
Warna tanah     : ...
Pohon           : ...
Bangunan        : (tinggi, bahan, warna, bentuk atap)
Tribun          : (di tikungan mana, beratap atau tidak)
Air             : ...
Sumber          : (nama dan tautan peta, foto, artikel)
```

Cari bahan dalam urutan ini:

1. **Peta resmi atau OpenStreetMap.** Untuk letak bangunan terhadap tikungan.
2. **Foto udara.** Untuk warna tanah dan kepadatan bangunan.
3. **Video onboard.** Ini yang paling penting, karena sudutnya hampir sama dengan kamera kejar.
4. **Foto penonton.** Untuk detail di belakang pagar.

**Ciri khas** adalah hal yang membuat orang langsung menebak tempatnya. Contoh:

- Monaco: terowongan, pelabuhan penuh kapal, rumah krem bertingkat di lereng.
- Marina Bay: deretan lampu putih, roda pengamatan, gedung tinggi di seberang teluk.

Kalau ciri khasnya belum jadi, jangan mengerjakan detail lain.

### Langkah 2: ambil data sirkuit

Buka halaman 3D sirkuitmu, lalu tempel ini di Console:

```js
const c = document.querySelector("canvas");
let f = c[Object.keys(c).find((k) => k.startsWith("__reactFiber"))];
while (!f.memoizedProps?.circuit) f = f.return;
const { circuitId, circuit } = f.memoizedProps;
console.table(circuit.corners.map((k) => ({
  tikungan: k.number + k.letter, x: Math.round(k.x), z: Math.round(k.z),
  progress: +k.progress.toFixed(3), meter: Math.round(k.distanceM), arah: k.direction,
})));
copy(JSON.stringify({ circuitId, circuit }));
```

Kamu mendapat dua hal:

- **Tabel tikungan** dengan posisi dan progress. Salin ke catatan.
- **Data lengkap di clipboard.** Simpan sebagai `.cache/imola.json`. Folder `.cache` tidak ikut Git. Berkas ini dipakai untuk pemeriksaan di langkah 9.

`circuitId` adalah nama yang dipakai di semua tabel, misalnya `imola`, `marina-bay`, atau `las-vegas`.

### Langkah 3: buat peta kerja

Lanjutkan di Console yang sama. Ini membuka peta dengan kotak 100 m:

```js
const b = circuit.bounds, x0 = Math.floor(b.minX / 100) * 100 - 400, z0 = Math.floor(b.minZ / 100) * 100 - 400;
const w = b.maxX - x0 + 400, h = b.maxZ - z0 + 400;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${z0} ${w} ${h}" font-family="sans-serif" font-size="22"><rect x="${x0}" y="${z0}" width="${w}" height="${h}" fill="#fff"/>`;
for (let x = x0; x < x0 + w; x += 100) svg += `<path d="M${x} ${z0}v${h}" stroke="#ddd"/><text x="${x + 3}" y="${z0 + 22}" fill="#888">${x}</text>`;
for (let z = z0; z < z0 + h; z += 100) svg += `<path d="M${x0} ${z}h${w}" stroke="#ddd"/><text x="${x0 + 3}" y="${z - 3}" fill="#888">${z}</text>`;
svg += `<polygon points="${circuit.frames.map((p) => `${p.pos[0].toFixed(1)},${p.pos[2].toFixed(1)}`).join(" ")}" fill="none" stroke="#222" stroke-width="${circuit.trackHalfWidthM * 2}"/>`;
svg += `<polyline points="${circuit.pitLanePoints.map((p) => `${p[0].toFixed(1)},${p[2].toFixed(1)}`).join(" ")}" fill="none" stroke="#09c" stroke-width="5"/>`;
for (const k of circuit.corners) svg += `<circle cx="${k.x}" cy="${k.z}" r="16" fill="#e10600"/><text x="${k.x}" y="${k.z + 7}" fill="#fff" text-anchor="middle">${k.number}${k.letter}</text><text x="${k.x + 20}" y="${k.z - 12}" fill="#e10600">${k.progress.toFixed(3)}</text>`;
open(URL.createObjectURL(new Blob([svg + "</svg>"], { type: "image/svg+xml" })));
```

![Peta Imola dengan kotak 100 meter, nomor tikungan, dan nilai progress](screenshots/3d-peta.jpg)
*Hitam = jalan, biru = jalur pit, angka merah = progress.*

Bandingkan dengan peta asli, lalu catat letak bangunan penting langsung dalam koordinat peta ini. Kalau perlu, buka SVG-nya di Figma atau Inkscape dan taruh foto udara di bawahnya.

### Langkah 4: isi tabel

**a. Warna dan suasana.** Cari sirkuitmu di `SCENERY` (`nightflight-scenery.ts`). Contoh:

```ts
imola: { base: PARK, hillsM: 140, city: 50, facade: "riviera" },
```

Pilih `base` yang paling dekat:

| `base` | Untuk | Bawaan |
| --- | --- | --- |
| `PARK` | Taman dan padang hijau | rumput, 3600 pohon, bukit 60 m |
| `DRY` | Daerah kering | rumput kekuningan, 2200 pohon, bukit 120 m |
| `FOREST` | Hutan | 5200 pohon, banyak cemara, bukit 260 m |
| `DESERT` | Gurun | pasir, 260 palem, bukit 45 m |
| `CITY` | Jalan raya kota | tembok dekat jalan, 420 bangunan |

Lalu timpa yang perlu:

| Kolom | Arti | Contoh |
| --- | --- | --- |
| `street` | `true` = tembok tepat di pinggir jalan | Monaco, Singapura |
| `streetPaint` | Marka jalan putus-putus. `false` = tanpa marka | Monaco |
| `armco` | `true` = pagar baja, bukan beton, di sirkuit jalan raya | Monaco |
| `ground` | `"grass"`, `"desert"`, atau `"city"` | |
| `groundA`, `groundB` | Dua warna tanah yang dicampur | |
| `trees`, `treeCount` | Jenis (`conifer`, `broadleaf`, `palm`, `shrub`) dan jumlah | |
| `hillsM` | Tinggi bukit jauh dalam meter. 0 = datar | |
| `city`, `facade` | Jumlah bangunan umum, dan gayanya: `"tower"` atau `"riviera"` | |
| `waterDeg` | Arah laut dalam derajat: 0 = selatan, 90 = timur, 180 = utara, 270 = barat. `null` = tanpa laut | Singapura 90 |
| `moon` | Sisa cahaya malam umum, 0..1. Kecil kalau kamu membuat lampu sendiri | Lusail 0,14 |
| `kerb` | Warna kerb kedua di samping merah | Spa kuning |
| `orbit` | Sudut pembuka: dari tikungan mana melihat ke mana | Spa |

**b. Cahaya.** Tambahkan ke `RACE_LIGHT` (`nightflight-light.ts`) hanya kalau balapannya **bukan siang**:

```ts
lusail: "midnight", // 19:00 start, after sunset
```

Nilainya `"daylight"` (bawaan), `"dusk"`, atau `"midnight"`. Pakai jam start yang asli. Setiap sirkuit hanya punya satu cahaya.

**c. Lintasan.** Di `nightflight-track.ts`, hanya kalau perlu:

| Tabel | Kapan diisi |
| --- | --- |
| `HALF_WIDTH_BY_CIRCUIT` | Jalannya jauh lebih sempit atau lebar dari 13,5 m. Monaco 5,4 (setengah lebar) |
| `TUNNELS` | Ada terowongan. Isi progress masuk dan keluar |
| `PIT_LANES` | Jalur pit salah atau tidak ada. Isi `[meter dari garis start, meter ke kanan]`, negatif = kiri |
| `POOR_PIT_TRACE` | Jejak pit dari data buruk, jadi pakai tabel di atas |
| `BANKED_CORNERS` | Tikungan miring. Isi `[nomor tikungan, derajat]` |

Isi tabel ini **sebelum** membuat bangunan. Lebar jalan mengubah letak pagar, dan letak pagar mengubah segalanya.

### Langkah 5: tulis berkas venue

Buat `src/client/lib/nightflight-venue-imola.ts`. Salin contoh lengkap ini. Contoh ini sudah diuji: lolos cek tipe, lolos cek jalan bersih, dan jalan di browser.

<!-- contoh:mulai -->
```ts
import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { computeTrackside, densifyCircuit, makeBox, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { createTowers, planBox } from "./nightflight-buildings";
import { smooth } from "./nightflight-noise";
import { buildPeople, type Person } from "./nightflight-people";

// ============================================================================
// Imola. Balapan siang hari.
// Ciri khas: (tulis tiga sampai lima hal yang membuat orang langsung mengenali tempat ini)
// Sumber: (tulis nama dan tautan peta, foto, dan artikel yang dipakai)
// ============================================================================

type XZ = [x: number, z: number];

/** Tikungan di peta buatan sendiri, meter, x ke timur dan z ke selatan. */
const MAP_CORNERS: Record<number, XZ> = { 1: [190, -371], 5: [-730, 173], 7: [-904, 474], 9: [-281, 446], 11: [-277, 77], 14: [266, -8], 17: [903, -391] };

/** Putaran dan geseran terbaik dari peta ke tikungan putaran yang sedang dibuka. */
function fitMap(circuit: BuiltCircuit3D): (x: number, z: number) => XZ {
  const pairs = circuit.corners.filter((c) => MAP_CORNERS[c.number] && !c.letter).map((c) => [...MAP_CORNERS[c.number], c.x, c.z]);
  const [ax, az, bx, bz] = [0, 1, 2, 3].map((k) => pairs.reduce((sum, p) => sum + p[k], 0) / Math.max(1, pairs.length));
  let cos = 0, sin = 0;
  for (const [a, b, c, d] of pairs) {
    cos += (a - ax) * (c - bx) + (b - az) * (d - bz);
    sin += (a - ax) * (d - bz) - (b - az) * (c - bx);
  }
  const turn = Math.atan2(sin, cos), C = Math.cos(turn), S = Math.sin(turn);
  return (x, z) => [bx + (x - ax) * C - (z - az) * S, bz + (x - ax) * S + (z - az) * C];
}

export const imola: Venue = {
  // Mulai 120 m dari lintasan tanah naik pelan sampai 40 m, jadi lintasan berada di lembah
  shape: (_x, _z, h, d) => h + 40 * smooth(120, 900, d),
  build,
};

function build(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sc, arch, rand, ground, clear, claim, settle, facing, instance } = kit, len = circuit.totalLengthM;
  /** Yang harus berubah saat malam; k = 0 siang, 0.55 senja, 1 malam. */
  const nightJobs: Array<(k: number) => void> = [];

  // --- Alat bantu ---
  // Pagar memakai frame tiga kali lebih rapat; yang berdiri di pinggir jalan harus mengikuti frame yang sama
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, sc.street), n = fine.frames.length;
  /** Titik `off` meter di belakang pagar, beserta arah menjauhi jalan. Sisi 0 = kiri, 1 = kanan. */
  const beside = (u: number, side: 0 | 1, off: number) => {
    const f = sampleFrame(fine.frames, u), s = side ? 1 : -1, l = (sides[side].wall[Math.floor(f.progress * n) % n] + off) * s;
    return { x: f.pos[0] + f.right[0] * l, y: f.pos[1], z: f.pos[2] + f.right[2] * l, outX: f.right[0] * s, outZ: f.right[2] * s };
  };
  const corner = (number: number) => circuit.corners.find((c) => c.number === number && !c.letter)?.progress;

  // --- Bangunan khas: gedung tiga lantai menghadap Tikungan 7 ---
  const towers = createTowers(), W = 30, D = 12, u7 = corner(7);
  if (u7 !== undefined) {
    const p = beside(u7, 1, 14);
    // settle menggeser tapak ke belakang sampai bebas dari pagar; null berarti memang tidak ada tempat
    const spot = settle({ x: p.x, y: p.y, z: p.z, inX: -p.outX, inZ: -p.outZ }, W / 2, D);
    if (spot) {
      const x = spot.x + p.outX * (D / 2), z = spot.z + p.outZ * (D / 2), y = ground(x, z).h, rot = Math.atan2(-p.outX, -p.outZ);
      towers.volume(planBox(x, z, W, D, rot), y - 4, y + 11, "stone", { tint: "#e6d2ae", lit: 0.6, base: y });
      towers.volume(planBox(x, z, W + 1.6, D + 1.6, rot), y + 11, y + 11.8, "plain", { tint: "#cfc3ab" });
      claim(x, z, W / 2 + 4);
    }
  }

  // --- Tiang lampu tiap 60 m, bergantian kiri dan kanan ---
  const steel = new THREE.MeshStandardMaterial({ color: 0x8b9299, roughness: 0.5, metalness: 0.5 });
  const lampOff = new THREE.Color("#d9d6cc"), lampOn = new THREE.Color("#fff3da").multiplyScalar(3), lampMat = new THREE.MeshBasicMaterial({ color: lampOff, fog: false });
  const posts: THREE.Matrix4[] = [];
  for (let s = 30, k = 0; s < len; s += 60, k++) {
    const p = beside(s / len, k % 2 ? 1 : 0, 3);
    if (clear(p.x, p.z, 1.6, 6)) posts.push(facing(p.x, ground(p.x, p.z).h, p.z, -p.outX, -p.outZ));
  }
  instance(mergeGeometries([makeBox(0.2, 10, 0.2, 0, 4, 0), makeBox(0.14, 0.14, 2, 0, 9, 1)]), steel, posts, arch);
  instance(makeBox(0.5, 0.16, 0.9, 0, 8.9, 1.8), lampMat, posts, arch);
  nightJobs.push((k) => lampMat.color.copy(lampOff).lerp(lampOn, k));

  // --- Menara di titik peta (-560, 380): tetap di tempatnya walau data musim lain bergeser ---
  const to = fitMap(circuit), [tx, tz] = to(-560, 380);
  if (clear(tx, tz, 12, 20)) {
    const y = ground(tx, tz).h;
    towers.volume(planBox(tx, tz, 9, 9), y - 4, y + 26, "stone", { tint: "#d9b98c", lit: 0.3, base: y });
    towers.volume(planBox(tx, tz, 10, 10), y + 26, y + 31, "plain", { tint: "#a4553a", top: planBox(tx, tz, 0.4, 0.4) });
    claim(tx, tz, 10);
  }

  // RESEP dari bab 9 ditempel di sini

  towers.flush(arch);
  nightJobs.push(towers.setNight);

  // --- Penonton di belakang pagar, berkelompok dua sampai lima ---
  const crowd: Person[] = [];
  for (let s = 0; s < len; s += 12 + rand() * 30) for (let k = 2 + Math.floor(rand() * 4); k > 0; k--) {
    const p = beside((s + rand() * 3) / len, 0, 1.6 + rand());
    if (clear(p.x, p.z, 1, 4)) crowd.push({ x: p.x, y: ground(p.x, p.z).h, z: p.z, look: Math.atan2(-p.outX, -p.outZ), kind: "fan" });
  }
  buildPeople(kit, crowd, arch);

  return {
    skip: ["masts"], // tiang lampu umum diganti tiang buatan kita
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0;
      for (const job of nightJobs) job(night);
    },
  };
}
```
<!-- contoh:selesai -->

![Hasil contoh: gedung krem di luar Tikungan 7, dari kamera kejar dan helikopter](screenshots/3d-latihan.jpg)
*Hasil contoh di Imola, dilihat dari kamera kejar dan helikopter.*

Hal yang perlu dipahami dari contoh:

- **`beside(u, sisi, jarak)`** adalah fungsi yang paling sering kamu pakai. Hampir semua benda di pinggir jalan dimulai dari sini.
- **`y - 4`** pada bangunan: kaki bangunan masuk 4 m ke tanah. Tanah tidak rata, jadi tanpa ini bangunan bisa melayang.
- **`base: y`** memberi tahu shader di mana lantai dasar, supaya jendela dihitung dari jalan, bukan dari kaki yang terkubur.
- **`settle`** menerima titik tengah **sisi depan**. Titik tengah bangunan berada `D / 2` di belakangnya.
- **`claim`** dipanggil setelah menaruh benda, supaya pohon dan tribun umum tidak menembusnya.
- **`corner(7)`** bisa `undefined`. Nomor tikungan bisa berbeda antar musim, jadi selalu periksa.

### Langkah 6: daftarkan

Di `nightflight-venues.ts`:

```ts
import { imola } from "./nightflight-venue-imola";

export const VENUES: Record<string, Venue | undefined> = {
  /* ...yang sudah ada... */ imola,
};
```

Kalau `circuitId` memakai tanda hubung, tulis dengan kutip: `"paul-ricard": paulRicard`.

Muat ulang halaman. Kamu harus melihat gedung krem di Tikungan 7. Kalau tidak ada, lihat [bab 15](#15-masalah-yang-sering-muncul).

### Langkah 7: bentuk tanahnya

`shape(x, z, h, d, circuit)` mengembalikan tinggi tanah. `h` adalah tinggi umum, `d` jarak ke lintasan.

Aturannya:

- **Jangan ubah tanah untuk `d` di bawah 30 m.** Di sana tanah harus bertemu lereng jalan.
- Naik turunkan pelan dengan `smooth(mulai, selesai, d)`.
- Untuk gundukan alami tambahkan `fbm(x / 240, z / 240)`, hasilnya sekitar 0..1.
- `shape` dipanggil puluhan ribu kali. Jangan mencari di daftar panjang tanpa menyimpan hasilnya. Contoh menyimpan per sirkuit ada di `layoutOf` (Monaco) dan `mapFrame` (Marina Bay).

```ts
// Lembah: naik sampai 40 m
shape: (_x, _z, h, d) => h + 40 * smooth(120, 900, d),

// Bukit di satu titik saja, setinggi 60 m dan selebar 400 m
shape: (x, z, h, d) => h + 60 * smooth(400, 0, Math.hypot(x + 800, z - 300)) * smooth(30, 150, d),

// Kota datar
shape: (_x, _z, h, d) => h * (1 - smooth(30, 200, d)) + 2 * smooth(30, 200, d),
```

Kotak medan berukuran 14 m di dekat lintasan. Tebing curam atau tepi dermaga yang tajam tidak bisa dibuat dengan `shape`. Buat mesh sendiri, seperti dermaga dan tebing Monaco.

Untuk mengatur letak hutan, pakai `woods(x, z, d, circuit)`. Hasilnya `wood` (0 = terbuka, 1 = hutan rapat), `conifer` (bagian cemara), dan `paved` (0..1, untuk parkiran dan paddock).

### Langkah 8: tambahkan isi, dari yang paling penting

Kerjakan dalam urutan ini. Setelah setiap nomor, lihat hasilnya dari helikopter dan kamera kejar.

1. **Ciri khas** nomor 1, lalu 2, lalu 3.
2. **Yang tepat di belakang pagar:** trotoar, rumput, tribun, tenda, orang.
3. **Lapis kedua:** bangunan 10 sampai 60 m dari pagar.
4. **Garis langit:** gedung jauh, bukit, menara. Boleh sederhana.
5. **Pit dan garis start.** Kamera sering berada di sini.
6. **Air, kapal, pohon.**
7. **Lampu** kalau senja atau malam.
8. **Detail kecil**, hanya kalau semua di atas sudah bagus.

Untuk tiap bagian, cari resepnya di bab 9.

### Langkah 9: periksa

```sh
pnpm typecheck
pnpm check:3d
pnpm exec tsx --tsconfig tsconfig.app.json scripts/check-3d-clearance.ts .cache/imola.json
```

Perintah ketiga memeriksa **sirkuitmu**, memakai data dari langkah 2. Ini wajib, karena `pnpm check:3d` bawaan hanya memeriksa Monaco, Marina Bay, dan Zandvoort. Hasil yang benar:

```
imola: 420 frames, 0 spots covered on the road, 0 beside it
3D clearance: ok
```

Kalau ada yang salah, kamu mendapat nama benda, letaknya dalam meter, dan tingginya:

```
imola: 420 frames, 19 spots covered on the road, 0 beside it
   CircuitArchitectureProps towers #ffffff BufferGeometry: road 19, beside 0, up to 3.14 m at 1883 m (38.7%), 0.8 m from the middle
```

Artinya: gedung dari `createTowers` menutupi jalan di meter 1883, setinggi 3,14 m, 0,8 m dari tengah jalan.

Selanjutnya ikuti [bab 17](#17-cara-memeriksa-hasil) untuk foto dan FPS.

---

## 7. Isi `VenueKit`

`build(kit)` menerima semua ini:

| Nama | Isi dan cara pakai |
| --- | --- |
| `circuit` | Data lintasan: `frames`, `corners`, `totalLengthM`, `trackHalfWidthM`, `pitLanePoints`, `tunnel`, `bounds` |
| `sc` | Baris `SCENERY` sirkuit ini |
| `sides` | Pinggir jalan pada 420 frame. Untuk benda di dekat pagar, hitung sendiri dengan frame rapat seperti di contoh |
| `front` | Jarak pagar yang sudah dihaluskan pada frame rapat. Untuk benda panjang yang sejajar jalan |
| `cx`, `cz`, `radius` | Pusat dan jari-jari lintasan |
| `seaY` | Tinggi air: 3 m di bawah titik terendah lintasan |
| `group`, `arch` | Tempat menaruh mesh. Lihat 3.6 |
| `rand()` | Acak 0..1 yang selalu sama untuk sirkuit ini |
| `uTime` | Detik berjalan, untuk shader yang bergerak |
| `ground(x, z)` | `{ h, d }`: tinggi tanah dan jarak ke lintasan |
| `clear(x, z, jarak, jarakPit?)` | `true` kalau titik itu bebas dari pagar, pit, air, dan benda yang sudah di-`claim`. `jarakPit` bawaannya `jarak + 6` |
| `settle(titik, setengahLebar, dalam, jangkauan?)` | Menggeser tapak menjauhi jalan sampai bebas. `null` kalau tidak ada tempat dalam 60 m |
| `claim(x, z, r)` | Menandai lingkaran sebagai terisi |
| `facing(x, y, z, arahX, arahZ, sx?, sy?, sz?)` | Matriks posisi, dengan **sisi depan (+z) menghadap arah itu** |
| `instance(geo, material, matriks[], induk, warna?)` | Menggambar banyak benda sama. Di atas 100 buah, otomatis dibagi per 350 m |
| `keep(tekstur)` | Mendaftarkan tekstur supaya dibersihkan |

Yang sering salah:

- `clear` hanya memeriksa **satu titik**. Untuk benda lebar, periksa juga ujung-ujungnya, atau pakai `settle`.
- `claim` bekerja dengan kotak 9 m. Untuk benda kecil yang rapat, jangan mengandalkan `claim`. Marina Bay membuat kotak 1,5 m sendiri untuk ini (`busy`).
- `settle` tidak melihat `claim`. Panggil `clear` juga kalau perlu.
- Bangunan umum seperti garasi pit dibuat **setelah** venue-mu, dan hanya memeriksa titik tengahnya. Kalau kamu membangun di sisi pit, pakai `skip: ["pit"]` dan buat pit sendiri.
- `instance` dengan daftar kosong aman. Fungsi itu tidak melakukan apa-apa.

Bentuk `Venue` sendiri:

| Bagian | Wajib | Gunanya |
| --- | --- | --- |
| `shape` | tidak | Mengubah tinggi tanah |
| `woods` | tidak | Mengatur letak hutan |
| `build` | ya | Membuat isi. Mengembalikan `skip` dan `applyAtmosphere` |

---

## 8. Alat bantu lain

### Bentuk

| Fungsi | Berkas | Gunanya |
| --- | --- | --- |
| `makeBox(lebar, tinggi, dalam, x, y, z, putarX?)` | scene-builders | Balok. `y` adalah **titik tengah** balok |
| `mergeGeometries([...])` | scene-builders | Menggabungkan. Hanya menyimpan posisi, arah, dan uv. **Bagian aslinya dibuang** |
| `extrudeDualWallProfile(fine, jarak, profil, opsi)` | scene-builders | Menarik irisan di sepanjang lintasan: trotoar, tembok rendah |
| `strut(a, b, tebal)` | boats | Batang dari titik a ke b |
| `bake([[geo, warna], ...])` | boats | Menggabungkan bentuk dengan warna sendiri-sendiri. Pakai material `vertexColors: true` |

### Gedung

`createTowers()` menggambar semua gedung dengan satu material. Jendela, lantai, dan kamar yang menyala dihitung shader, jadi setiap gedung berbeda.

| Fungsi | Gunanya |
| --- | --- |
| `volume(denah, y0, y1, gaya, opsi)` | Satu badan bangunan |
| `tower(x, y, z, lebar, dalam, tinggi, rot, rand, jenis?, warna?, podium?)` | Gedung lengkap dengan atap. `jenis` 0..5 |
| `flush(arch)` | **Wajib dipanggil sekali di akhir.** Tanpa ini tidak ada yang muncul |
| `setNight(k)` | Menyalakan jendela |

Gaya: `glass` (kaca), `grid` (jendela beton), `bands` (balkon mendatar), `plain` (polos), `stone` (batu, jendela tinggi), `glow` (sumber cahaya).

Opsi `volume`: `tint` warna, `lit` 0..1 bagian kamar yang menyala, `base` tinggi lantai dasar, `top` denah atas yang berbeda (untuk atap miring), `crown` mahkota menyala, `seed` angka acak.

Denah: `planBox(x, z, lebar, dalam, rot)` untuk kotak, `planRound(x, z, rx, rz, sisi)` untuk bulat.

Supaya sisi depan menghadap jalan: `rot = Math.atan2(-outX, -outZ)`.

### Orang

`Person` berisi `x, y, z` (telapak kaki), `look` (arah pandang, `Math.atan2(arahX, arahZ)`), `kind`, dan `sit`.

| `kind` | Untuk |
| --- | --- |
| `fan` | Penonton |
| `marshal` | Petugas lintasan |
| `photographer` | Fotografer |
| `crew` | Kru tim |
| `guest` | Tamu di balkon atau kapal |

Kumpulkan semua orang dalam satu daftar, lalu panggil `buildPeople` sekali. Berapa pun jumlahnya, hanya satu kali gambar. Untuk tribun pakai `buildStandCrowd`.

### Pohon, air, kapal

- `buildForest(titik[], rand, keep)` mengembalikan grup. Masukkan ke `group`. **Panggil sekali saja** dengan semua pohon pilihanmu, karena setiap panggilan membuat gambar pohonnya sendiri.
- `buildWater(cx, cz, seaY, uTime)` membuat air. Sudah otomatis kalau `waterDeg` diisi.
- `buildMarina(kit, seaY, dermaga[], basah, jangkar?)` membuat dermaga dan kapal. Mengembalikan fungsi lampu malam.

### Angka

- `smooth(a, b, v)`: 0 di `a`, 1 di `b`, halus di tengah. `a` boleh lebih besar dari `b`.
- `fbm(x, z)`: acak halus sekitar 0..1. Bagi koordinat dengan ukuran gumpalannya, misalnya `fbm(x / 200, z / 200)`.
- `mulberry(angka)`: dadu sendiri. Pakai untuk bagian besar seperti kota, supaya mengubah bagian lain tidak mengacak kotamu.

---

## 9. Resep siap tempel

Semua resep ditempel di baris `// RESEP dari bab 9 ditempel di sini` pada contoh bab 6. Semuanya sudah diuji bersama contoh itu. Impor yang dibutuhkan ditulis di atas setiap resep. Kalau modulnya sudah diimpor, gabungkan ke baris yang ada.

### Resep A: tribun terbuka penuh penonton

<!-- impor:mulai -->
```ts
import { buildStandCrowd, type StandRow } from "./nightflight-people";
```
<!-- impor:selesai -->

<!-- resep:mulai -->
```ts
const concrete = new THREE.MeshStandardMaterial({ color: 0xa9a9a6, roughness: 0.92 });
const stand = (u: number, side: 0 | 1, rows = 14) => {
  const TREAD = 0.8, RISE = 0.43, WIDE = 24, deep = rows * TREAD, p = beside(u, side, 3); // ukuran undakan asli
  const spot = settle({ x: p.x, y: p.y, z: p.z, inX: -p.outX, inZ: -p.outZ }, WIDE / 2, deep + 1);
  if (!spot) return;
  const m = facing(spot.x, spot.y, spot.z, spot.inX, spot.inZ), top = (r: number) => 2 + r * RISE;
  instance(mergeGeometries(Array.from({ length: rows }, (_, r) => makeBox(WIDE, top(r) + 4, TREAD, 0, (top(r) - 4) / 2, -(r + 0.5) * TREAD))), concrete, [m], arch);
  const seats = Array.from({ length: rows }, (_, r): StandRow => {
    const at = (x: number) => new THREE.Vector3(x, top(r) + 0.45, -(r + 0.6) * TREAD).applyMatrix4(m); // bangku 45 cm di atas undakan
    return { from: at(-WIDE / 2 + 0.4), to: at(WIDE / 2 - 0.4), look: Math.atan2(spot.inX, spot.inZ) };
  });
  buildStandCrowd(kit, seats, arch);
  claim(spot.x - spot.inX * (deep / 2), spot.z - spot.inZ * (deep / 2), WIDE / 2 + 2);
};
for (const s of [900, 926, 952]) stand(s / len, 1);
```
<!-- resep:selesai -->

- Jangan taruh di sisi pit, kecuali garasi umum dimatikan dengan `skip: ["pit"]`.
- Kalau semua tribun kamu buat sendiri, tambahkan `"stands"` ke `skip`.
- Satu tribun 14 baris berisi sekitar 550 orang, atau sekitar 1.100 segitiga.

### Resep B: trotoar di belakang pagar, dengan ubin

<!-- impor:mulai -->
```ts
import { extrudeDualWallProfile, groundUniforms, surfaceMaterial } from "./nightflight-scene-builders";
```
<!-- impor:selesai -->

<!-- resep:mulai -->
```ts
const soil: THREE.Texture[] = [];
const paving = surfaceMaterial("imola-paving", groundUniforms(sc, soil), [], /* glsl */ `
  vec2 slab = fract(vWPos.xz / 0.6), w = fwidth(vWPos.xz / 0.6) + 0.02;
  float line = max(1.0 - smoothstep(0.02, 0.02 + w.x, min(slab.x, 1.0 - slab.x)), 1.0 - smoothstep(0.02, 0.02 + w.y, min(slab.y, 1.0 - slab.y)));
  float near = 1.0 - smoothstep(15.0, 45.0, dist); // celah ubin memudar sebelum lebih kecil dari satu piksel
  col = vec3(0.42, 0.4, 0.36) * (0.8 + 0.4 * fbm2(vWPos.xz * 0.3)) * (1.0 - 0.35 * line * near);
  rough = 0.9;
`);
for (const t of soil) kit.keep(t);
const walk = new THREE.Mesh(extrudeDualWallProfile(fine, { left: sides[0].wall, right: sides[1].wall },
  // [meter di belakang pagar, tinggi, koordinat tekstur], dari sisi jalan ke luar
  [[0.7, -0.6, 0], [0.7, 0.14, 0.1], [4.6, 0.14, 0.9], [4.6, -2, 1]],
  { mask: (i, side) => side === 0 && fine.frames[i].progress > 0.36 && fine.frames[i].progress < 0.44 && !sides[side].gap[i] }), paving);
walk.receiveShadow = true;
arch.add(walk);
```
<!-- resep:selesai -->

Cara membaca profil: titik pertama 0,7 m di belakang pagar dan 0,6 m di bawah jalan, naik ke 14 cm, mendatar sampai 4,6 m, lalu turun ke tanah. Teknik yang sama dipakai untuk tembok rendah, parit, dan pembatas.

### Resep C: deretan gedung sepanjang jalan

<!-- resep:mulai -->
```ts
for (let s = 0.46 * len; s < 0.52 * len;) {
  const w = 16 + rand() * 12, d = 14 + rand() * 6, p = beside(s / len, 0, 10 + d / 2), y = ground(p.x, p.z).h;
  s += w + 2;
  if (!clear(p.x, p.z, d / 2 + 2, d / 2 + 8)) continue;
  towers.tower(p.x, y, p.z, w, d, 14 + rand() * 18, Math.atan2(-p.outX, -p.outZ), rand);
  claim(p.x, p.z, w / 2);
}
```
<!-- resep:selesai -->

Untuk kota yang meyakinkan, buat 2 sampai 3 baris: baris depan rendah dan rapat, baris belakang lebih tinggi. Kota rapat tidak boleh punya celah besar yang memperlihatkan tanah kosong.

### Resep D: batas tinggi supaya helikopter tidak terhalang

Kamera bawaan adalah helikopter, 36 m di belakang dan 25 m di atas mobil. Gedung tinggi di dekat jalan bisa menutupi mobil. Fungsi ini memberi tahu tinggi maksimum di suatu titik. Taruh di **luar** `build`, di akhir berkas:

<!-- luar:mulai -->
```ts
// Harus sama dengan kamera "heli" di updateCamera pada NightFlightCanvas.tsx
const HELI = { back: 36, up: 25, right: 15, damping: 2.6 };

/** Tinggi tertinggi (y dunia) untuk benda dalam radius r dari (x, z), supaya mobil tetap terlihat dari helikopter. */
function heliSight(circuit: BuiltCircuit3D): (x: number, z: number, r: number) => number {
  const { frames, totalLengthM: len } = circuit, line: Array<[x: number, y: number, z: number]> = [];
  const off = new THREE.Vector3(), goal = new THREE.Vector3();
  const aim = (u: number, out: THREE.Vector3) => {
    const f = sampleFrame(frames, u);
    out.set(HELI.right * f.right[0] - HELI.back * f.tangent[0], HELI.up, HELI.right * f.right[2] - HELI.back * f.tangent[2]);
    return f;
  };
  aim(0.9, off);
  for (let u = 0.9; u < 2; u += 3 / len) {
    const f = aim(u, goal), speed = Math.max(12, f.speedHintKph / 3.6);
    off.lerp(goal, 1 - Math.exp((-HELI.damping * 3) / speed)); // kamera tertinggal sedikit dari sasarannya, seperti di layar
    for (let t = 0.1; t <= 1.1; t += 0.05) line.push([f.pos[0] + off.x * t, f.pos[1] + off.y * t - 2, f.pos[2] + off.z * t]);
  }
  return (x, z, r) => line.reduce((low, [px, py, pz]) => ((px - x) ** 2 + (pz - z) ** 2 < r * r ? Math.min(low, py) : low), Infinity);
}
```
<!-- luar:selesai -->

Lalu pakai di `build`:

<!-- resep:mulai -->
```ts
const sight = heliSight(circuit);
for (let s = 0.56 * len; s < 0.6 * len; s += 24) {
  const p = beside(s / len, 1, 16), y = ground(p.x, p.z).h, high = Math.min(26, sight(p.x, p.z, 15) - y - 6); // 6 m untuk benda di atap
  if (high < 6 || !clear(p.x, p.z, 11, 17)) continue;
  towers.tower(p.x, y, p.z, 20, 14, high, Math.atan2(-p.outX, -p.outZ), rand);
  claim(p.x, p.z, 11);
}
```
<!-- resep:selesai -->

`Infinity` berarti tidak ada batas di titik itu.

### Resep E: papan sendiri

<!-- impor:mulai -->
```ts
import { makeHoardingTex } from "./nightflight-barriers";
```
<!-- impor:selesai -->

<!-- resep:mulai -->
```ts
const boardMat = new THREE.MeshStandardMaterial({ map: kit.keep(makeHoardingTex()), roughness: 0.6 });
/** Teksturnya berisi delapan papan; `count` mengatur berapa yang terlihat. */
const boardPlane = (w: number, h: number, count: number) => {
  const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
  for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * (count / 8));
  return g;
};
const signs: THREE.Matrix4[] = [];
for (const s of [1300, 1320, 1340]) {
  const p = beside(s / len, 0, 4);
  if (clear(p.x, p.z, 2, 6)) signs.push(facing(p.x, ground(p.x, p.z).h, p.z, -p.outX, -p.outZ));
}
instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, signs, arch);
instance(boardPlane(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, signs, arch);
```
<!-- resep:selesai -->

Satu papan berbentuk 4:1. Supaya tulisan tidak gepeng, `lebar ÷ tinggi` harus sekitar `4 × count`.

Papan di pagar sudah otomatis. Resep ini untuk papan di gedung, jembatan, dan tribun.

### Resep F: jembatan di atas jalan

<!-- impor:mulai -->
```ts
import { cutaway } from "./nightflight-scene-builders";
```
<!-- impor:selesai -->

<!-- resep:mulai -->
```ts
{
  const u = 0.66, f = sampleFrame(fine.frames, u), i = Math.floor(u * n), left = -(sides[0].wall[i] + 1.6), right = sides[1].wall[i] + 1.6;
  const m = facing(f.pos[0], f.pos[1], f.pos[2], -f.tangent[0], -f.tangent[2]); // +x = kanan jalan, +z menghadap mobil yang datang
  // Dasar jembatan 6,5 m di atas jalan. cutaway membuatnya transparan saat helikopter ada di atasnya
  instance(mergeGeometries([
    makeBox(0.8, 11, 2.4, left, 1.5, 0), makeBox(0.8, 11, 2.4, right, 1.5, 0),
    makeBox(right - left + 0.8, 2.4, 2.4, (left + right) / 2, 7.7, 0),
  ]), cutaway(new THREE.MeshStandardMaterial({ color: 0xcfd2d5, roughness: 0.75 })), [m], arch);
}
```
<!-- resep:selesai -->

Batas dari pemeriksa: tidak boleh ada apa pun di antara 0,07 dan 4,6 m di atas jalan. Kakinya harus di luar pagar kedua sisi.

### Resep G: barisan pohon pilihan

<!-- impor:mulai -->
```ts
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
```
<!-- impor:selesai -->

<!-- resep:mulai -->
```ts
const avenue: TreeSpot[] = [];
for (let s = 0.24 * len; s < 0.3 * len; s += 10) {
  const p = beside(s / len, 1, 6);
  if (!clear(p.x, p.z, 4, 12)) continue;
  avenue.push({ kind: "broadleaf", x: p.x, y: ground(p.x, p.z).h - 0.15, z: p.z, height: 9 + rand() * 2, open: true });
}
for (const t of avenue) claim(t.x, t.z, 4);
kit.group.add(buildForest(avenue, rand, kit.keep));
```
<!-- resep:selesai -->

`open: true` untuk pohon yang berdiri sendiri: cabangnya sampai ke bawah. Hutan biasa tidak perlu resep ini, cukup atur `trees` dan `treeCount`.

### Resep H: dermaga dan kapal

Butuh `waterDeg` di `SCENERY`, atau air buatan sendiri.

<!-- impor:mulai -->
```ts
import { buildMarina, type Pier } from "./nightflight-boats";
```
<!-- impor:selesai -->

<!-- resep:mulai -->
```ts
const wet = (x: number, z: number) => ground(x, z).h < kit.seaY - 1.5, piers: Pier[] = [];
for (let u = 0; u < 1 && piers.length < 4; u += 0.01) for (const side of [0, 1] as const) {
  const p = beside(u, side, 0);
  for (let off = 20; off < 160; off += 4) {
    const x = p.x + p.outX * off, z = p.z + p.outZ * off;
    if (!wet(x, z)) continue; // berjalan menjauhi jalan sampai bertemu air
    if (wet(x + p.outX * 70, z + p.outZ * 70) && piers.every((q) => Math.hypot(q.x - x, q.z - z) > 90))
      piers.push({ x: x - p.outX * 6, z: z - p.outZ * 6, dx: p.outX, dz: p.outZ, len: 70 });
    break;
  }
}
if (piers.length) nightJobs.push(buildMarina(kit, kit.seaY, piers, wet));
```
<!-- resep:selesai -->

Kalau `piers` kosong, airnya lebih jauh dari 160 m. Besarkan angkanya, atau tulis posisi dermaga dari peta dengan `to(x, z)`.

### Resep I: cahaya malam sederhana

Pakai hanya kalau sirkuitnya `"midnight"` atau `"dusk"`. Penjelasannya di [bab 12](#12-studi-kasus-malam-marina-bay).

<!-- impor:mulai -->
```ts
import { makeCanvasTex } from "./nightflight-scene-builders";
```
<!-- impor:selesai -->

<!-- resep:mulai -->
```ts
const spotTex = kit.keep(makeCanvasTex(128, 128, (ctx) => {
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#fff"); g.addColorStop(0.35, "#8a8a8a"); g.addColorStop(0.7, "#222"); g.addColorStop(1, "#000");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
}));
const poolMat = new THREE.MeshBasicMaterial({ map: spotTex, color: "#000000", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const pools: THREE.Matrix4[] = [];
for (let s = 0; s < len; s += 20) {
  // Bidangnya ikut miring dan menanjak bersama jalan, 12 cm di atas aspal
  const f = sampleFrame(fine.frames, s / len), along = new THREE.Vector3(...f.tangent), across = new THREE.Vector3(...f.right);
  pools.push(new THREE.Matrix4().makeBasis(across, new THREE.Vector3().crossVectors(across, along), along.clone().negate()).setPosition(f.pos[0], f.pos[1] + 0.12, f.pos[2]));
}
instance(new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), poolMat, pools, arch);
const fill = new THREE.HemisphereLight(0xfff1dc, 0x8a7a62, 0); // pengisi lembut, tanpa bayangan
kit.group.add(fill);
nightJobs.push((k) => { poolMat.color.set("#ffe2b8").multiplyScalar(0.16 * k); fill.intensity = 0.9 * k; });
```
<!-- resep:selesai -->

Kalau jalan terlihat seperti susu cokelat, turunkan `0.16`. Kalau pagar dan tribun terlalu gelap, naikkan `0.9`.

---

## 10. Material, tekstur, dan shader

### Pilih material

| Butuh | Pakai |
| --- | --- |
| Benda biasa | `MeshStandardMaterial` |
| Sumber cahaya: lampu, layar, neon | `MeshBasicMaterial` dengan `fog: false`, warna dikali 2 sampai 4 saat malam |
| Tanah, trotoar, beton dengan noda | `surfaceMaterial(...)` |
| Gedung | `createTowers()` |
| Atap di atas jalan | `cutaway(...)` |

Buat material **sekali** di atas, lalu pakai berkali-kali. Material di dalam loop membuat FPS turun.

### Warna

- Warna asli lebih pucat dari dugaan. Dinding krem `#e6d2ae`, beton `#a9a9a6`, baja `#8b9299`.
- Hindari putih `#ffffff` dan hitam `#000000` untuk benda siang. Pakai `#f0ede4` dan `#17181b`.
- `roughness`: beton 0,9, cat 0,75, baja 0,5, kaca 0,1.
- `metalness` hanya untuk logam telanjang. Baja bercat tetap 0.

### Tekstur dari canvas

```ts
const tex = keep(makeCanvasTex(512, 256, (ctx) => {
  ctx.fillStyle = "#1f5fae"; ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#ffffff"; ctx.font = "800 90px sans-serif"; ctx.fillText("PIT WALL", 40, 160);
}));
```

`makeCanvasTex` mengembalikan `null` di luar browser. Itu normal dan `keep` menerimanya.

### Shader dengan `surfaceMaterial`

```ts
surfaceMaterial(kunci, uniforms, atribut, glsl, uniformAngka?, parameterMaterial?)
```

Di dalam `glsl` kamu **mengisi**:

- `col`: warna, `vec3`
- `rough`: kekasaran 0..1
- `bump`: tonjolan kecil dalam meter

Yang **sudah tersedia**: `dist` (jarak ke kamera), `vWPos` (posisi dunia), `hash21`, `vnoise`, `fbm2`, `groundAlbedo`, dan konstanta `ROAD` (warna aspal).

Aturan yang tidak boleh dilanggar:

1. **`kunci` harus unik untuk setiap isi shader.** Kalau dua material memakai kunci yang sama, Three.js memakai shader pertama untuk keduanya. Pakai nama sirkuit di depan: `imola-paving`.
2. **Semua garis tipis harus memudar.** Hitung lebar piksel dengan `fwidth(...)`, lalu pudarkan garis sebelum lebih kecil dari satu piksel. Kalau tidak, garisnya berkilau saat mobil bergerak.
3. **Jangan membagi dengan nol** dan jangan mengambil akar angka negatif. Satu piksel rusak bisa membuat seluruh layar hitam di malam hari karena efek bloom.
4. Hemat `fbm2` untuk permukaan yang memenuhi layar.

### Permukaan yang berdekatan

Dua permukaan butuh jarak nyata minimal 2 cm kalau dekat, dan lebih banyak kalau dilihat dari jauh. Yang aman:

- Lukis langsung di material bawahnya. Ini pilihan terbaik.
- Lapisan cahaya: `transparent: true`, `depthWrite: false`, sedikit di atas permukaan.
- `polygonOffset` hanya untuk bidang kecil.

---

## 11. Studi kasus siang: Monaco

Berkas: `nightflight-venue-monaco.ts` dan tiga berkas pendamping.

### Urutan pembuatannya

| No | Bagian | Pelajaran |
| --- | --- | --- |
| 1 | Peta: 19 tikungan dipaskan ke data | Dipaskan dengan putaran, skala, dan geseran. Hasilnya disimpan supaya tidak dihitung ulang |
| 2 | Garis pantai | Sebagian ditulis dari peta, sebagian mengikuti jalan: 17 m dari jalan, 26 m di tempat tribun, 30 m di terowongan |
| 3 | Tanah: `shape` | Jalan, lalu lereng dari 30 sampai 230 m, dermaga setinggi 1,1 m, dasar laut -11 m |
| 4 | Dermaga | Mesh sendiri, karena kotak medan terlalu kasar untuk tepi tajam |
| 5 | Ruang untuk bangunan | Menghitung batas tinggi di sepanjang jalur helikopter. Sama dengan Resep D |
| 6 | Bangunan terkenal | Dibuat **sebelum** rumah biasa, supaya rumah mengisi sisa tempat |
| 7 | Terowongan dan hotel di atasnya | Lihat di bawah |
| 8 | Pelabuhan, kolam, kapal | Kapal paling banyak menentukan kesan Monaco |
| 9 | Pit, tribun, gereja | |
| 10 | Deretan rumah | Lihat di bawah |
| 11 | Tembok penahan, trotoar, pagar | Menutup celah antara jalan dan lereng |
| 12 | Tenda, pohon, tebing | |
| 13 | Orang | Terakhir, setelah semua lantai ada |

### Kenapa rumahnya terlihat asli

- **Menempel tepat di belakang pagar.** Di tanjakan, dinding rumah hanya 2,4 sampai 2,9 m dari pagar. Jarak sempit ini membuat jalannya terasa seperti lorong.
- **Rapat.** Celah antar rumah 0,5 m. Hanya sebagian kecil diberi gang 7 sampai 13 m.
- **Lebar dan tinggi berbeda-beda.** Lebar 13 sampai 23 m, tinggi 5 sampai 9 lantai.
- **Ukuran lantai benar.** Lantai dasar 4,4 m, lantai atas 3 sampai 3,5 m.
- **Baris dekat punya balkon sungguhan**, tenda toko, dan tanaman. Baris jauh hanya memakai shader.
- **Jendela punya kedalaman.** Shader menghitung ceruk jendela, jadi ada bayangan di tepinya.
- **Atap terisi.** Lift, tangki air, taman kecil. Atap datar kosong membuat kota terlihat seperti maket.
- **Lereng berlapis.** 24 baris rumah mengikuti garis pantai, makin ke atas makin jarang.
- **Dadu sendiri** (`mulberry(1929)`), jadi menambah pohon tidak mengacak kota.

### Terowongan

Urutannya:

1. Isi `TUNNELS` dengan progress masuk dan keluar. Setelah itu pagar menyempit sendiri, kerb hilang, dan kamera helikopter pindah ke kamera kejar di dalam terowongan.
2. Buat dinding dalam mengikuti jalan. Langit-langit 5,7 m, atap luar 7,4 m.
3. Beri tiga lapis di dinding: pagar putih, ubin krem, dan beton kasar di atasnya.
4. Pasang lampu di satu sisi, setinggi 4,72 m, tiap 1,35 m. Dari dalam mobil, lampu ini menyatu menjadi satu garis hangat.
5. Buka sisi laut di antara 20 dan 80 persen panjangnya, dengan tiang tiap 5,4 m.
6. **Lukis cahayanya di shader.** Dinding memakai `MeshBasicMaterial` yang dihitung dari jarak ke lampu dan ke bukaan. Tidak ada lampu Three.js tambahan.
7. Gelapkan aspal dengan lapisan pengali (`DstColorFactor`, `ZeroFactor`), supaya tekstur aspal tetap terlihat.
8. Tambahkan bercak cahaya siang di jalan, di antara tiang.

Yang membuat terowongan meyakinkan adalah **bedanya terang**: gelap di tengah, menyilaukan di mulut keluar.

### Cahaya siang

- Matahari di `SUN_DIR.daylight`. Semua bayangan buatan harus searah dengannya.
- Bloom mati di siang hari.
- Bayangan dari peta bayangan 2048 piksel yang mengikuti mobil. Jadi bayangan gedung jauh tidak tajam, dan itu wajar.
- Beri dinding sedikit cahaya pantulan dari jalan. Tanpa itu sisi teduh terlalu hitam.

---

## 12. Studi kasus malam: Marina Bay

Berkas: `nightflight-venue-marina-bay.ts`, `-landmarks`, dan `-lights`.

### Tiga tingkat cahaya malam

![Tiga gambar malam: tanpa cahaya jalan, cahaya sederhana, dan peta cahaya Marina Bay](screenshots/3d-malam.jpg)
*Kiri: hanya kepala lampu yang menyala. Tengah: Resep I. Kanan: peta cahaya Marina Bay.*

| Tingkat | Cara | Hasil | Contoh |
| --- | --- | --- | --- |
| 0 | Hanya mengganti ke `"midnight"` | Jalan hampir hitam. **Tidak boleh dirilis** | |
| 1 | Resep I: genangan cahaya dan cahaya pengisi | Cukup baik dan murah. Mobil masih agak gelap | Lusail |
| 2 | Peta cahaya | Jalan, pagar, orang, dan mobil disinari lampu yang sama | Marina Bay |

Mulai dari tingkat 1. Naik ke tingkat 2 hanya kalau sirkuitnya memang jadi unggulan.

Kenapa tidak memakai lampu Three.js biasa? Marina Bay punya lebih dari seribu lampu. Setiap `SpotLight` dihitung untuk setiap piksel, jadi sepuluh saja sudah berat.

### Cara kerja peta cahaya

Semua ada di `nightflight-venue-marina-bay-lights.ts`:

1. **Tiang dan rangka.** Rangka baja setinggi 10 m mengikuti lap di satu sisi. Lampu tiap 4 m, tiang tiap sekitar 32 m (`buildRig`).
2. **Dibakar sekali.** `bakeField` menghitung cahaya semua lampu ke gambar dari atas, 2 m per piksel. Isinya: terang, tinggi jalan, dan jarak ke deretan lampu.
3. **Dibaca semua material.** `floodLit` menyisipkan beberapa baris ke setiap material standar di dekat lintasan, termasuk mobil. Karena itu semuanya berada dalam cahaya yang sama.
4. **Cahaya umum dikecilkan** menjadi 0,3 di dekat jalan, dan 0,55 untuk mobil supaya bentuknya tetap terbaca.
5. **Bayangan.** Saat malam hanya mobil yang membuat bayangan. Bayangan lembut di bawah mobil dihitung di shader.
6. **Dikembalikan saat ditutup.** Mobil dipakai ulang di sirkuit lain, jadi materialnya harus dipulihkan. Kalau tidak, mobil di sirkuit siang ikut bercahaya malam.

Kalau sirkuit malam kedua ingin memakai tingkat 2, jangan menyalin berkas itu. Pindahkan `bakeField` dan `floodLit` ke berkas bersama, lalu pakai dari dua tempat.

### Yang membuat malam terlihat asli

- **Langit hampir hitam dan sedikit hangat**, bukan biru: `#17171a` di atas, `#302824` di cakrawala. Bintang mati karena kota terang.
- **Jalan terang, pucat, dan merata.** Ini yang paling sering salah. Jalan balapan malam jauh lebih terang dari jalan kota biasa.
- **Deretan lampu putih** yang mengecil ke kejauhan adalah ciri nomor satu.
- **Papan menyala** di sepanjang pagar.
- **Tidak ada kabut tebal.** Kabut membuat malam terlihat murah.
- **Dinding pucat perlu warna dingin.** Krem di bawah lampu hangat berubah cokelat. Lihat `NIGHT_TONES`.
- **Benda jauh digelapkan.** Material biasa disisakan 34 persen warnanya, supaya lintasan menonjol.
- **Jendela tidak semua menyala.** Sekitar 25 sampai 60 persen, dengan warna campuran hangat dan dingin.
- **Pantulan di air** berupa garis panjang, bukan titik.
- **Batang tipis tidak boleh lebih kecil dari satu piksel.** Shader rangka menebalkannya di kejauhan. Tanpa ini rangkanya berkedip.

### Tanah kota

Marina Bay tidak memakai tanah umum. Satu mesh dengan gambar 2048 piksel menggantikannya. Warna merah berarti rumput, hijau berarti trotoar dan jalan, biru berarti jarak di belakang pagar. Gambarnya dibaca dengan sampling halus (B-spline), karena sampling biasa memperlihatkan tepi bergerigi.

### Mengisi belakang pagar

Fungsi `lot(meter, sisi, panjang, jarak, dalam)` mengambil satu petak kosong di belakang pagar, atau `null` kalau sudah terisi. Setiap jenis benda mencoba mengambil petak di meter `s`, lalu mengembalikan panjang yang dipakai. Dengan cara ini tenda, truk, tribun, dan taman berbaris rapi tanpa saling menembus. Pola ini bagus untuk ditiru di sirkuit kota mana pun.

---

## 13. Kamera dan komposisi

Pengguna melihat sirkuitmu lewat lima kamera. Dua yang pertama paling penting.

| Kamera | Letak | Yang paling terlihat |
| --- | --- | --- |
| `heli` (bawaan) | 36 m di belakang, 25 m di atas, 15 m ke kanan, FOV 44 | Atap, tanah di belakang pagar, tribun, air |
| `chase` | 6 m di belakang, 1,7 m di atas, FOV 50 sampai 57 | Pagar, papan, dinding, langit |
| `tcam` | Di atas kepala pembalap | Jalan di depan |
| `cockpit` | Di dalam mobil | Jalan di depan |
| `orbit` | Bebas, dari jauh | Keseluruhan lintasan |

Artinya untuk pekerjaanmu:

- **Atap harus bagus.** Kamera bawaan melihat dari atas.
- **0 sampai 30 m di belakang pagar tidak boleh kosong**, terutama di sisi kiri dari sudut helikopter.
- Di kamera kejar, mobil mengisi 28 sampai 34 persen lebar layar, dan cakrawala berada sekitar 40 persen dari atas. Garis langit akan selalu terlihat, jadi isi dengan sesuatu yang khas.
- **Ujung lurusan adalah tempat terbaik** untuk bangunan terkenal, karena terlihat paling lama.
- Kamera kejar tidak boleh menembus dinding. Jangan menaruh benda di antara pagar kiri dan kanan.

Kalau letak kamera di `NightFlightCanvas.tsx` diubah, ubah juga angka `HELI` di semua venue yang memakai batas pandangan.

> Catatan per 25 Desember 2026: Monaco masih memakai angka helikopter lama (28 di belakang, 30 di atas, 14 ke kanan, redaman 4,6) di bagian "Room for buildings". Angka itu perlu disamakan dan diperiksa ulang.

---

## 14. Lakukan dan jangan

Daftar ini berasal dari membandingkan tiga game acuan dan dari koreksi pemilik projek.

### Jalan

| Lakukan | Jangan |
| --- | --- |
| Aspal abu-abu tenang, dengan perubahan warna yang lebar dan lembut | Garis gelap, retakan, sambungan, atau bekas rem |
| Kerb hanya di titik dalam tikungan dan di jalan keluarnya | Kerb di sepanjang jalan |
| Garis putih yang tetap halus di tikungan tajam | Garis patah-patah |

Aspal, kerb, dan garis dibuat bersama untuk semua sirkuit. Jangan membuat versi sendiri di venue.

### Pagar

| Lakukan | Jangan |
| --- | --- |
| Pagar dengan bentuk nyata: tiga rel, atau beton dengan kaki miring | Kotak polos |
| Jaring 3,5 sampai 4 m, tiangnya melengkung ke dalam, memudar di kejauhan | Jaring padat yang berkedip |
| Balok busa hanya di tempat mobil bisa menabrak lurus | Balok busa di semua tikungan |
| Enam desain papan per sirkuit | Papan berbeda di setiap petak |

Ini juga sudah otomatis. Yang kamu atur hanya `street` dan `armco`.

### Bangunan

| Lakukan | Jangan |
| --- | --- |
| Tepat di belakang pagar kalau aslinya begitu | Semua berjarak sama dari jalan |
| Balkon, ceruk, dan tenda toko pada baris dekat | Kotak dengan gambar jendela di dekat kamera |
| Isi atap | Atap datar kosong |
| Kaki masuk ke tanah 4 m | Bangunan melayang di lereng |

### Orang

| Lakukan | Jangan |
| --- | --- |
| Tribun terisi 88 sampai 96 persen | Tribun kosong, atau penuh 100 persen tanpa celah |
| Berkelompok dua sampai lima orang di pagar | Orang berjarak sama seperti tiang |
| Marshal dan fotografer di tikungan | Orang berdiri di area aman |

### Cara kerja

| Lakukan | Jangan |
| --- | --- |
| Bandingkan berdampingan dengan foto asli dan acuan | Mengandalkan ingatan |
| Buang bagian yang jelek, lalu buat ulang | Menambal berkali-kali |
| Lihat sendiri satu lap penuh sebelum bilang selesai | Menganggap beres karena cek otomatis lolos |

---

## 15. Masalah yang sering muncul

### Tidak muncul

| Gejala | Kemungkinan penyebab | Perbaikan |
| --- | --- | --- |
| Tidak ada yang berubah | Lupa mendaftar di `nightflight-venues.ts`, atau `circuitId` salah | Bandingkan dengan hasil langkah 2 |
| Gedung tidak ada | Lupa `towers.flush(arch)`, atau memanggil `volume` setelah `flush` | Panggil `flush` sekali, paling akhir |
| Satu bangunan tidak ada | `settle` mengembalikan `null`, atau `clear` mengembalikan `false` | Cetak hasilnya dengan `console.log`, lalu hapus lagi |
| Bangunan ada, tetapi tidak terlihat | Berada di luar gambar | Pakai kamera `orbit`, atau hitung detiknya |
| Semua bangunan hilang | Menu Layers mematikan bangunan | Nyalakan lagi |
| Dinding hilang dari satu arah | Urutan titik terbalik, jadi sisi belakang yang terlihat | Balik urutannya. `side: THREE.DoubleSide` hanya untuk benda tipis |

### Letak salah

| Gejala | Kemungkinan penyebab | Perbaikan |
| --- | --- | --- |
| Terbalik utara-selatan | z positif itu selatan | Balik tanda z |
| Membelakangi jalan | Tanda arah terbalik | Pakai `-outX, -outZ` |
| Bergeser di musim lain | Koordinat ditulis mati | Pakai `corner(n)` atau `to(x, z)` |
| Memotong tikungan | Memakai 420 frame | Pakai `densifyCircuit(circuit, 3)` |
| Melayang di lereng | Memakai `p.y`, yaitu tinggi jalan | Pakai `ground(x, z).h` |
| Terkubur | Tinggi tanah berubah jauh di bawah bangunan lebar | Ambil tinggi dari beberapa sudut |
| Pohon menembus bangunan | Lupa `claim`, atau jari-jarinya kurang | `claim` setelah menaruh |

### Gambar rusak

| Gejala | Kemungkinan penyebab | Perbaikan |
| --- | --- | --- |
| Permukaan berkedip atau bergaris | Dua permukaan hampir sejajar | Lukis di material bawahnya |
| Garis tipis berkilau | Lebih kecil dari satu piksel | Pudarkan dengan `fwidth` |
| Dua material terlihat sama | Kunci `surfaceMaterial` sama | Beri kunci unik |
| Layar hitam saat malam | Shader menghasilkan angka rusak | Batasi: `max(x, 1e-4)`, `clamp(...)` |
| Warna gabungan hilang | `mergeGeometries` membuang warna | Pakai `bake` |
| Garis di sambungan jalan dan rumput | Bentuk bahu dan tanah tidak bertemu | Jangan ubah tanah di bawah 30 m |
| Mobil bercahaya malam di sirkuit siang | Material mobil tidak dipulihkan | Lihat `resetCar` di Marina Bay |

### Lambat

| Gejala | Kemungkinan penyebab | Perbaikan |
| --- | --- | --- |
| Draw call melonjak | Mesh atau material dibuat di dalam loop | `instance`, `mergeGeometries` |
| Halaman lama terbuka | `shape` atau `ground` terlalu mahal | Simpan hasil, kurangi panggilan |
| Lambat hanya di malam hari | Terlalu banyak lapisan tembus pandang | Perkecil atau kurangi genangan |

Tabel umum lain ada di [RULES.md](../playbook-3d/RULES.md#1-tidak-boleh-glitch).

---

## 16. Performa

### Batas

| Ukuran | Batas |
| --- | --- |
| Draw call per bingkai | sekitar 350, jangan lewat 450 |
| Segitiga per bingkai | sekitar 1,2 juta |
| Tambahan untuk satu area baru | paling banyak 40 draw call dan 250 ribu segitiga |
| Unduhan baru | paling banyak 100 KB per area. Usahakan 0, karena semuanya prosedural |
| Waktu bingkai | p95 di bawah 17 ms |

Angka kita sendiri, diukur 25 Desember 2026 pada kamera helikopter dan kejar:

| Sirkuit | Draw call | Segitiga |
| --- | --- | --- |
| Imola dengan contoh bab 6 | 221 sampai 264 | 0,39 sampai 0,64 juta |
| Monaco | 229 sampai 336 | 0,71 sampai 1,38 juta |
| Marina Bay | 224 sampai 355 | 0,64 sampai 1,58 juta |

Monaco dan Marina Bay melewati 1,2 juta segitiga di beberapa titik. Itu batas atas, bukan target. FPS keduanya sekitar 80 (p95 16,9 ms, p99 33,5 ms) di server pengembangan, Chrome headless, canvas 1192x810, GPU bawaan AMD. Pengguna dengan GPU lebih lemah dibantu penurunan mutu otomatis.

### Mengukur draw call dan segitiga

Taruh mobil di titik yang ramai, lalu tempel di Console:

```js
const kanvas = document.querySelector("canvas");
let serat = kanvas[Object.keys(kanvas).find((k) => k.startsWith("__reactFiber"))], dunia;
for (; serat && !dunia; serat = serat.return) for (let h = serat.memoizedState; h && "next" in h; h = h.next) dunia ??= h.memoizedState?.current?.scene;
const semula = dunia.onAfterRender;
const info = await new Promise((selesai) => { dunia.onAfterRender = (renderer, ...sisa) => { dunia.onAfterRender = semula; semula(renderer, ...sisa); selesai(renderer.info); }; });
let calls = 0, segitiga = 0;
info.autoReset = false;
await new Promise(requestAnimationFrame);
for (let i = 0; i < 10; i++) {
  info.reset();
  await new Promise(requestAnimationFrame);
  calls = Math.max(calls, info.render.calls); segitiga = Math.max(segitiga, info.render.triangles);
}
info.autoReset = true;
console.log({ calls, segitiga });
```

Potongan ini bergantung pada bagian dalam React. Kalau suatu saat gagal, sesuaikan cara mencari `scene`.

### Cara menghemat

1. **Instancing** untuk benda yang sama: tiang, tenda, kursi.
2. **Gabungkan** benda kecil yang memakai material sama, per blok 300 sampai 450 m. Jangan digabung satu lap penuh, karena blok di luar layar tidak bisa dilewati.
3. **Matikan bayangan** untuk benda kecil, lampu, dan benda jauh.
4. **Kurangi detail di kejauhan.** Lebih dari 150 m cukup kotak dengan shader.
5. **Shader lebih murah dari segitiga** untuk jendela, ubin, dan sambungan.
6. **Jangan membuat objek baru tiap bingkai.**

---

## 17. Cara memeriksa hasil

### Perintah

| Perintah | Yang diperiksa |
| --- | --- |
| `pnpm typecheck` | Tipe TypeScript |
| `pnpm check:3d` | Jalan bersih, suara mesin, gerak mobil, duel |
| `pnpm exec tsx --tsconfig tsconfig.app.json scripts/check-3d-clearance.ts .cache/<nama>.json` | Jalan bersih di sirkuitmu |
| `pnpm check:boundaries` | Batas antar modul |
| `pnpm build` | Bisa dibangun untuk rilis |

Pemeriksa jalan bersih melewatkan benda tembus pandang yang tidak menulis kedalaman. Jadi genangan cahaya tidak dihitung, dan kaca tembus pandang juga tidak. Periksa kaca dengan mata.

### Foto dan FPS

Perintah berikut ditulis untuk Git Bash atau terminal Mac/Linux. Di PowerShell, hapus `\` dan tulis dalam satu baris.

Halaman 3D menyediakan `window.__scene3d` dengan `seek(detik)`, `getDuration()`, dan `setCamera(nama)`. Alat foto kita memakainya:

```sh
node playbook-3d/tools/shot.mjs http://localhost:5173/2025/race/7/3d .cache/foto 1440x810 \
  "heli=scene.setCamera('heli'); await sleep(500); scene.seek(24)" \
  "kejar=scene.setCamera('chase'); await sleep(500); scene.seek(24)" \
  fps
```

Hasilnya `.cache/foto/heli.jpg` dan `.cache/foto/kejar.jpg`, ditambah FPS, p95, dan p99. Perintahnya gagal kalau ada error di console.

Untuk mencari kedipan, ambil 60 bingkai berurutan mulai detik ke-20:

```sh
node playbook-3d/tools/shot.mjs http://localhost:5173/2025/race/7/3d .cache/foto 1440x810 clip:20:60
```

Untuk menyembunyikan tombol dan panel di foto, tempel ini di Console atau sebagai langkah pertama:

```js
document.head.append(Object.assign(document.createElement("style"), { textContent: "body *{visibility:hidden!important} canvas{visibility:visible!important}" }));
```

### Periksa dengan mata

1. Putar satu lap penuh dari **helikopter**. Lihat atap, celah kosong, dan mobil yang tertutup bangunan.
2. Putar satu lap penuh dari **kamera kejar**. Lihat benda yang muncul tiba-tiba, kedipan, dan pagar yang ditembus.
3. Hentikan di 5 titik, lalu bandingkan dengan foto asli.
4. Buka musim lain di sirkuit yang sama. Benda harus tetap di tempatnya.
5. Buka di ukuran HP (390x844).
6. Tekan Jeda dan Putar beberapa kali. Pindah ke sirkuit lain lalu kembali.
7. Console harus bersih.

---

## 18. Git, PR, dan rilis

- Satu sirkuit, satu branch: `feat/3d-<nama>`.
- Commit kecil dengan pola yang sudah dipakai: `feat(3d): ...`, `fix(3d): ...`, `docs(3d): ...`.
- **Jangan** ikutkan `.cache/`, `console.log`, atau venue percobaan.
- Isi PR sesuai templat. Sertakan foto helikopter dan kamera kejar, hasil cek jalan bersih, draw call, dan FPS beserta perangkatnya.
- Tulis juga yang masih lemah. Jangan menyebut "selesai" untuk yang belum diuji.
- **Merge dan deploy hanya dengan izin pemilik.** Merge tidak otomatis menayangkan situs. Deploy memakai `pnpm run deploy`.
- Tambahkan sirkuitmu ke [PROGRESS-3D.md](PROGRESS-3D.md).

---

## 19. Lisensi dan merek

- **Jangan menyalin** kode, model, tekstur, atau suara dari repo atau game lain tanpa izin tertulis dan catatan di [DATA.md](DATA.md#sources-and-credits). Belajar dari tampilannya boleh.
- Utamakan yang prosedural. Kalau butuh aset, pakai CC0 atau atribusi, dan catat nama, pembuat, tautan, dan lisensinya **saat itu juga**.
- **Tidak ada merek, logo, atau nama sponsor asli** di papan, gedung, kapal, atau mobil.
- Bangunan terkenal dibuat dengan bentuk kita sendiri yang mengingatkan pada aslinya. Jangan menulis nama hotel atau perusahaan aslinya.
- Peta, foto, dan artikel boleh dipakai untuk riset. Tulis sumbernya di komentar atas berkas venue. Fotonya jangan dimasukkan ke repo.

---

## 20. Daftar periksa sebelum selesai

**Riset**
- [ ] Ciri khas 3 sampai 5 tertulis di atas berkas, beserta sumbernya
- [ ] Orang yang tahu F1 bisa menebak sirkuitnya dari satu gambar tanpa nama

**Data**
- [ ] `SCENERY`, `RACE_LIGHT`, dan tabel lintasan sudah benar
- [ ] Letak benda memakai tikungan atau peta yang dipaskan
- [ ] Sudah dicoba di minimal dua musim, kalau datanya ada

**Tampilan**
- [ ] Belakang pagar terisi sepanjang lap
- [ ] Atap bagus dari helikopter
- [ ] Mobil tidak pernah tertutup bangunan lebih dari sekejap
- [ ] Tidak ada garis atau retakan di aspal
- [ ] Tidak ada yang melayang, terkubur, atau saling menembus
- [ ] Kalau malam: jalan terang merata, langit tidak biru, papan menyala
- [ ] Tidak ada merek asli

**Teknis**
- [ ] `pnpm typecheck` lolos
- [ ] `pnpm check:3d` lolos
- [ ] Cek jalan bersih lolos dengan `.cache/<nama>.json`
- [ ] `pnpm build` lolos
- [ ] Draw call dan segitiga sesuai bab 16
- [ ] FPS diukur, dan p95 dicatat
- [ ] Console bersih, juga setelah pindah sirkuit dan kembali
- [ ] `console.log` dan kode percobaan sudah dihapus
- [ ] Monaco dan Marina Bay tidak berubah, kalau kamu menyentuh berkas bersama

**Serah terima**
- [ ] Foto dari helikopter dan kamera kejar ada di PR
- [ ] Yang masih lemah ditulis dengan jujur
- [ ] Sumber dan lisensi tercatat

---

## 21. Latihan

Kerjakan berurutan. Setiap latihan memakai yang sebelumnya.

1. **Pemanasan.** Jalankan contoh bab 6 di Imola. Ubah warna gedung, lalu pindahkan ke Tikungan 14.
2. **Lima benda.** Tambahkan Resep A, B, dan G. Pastikan cek jalan bersih tetap lolos.
3. **Peta.** Cari satu bangunan asli di dekat Imola pada peta, lalu taruh dengan `to(x, z)`.
4. **Tanah.** Ubah `shape` supaya hanya sisi selatan yang berbukit.
5. **Malam.** Ubah Imola sementara menjadi `"midnight"`, lihat bedanya, lalu pasang Resep I. Kembalikan setelah selesai.
6. **Sirkuit pertama.** Pilih satu yang belum punya venue:

| Sirkuit | `circuitId` | Tingkat |
| --- | --- | --- |
| Imola | `imola` | Mudah: taman, sungai, rumah tua |
| Paul Ricard | `paul-ricard` | Mudah: datar. Area aman bergaris birunya sulit |
| Mugello | `mugello` | Sedang: lembah hijau berbukit |
| Portimão | `portimao` | Sedang: naik turun tajam |
| Hockenheim | `hockenheimring` | Sedang: hutan dan stadion besar |
| Nürburgring | `nurburgring` | Sedang: hutan dan kastil di bukit |
| Istanbul | `istanbul` | Sedang: Tikungan 8 yang panjang |
| Bahrain | `bahrain` | Sulit: gurun saat senja, butuh lampu |

Setelah itu baru coba menaikkan mutu sirkuit yang sudah ada ke tingkat Monaco.

---

## 22. Kamus istilah

| Istilah | Arti |
| --- | --- |
| Apex | Titik terdalam sebuah tikungan |
| Armco | Pagar rel baja |
| Bloom | Efek cahaya terang yang menyebar di layar |
| Draw call | Satu perintah gambar ke GPU. Makin sedikit makin baik |
| Emissive | Warna yang tetap terlihat tanpa disinari |
| FOV | Lebar pandangan kamera, dalam derajat |
| Frame lintasan | Satu dari 420 titik di sepanjang jalan. Berbeda dengan bingkai gambar |
| Geometry | Bentuk: kumpulan titik dan segitiga |
| Instancing | Menggambar banyak benda sama dengan satu draw call |
| Kerb | Pembatas merah putih di tepi tikungan |
| Material | Cara permukaan menerima cahaya |
| Mesh | Geometry ditambah material |
| p95, p99 | 95 atau 99 persen bingkai lebih cepat dari angka ini |
| Prosedural | Dibuat oleh kode, bukan dari berkas gambar atau model |
| Run-off | Area aman di luar tikungan |
| Shader (GLSL) | Program kecil yang jalan di GPU untuk setiap piksel |
| Telemetri | Data posisi dan kecepatan mobil yang asli |
| Uniform | Angka yang dikirim dari TypeScript ke shader |
| UV | Koordinat tekstur di permukaan |
| Venue | Tempat buatan sendiri untuk satu sirkuit |
| Z-fighting | Dua permukaan berebut tampil sehingga berkedip |

---

## 23. Acuan

Kamu tidak perlu membukanya untuk memakai panduan ini. Buka hanya untuk membandingkan **tampilan**.

| Acuan | Dipakai untuk |
| --- | --- |
| [Monaco Opus](https://gptaiacademy.com/experiments/monaco-grand-prix-opus/) | Target siang: jalan kota yang rapat, pagar, terowongan |
| [Monaco Astra](https://gptaiacademy.com/experiments/monaco-grand-prix/) | Pembanding kedua untuk siang |
| [Formula 1 Simulator](https://f1.danieletortora.com/) | Sudut kamera dan pinggir jalan |
| [Vegas GP 2026 Replay](https://vegas-gp-2026-replay.vercel.app/) | Target malam: lampu, papan menyala, langit gelap |

Yang diambil dari acuan sudah ditulis di bab 11 sampai 14.
