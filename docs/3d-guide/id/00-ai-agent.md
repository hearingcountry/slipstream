# 00. Untuk agen AI

[Daftar isi](../README.md) · [01-start →](01-start.md)

Berkas ini untuk model AI yang mengerjakan sendiri. Isinya ditulis supaya model kecil dan murah juga bisa mengikutinya (GLM, MiniMax, DeepSeek, dan sejenisnya): kartu pendek, perintah pasti, dan jawaban jelas untuk "ini sudah benar atau belum?".

## Prompt untuk ditempel manusia

Isi tiga tempat di antara `< >`.

```
Kamu bekerja di repo Slipstream. Tugas: buat lingkungan 3D untuk <circuitId>, halaman <tahun>/race/<ronde>.
Baca docs/3d-guide/id/00-ai-agent.md sampai habis. Lalu kerjakan kartunya berurutan, satu kartu setiap kali.
Setelah tiap kartu, tunjukkan: perintahnya, 10 baris terakhir hasilnya, dan berkas yang kamu ubah.
Jangan melewati pemeriksaan. Kalau pemeriksaan yang sama gagal dua kali, berhenti dan kirim laporan di akhir berkas itu.
Ciri khas sirkuit ini: <tiga sampai lima hal yang membuat orang mengenalinya, beserta tikungan terdekatnya>
```

## Baca hanya ini

| Kapan | Berkas |
| --- | --- |
| Selalu | Berkas ini, lalu [05-toolbox](05-toolbox.md) |
| Kartunya menyebut sebuah berkas | Berkas itu |
| Pemeriksaan gagal | [11-troubleshooting](11-troubleshooting.md) |

Jangan membaca `nightflight-venue-monaco.ts` atau `nightflight-venue-marina-bay.ts`. Keduanya panjang dan padat, dan tidak dibutuhkan untuk kartu-kartu ini.

## Kamu hanya boleh mengubah berkas ini

| Berkas | Yang boleh |
| --- | --- |
| `src/client/lib/nightflight-venue-<id>.ts` | Semuanya. Ini berkasmu |
| `src/client/lib/nightflight-venues.ts` | Tidak dengan tangan. Skrip yang menambahkan sirkuitmu |
| `src/client/lib/nightflight-scenery.ts` | Hanya baris sirkuitmu di `SCENERY` |
| `src/client/lib/nightflight-light.ts` | Hanya baris sirkuitmu di `RACE_LIGHT` |
| `public/3d/<id>.bin` | Tidak dengan tangan. Perintah `map` dari skrip yang menulisnya |

## Aturan tanpa pengecualian

1. Satu kartu setiap kali. Satu perubahan, lalu periksa, lalu perubahan berikutnya.
2. Jangan mengarang nama fungsi. Pakai yang ada di [05-toolbox](05-toolbox.md) atau di resep. Kalau tidak ada di sana, buka berkas sumbernya dan baca dulu parameternya.
3. Jangan pakai `Math.random()`. Pakai `rand()`.
4. Jangan menambah paket, unduhan, foto, model, atau tekstur. Satu-satunya pengecualian adalah berkas yang ditulis `node scripts/circuit-3d.mjs map <id>`.
5. Jangan menulis nama merek, sponsor, hotel, atau perusahaan asli. Yang boleh di papan: SLIPSTREAM, PIT WALL, NIGHT FLIGHT.
6. Jangan mengubah jalan, kerb, pagar, atau kamera.
7. Jangan mengarang fakta tentang sirkuitnya. Kalau tidak tahu letak sebuah bangunan, tanyakan.
8. Jangan commit, push, merge, atau deploy kecuali diminta manusia.
9. Jangan menulis "hasilnya bagus" kalau kamu tidak bisa melihat gambar. Tulis "belum dilihat".

## Fakta yang sering salah ditebak model

| Salah | Benar |
| --- | --- |
| z mengarah ke utara | **z positif itu selatan**, x positif itu timur, y ke atas |
| Satuannya bebas | Semuanya dalam **meter** |
| Sisi 1 itu kiri | `0` = kiri, `1` = kanan, dilihat dari arah laju |
| `makeBox(w, h, d, x, y, z)`: y adalah kaki | y adalah **titik tengah** balok |
| Bangunan menghadap `outX, outZ` | `outX, outZ` menjauhi jalan. Menghadap jalan berarti `-outX, -outZ` |
| `p.y` dari `beside` adalah tanah | Itu tinggi **jalan**. Tanah adalah `ground(x, z).h` |
| `settle` selalu memberi tempat | Hasilnya `null` kalau tidak ada ruang. Periksa |
| `corner(7)` itu angka | Bisa `undefined`. Periksa |
| `clear(x, z, r)` memeriksa seluruh bangunan | Hanya satu titik dengan jari-jari `r`. Pakai setengah lebar sebagai `r` |
| Panggil `towers.flush(arch)` setelah tiap bangunan | Sekali, paling akhir. Templatnya sudah melakukannya |
| Panggil `buildPeople` atau `buildForest` per benda | Sekali, dengan satu daftar |
| Bagian asli masih bisa dipakai setelah `mergeGeometries` | Sudah dibuang |

## Kartu-kartunya

Ganti `imola` dan `2025/race/7` dengan sirkuitmu.

### Kartu 1: apakah awalnya bersih?

```sh
git status --short
pnpm typecheck
```

- **Benar:** yang pertama tidak mencetak apa pun, yang kedua tidak punya baris `error TS`.
- **Salah:** berhenti dan lapor. Jangan memperbaiki pekerjaan orang lain.

### Kartu 2: baca sirkuitnya

`pnpm dev` harus jalan di terminal lain, atau di latar belakang.

```sh
node scripts/circuit-3d.mjs data 2025/race/7
```

- **Benar:** tabel tikungan, lalu `circuitId: imola` dan `written: .cache/imola.json`.
- **Salah:** ada baris yang diawali `STOP:`. Lakukan yang tertulis di situ.

Simpan tabelnya. Kamu butuh nomor tikungan, `x`, `z`, dan `metres`.

### Kartu 3: ciri khasnya

Isi ini. Tulis hanya yang diberikan manusia, atau yang kamu temukan di sumber yang bisa kamu sebut. Selain itu, tanyakan.

```
1. <apa> dekat tikungan <nomor>, kiri atau kanan, sekitar <meter> di belakang pagar, <lebar> x <dalam> x <tinggi> m, warna <hex>
2. ...
3. ...
Jam start: <siang, senja, atau malam>
Sumber: <nama dan tautan>
```

### Kartu 4: dua tabel

Baca [04-steps, langkah 4](04-steps.md#langkah-4-isi-tabel). Ubah paling banyak satu baris di `SCENERY`. Tambahkan baris di `RACE_LIGHT` hanya untuk senja atau malam.

```sh
pnpm typecheck
```

### Kartu 5: buat venue

```sh
node scripts/circuit-3d.mjs new imola A G J
```

- **Benar:** `written:`, `registered:`, dan `next: pnpm typecheck`.
- **Salah:** `STOP: ... already exists`. Berkasnya sudah ada; lanjut ke kartu 6.

Untuk sirkuit senja atau malam, tambahkan `I`.

**Sirkuitnya di dalam atau di tepi kota?** Biarkan skrip mengambil rumah, jalan, dan pohon aslinya dulu, lalu tambahkan `L`:

```sh
node scripts/circuit-3d.mjs map imola
node scripts/circuit-3d.mjs new imola A G J L
```

- **Benar:** `written: public/3d/imola.bin` dengan jumlah rumah lebih dari 0.
- **Salah:** `STOP: OpenStreetMap did not answer`. Tunggu satu menit, lalu ulangi, paling banyak tiga kali.

Lalu jalankan **tiga pemeriksaan**:

```sh
pnpm typecheck
pnpm exec tsx --tsconfig tsconfig.app.json scripts/check-3d-clearance.ts .cache/imola.json
node scripts/circuit-3d.mjs measure 2025/race/7
```

- **Benar:** tidak ada `error TS`; `3D clearance: ok` dan tidak ada baris `recipe J: no room`; paling banyak 450 draw call, dan mobil tertutup di paling banyak 3 dari 60 titik.

Tulis isi kartu 3 di komentar paling atas berkas venue.

### Kartu 6: satu ciri khas

Kerjakan kartu ini sekali untuk setiap ciri khas di kartu 3, mulai dari yang paling penting.

1. Pilih resepnya:

| Ciri khasnya | Resep |
| --- | --- |
| Bangunan dekat tikungan | [J](../code/recipe-j-corner-building.ts) |
| Bangunan di titik peta yang diketahui | [K](../code/recipe-k-map-building.ts) |
| Kotanya sendiri | [L](../code/recipe-l-real-town.ts), setelah `circuit-3d.mjs map <id>` |
| Deretan bangunan | [C](../code/recipe-c-street.ts) |
| Tribun | [A](../code/recipe-a-stand.ts) |
| Jembatan di atas lintasan | [F](../code/recipe-f-bridge.ts) |
| Barisan pohon | [G](../code/recipe-g-trees.ts) |
| Pelabuhan | [H](../code/recipe-h-harbour.ts), dan `waterDeg` di `SCENERY` |

2. Resepnya sudah ada di berkasmu? Ubah angkanya. Untuk bangunan kedua, salin seluruh blok `{ ... }` milik J atau K.
3. Belum ada? Buka resepnya, lalu tempel bagian-bagiannya seperti di [06-recipes](06-recipes.md#cara-memakai).
4. Ubah hanya angka dan warna di baris bawah `// Change these`, atau yang disebut di tabel resep.
5. Jalankan tiga pemeriksaan dari kartu 5.
6. Kalau muncul `no room` atau `that point is on the road`: ubah `BACK` sebanyak 5, atau pakai sisi lain. Coba paling banyak empat kali, lalu berhenti dan tanya.

### Kartu 7: belakang pagar

Rumput kosong di belakang pagar adalah kekurangan yang paling terlihat. Telusuri lap setiap 500 m. Di tiap bagian harus ada minimal satu dari: tribun (A), trotoar (B), bangunan (C atau J), pohon (G), papan (E). Pakai kolom `metres` untuk letaknya. Jalankan tiga pemeriksaan setelah tiap tambahan.

### Kartu 8: foto

Di PowerShell, hapus `\` dan tulis dalam satu baris.

```sh
node playbook-3d/tools/shot.mjs http://localhost:5173/2025/race/7/3d .cache/photos 1440x810 \
  "h1=scene.setCamera('heli'); await sleep(900); scene.seek(10)" "h2=scene.seek(30)" "h3=scene.seek(50)" "h4=scene.seek(70)" \
  "c1=scene.setCamera('chase'); await sleep(900); scene.seek(10)" "c2=scene.seek(30)" "c3=scene.seek(50)" "c4=scene.seek(70)"
```

- **Benar:** baris terakhirnya `ok`, dan ada delapan gambar di `.cache/photos`.

Kalau kamu bisa melihat gambar, jawab pertanyaan ini untuk setiap gambar. Kalau tidak bisa, berikan gambar dan pertanyaannya ke manusia.

1. Adakah yang melayang, tenggelam di tanah, atau berdiri di dalam benda lain?
2. Adakah area kosong yang luas di belakang pagar?
3. Apakah mobilnya terlihat utuh?
4. Apakah setiap ciri khas dari kartu 3 muncul di minimal satu gambar?
5. Untuk sirkuit malam: apakah jalannya terang dan merata?

Jawaban yang "salah" berarti kartu 6 atau 7 lagi.

### Kartu 9: selesai

```sh
pnpm typecheck
pnpm check:3d
pnpm check:boundaries
pnpm build
git status --short
```

- **Benar:** semuanya lolos, dan `git status` hanya menampilkan berkas yang boleh kamu ubah.
- Cari `console.log` di berkas venue-mu, lalu hapus.
- Telusuri daftar periksa di [13-finish](13-finish.md#daftar-periksa-sebelum-selesai), lalu kirim laporan.

## Kalau pemeriksaan gagal

| Hasil | Lakukan ini |
| --- | --- |
| `error TS2304: Cannot find name 'X'` | Bagian `imports` sebuah resep belum ada di atas berkas |
| `error TS2451: Cannot redeclare block-scoped variable` | Satu resep ada dua kali di berkas. Hapus satu, atau beri `{ }` di sekeliling yang kedua |
| `error TS18048` atau `TS2532: possibly 'undefined'` | Taruh kodenya di dalam `if (nilai !== undefined) { ... }` |
| `error TS2345` atau `TS2322` | Jenis argumennya salah. Baca parameternya di [05-toolbox](05-toolbox.md); jangan menulis `as any` |
| `N spots covered on the road ... at 1883 m` | Ada bendamu di jalan pada jarak itu. Mundurkan 5 m atau hapus |
| `car hidden ... towers` | Bangunannya terlalu tinggi. Kecilkan `HIGH`, atau pakai Resep [D](../code/recipe-d-heli-sight.ts) |
| `draw calls: at most` di atas 450 | Kamu membuat mesh atau material di dalam loop. Pakai `instance` |
| `STOP: ...` | Lakukan yang tertulis di baris itu |

## Berhenti dan tanya kalau

- pemeriksaan yang sama gagal dua kali setelah dua perbaikan berbeda,
- kamu butuh berkas yang tidak ada di daftar di atas,
- ada fakta tentang tempat aslinya yang tidak kamu punya,
- ada yang sudah rusak sebelum kamu mulai.

## Laporan

```
Sirkuit        : <id>, <tahun>/race/<ronde>
Kartu selesai  : 1 2 3 4 5 6 7 8 9
Berkas berubah : ...
Ciri khas      : 1 jadi / 2 jadi / 3 belum, karena ...
typecheck      : ok / galat (baris terakhir)
clearance      : ok / galat (baris terakhir)
measure        : <draw call>, <segitiga>, tertutup <n> dari 60
Gambar         : <lokasi>; sudah saya lihat: ya / tidak
Lemah/ragu     : ...
Pertanyaan     : ...
```
