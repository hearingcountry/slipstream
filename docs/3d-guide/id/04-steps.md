# 04. Langkah demi langkah

[Daftar isi](../README.md) · [← 03-files](03-files.md) · [05-toolbox →](05-toolbox.md)

Contohnya Imola: ada datanya, tetapi belum punya tempat buatan sendiri. Untuk sirkuit lain, ganti `2025/race/7` dan `imola`.

## Langkah 0: buat branch

```sh
git switch main
git pull
git switch -c feat/3d-imola
```

## Langkah 1: riset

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

## Langkah 2: ambil data sirkuit

`pnpm dev` harus jalan. Lalu di terminal lain:

```sh
node scripts/circuit-3d.mjs data 2025/race/7
```

Kamu mendapat tiga hal:

- **Tabel tikungan** di terminal: posisi `x` dan `z`, `progress`, jarak dalam meter, dan arah.
- **`.cache/imola.json`**: data lengkap. Dipakai lagi di langkah 5 dan 9.
- **`.cache/imola-map.svg`**: peta dengan kotak 100 m. Buka di browser.

Baris `circuitId` adalah nama yang dipakai di semua tabel, misalnya `imola`, `marina-bay`, atau `las-vegas`. Folder `.cache` tidak ikut Git.

## Langkah 3: baca petanya

![Peta Imola dengan kotak 100 meter, nomor tikungan, dan nilai progress](../../screenshots/3d-peta.jpg)
*Hitam = jalan, biru = jalur pit, angka merah = progress.*

Bandingkan dengan peta asli, lalu catat letak bangunan penting langsung dalam koordinat peta ini. Kalau perlu, buka SVG-nya di Figma atau Inkscape dan taruh foto udara di bawahnya.

## Langkah 4: isi tabel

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

## Langkah 5: buat berkas venue

```sh
node scripts/circuit-3d.mjs new imola A G J
```

Perintah ini:

1. menyalin [code/venue.ts](../code/venue.ts) menjadi `src/client/lib/nightflight-venue-imola.ts`,
2. mengisi `MAP_CORNERS` dari data langkah 2,
3. memasukkan resep yang kamu sebut (di sini A, G, dan J, lihat [06-recipes](06-recipes.md)),
4. mendaftarkan venue di `nightflight-venues.ts`.

Tanpa huruf resep, kamu mendapat contoh dasarnya saja. Kalau berkasnya sudah ada, perintah ini berhenti dan tidak menimpa apa pun. Resep tambahan sesudah itu ditempel dengan tangan.

Muat ulang halaman. Kamu harus melihat gedung krem di Tikungan 7. Kalau tidak ada, lihat [11-troubleshooting](11-troubleshooting.md).

![Hasil contoh: gedung krem di luar Tikungan 7, dari kamera kejar dan helikopter](../../screenshots/3d-latihan.jpg)
*Hasil contoh di Imola, dilihat dari kamera kejar dan helikopter.*

Buka berkas barunya, lalu pahami hal-hal ini:

- **`beside(u, sisi, jarak)`** adalah fungsi yang paling sering kamu pakai. Hampir semua benda di pinggir jalan dimulai dari sini.
- **`y - 4`** pada bangunan: kaki bangunan masuk 4 m ke tanah. Tanah tidak rata, jadi tanpa ini bangunan bisa melayang.
- **`base: y`** memberi tahu shader di mana lantai dasar, supaya jendela dihitung dari jalan, bukan dari kaki yang terkubur.
- **`settle`** menerima titik tengah **sisi depan**. Titik tengah bangunan berada `D / 2` di belakangnya.
- **`claim`** dipanggil setelah menaruh benda, supaya pohon dan tribun umum tidak menembusnya.
- **`corner(7)`** bisa `undefined`. Nomor tikungan bisa berbeda antar musim, jadi selalu periksa.

## Langkah 6: isi judul berkas

Tulis ciri khas dan sumber dari langkah 1 di komentar paling atas berkas venue. Ini menjadi pegangan orang berikutnya.

## Langkah 7: bentuk tanahnya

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

## Langkah 8: tambahkan isi, dari yang paling penting

Kerjakan dalam urutan ini. Setelah setiap nomor, lihat hasilnya dari helikopter dan kamera kejar.

1. **Ciri khas** nomor 1, lalu 2, lalu 3.
2. **Yang tepat di belakang pagar:** trotoar, rumput, tribun, tenda, orang.
3. **Lapis kedua:** bangunan 10 sampai 60 m dari pagar.
4. **Garis langit:** gedung jauh, bukit, menara. Boleh sederhana.
5. **Pit dan garis start.** Kamera sering berada di sini.
6. **Air, kapal, pohon.**
7. **Lampu** kalau senja atau malam.
8. **Detail kecil**, hanya kalau semua di atas sudah bagus.

Untuk tiap bagian, cari resepnya di [06-recipes](06-recipes.md).

## Langkah 9: periksa

```sh
pnpm typecheck
pnpm check:3d
pnpm exec tsx --tsconfig tsconfig.app.json scripts/check-3d-clearance.ts .cache/imola.json
node scripts/circuit-3d.mjs measure 2025/race/7
```

Perintah ketiga memeriksa **sirkuitmu**. Ini wajib, karena `pnpm check:3d` hanya memeriksa Monaco, Marina Bay, dan Zandvoort. Arti semua hasilnya, dan cara memotret, ada di [12-checks](12-checks.md).
