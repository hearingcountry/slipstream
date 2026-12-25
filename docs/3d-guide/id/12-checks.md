# 12. Performa dan cara memeriksa

[Daftar isi](../README.md) · [← 11-troubleshooting](11-troubleshooting.md) · [13-finish →](13-finish.md)

## Perintah

| Perintah | Yang diperiksa | Hasil yang benar |
| --- | --- | --- |
| `pnpm typecheck` | Tipe TypeScript | Tidak ada baris `error TS` |
| `pnpm check:3d` | Jalan bersih di tiga sirkuit, suara, gerak mobil, duel | Empat baris `ok` |
| `pnpm exec tsx --tsconfig tsconfig.app.json scripts/check-3d-clearance.ts .cache/<nama>.json` | Jalan bersih di **sirkuitmu** | `3D clearance: ok` |
| `node scripts/circuit-3d.mjs measure <tahun>/race/<ronde>` | Draw call, segitiga, mobil yang tertutup | Lihat di bawah |
| `pnpm check:boundaries` | Batas antar modul | Tidak ada galat |
| `pnpm build` | Bisa dibangun untuk rilis | Selesai tanpa galat |

`circuit-3d.mjs` dan alat foto membutuhkan `pnpm dev` yang sedang jalan. Kalau portnya bukan 5173, pakai `BASE=http://localhost:5215 node scripts/circuit-3d.mjs ...`.

### Membaca cek jalan bersih

```
imola: 420 frames, 19 spots covered on the road, 0 beside it
   CircuitArchitectureProps towers #ffffff BufferGeometry: road 19, beside 0, up to 3.14 m at 1883 m (38.7%), 0.8 m from the middle
```

Artinya: gedung dari `createTowers` menutupi jalan di meter 1883, setinggi 3,14 m, 0,8 m dari tengah jalan. Jauhkan gedung itu.

Pemeriksa ini melewatkan benda tembus pandang yang tidak menulis kedalaman. Jadi genangan cahaya tidak dihitung, dan kaca tembus pandang juga tidak. Periksa kaca dengan mata.

### Membaca `measure`

```
draw calls: at most 364 (limit 450)
triangles: at most 0.73 million (aim for 1.2)
car hidden from the helicopter: 0 of 60 moments
```

Skrip melihat 60 titik sepanjang lap dari helikopter dan kamera kejar. Satu sampai tiga titik yang tertutup biasanya tiang lampu, dan itu wajar. Kalau penyebabnya `towers` atau lebih dari tiga titik, rendahkan gedungnya atau pakai Resep D.

## Batas performa

| Ukuran | Batas |
| --- | --- |
| Draw call per bingkai | sekitar 350, jangan lewat 450 |
| Segitiga per bingkai | sekitar 1,2 juta |
| Tambahan untuk satu area baru | paling banyak 40 draw call dan 250 ribu segitiga |
| Unduhan baru | paling banyak 100 KB per area. Usahakan 0, karena semuanya prosedural |
| Waktu bingkai | p95 di bawah 17 ms |

Angka kita sendiri dari `measure`, 25 Desember 2026:

| Sirkuit | Draw call tertinggi | Segitiga tertinggi |
| --- | --- | --- |
| Imola dengan Resep A sampai I | 364 | 0,73 juta |
| Monaco | 341 | 1,41 juta |
| Marina Bay | 372 | 1,61 juta |

Monaco dan Marina Bay melewati 1,2 juta segitiga di beberapa titik. Itu batas atas, bukan target. FPS keduanya sekitar 80 (p95 16,9 ms, p99 33,5 ms) di server pengembangan, Chrome headless, canvas 1192x810, GPU bawaan AMD. Pengguna dengan GPU lebih lemah dibantu penurunan mutu otomatis.

## Cara menghemat

1. **Instancing** untuk benda yang sama: tiang, tenda, kursi.
2. **Gabungkan** benda kecil yang memakai material sama, per blok 300 sampai 450 m. Jangan digabung satu lap penuh, karena blok di luar layar tidak bisa dilewati.
3. **Matikan bayangan** untuk benda kecil, lampu, dan benda jauh.
4. **Kurangi detail di kejauhan.** Lebih dari 150 m cukup kotak dengan shader.
5. **Shader lebih murah dari segitiga** untuk jendela, ubin, dan sambungan.
6. **Jangan membuat objek baru tiap bingkai.**

## Foto dan FPS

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

## Periksa dengan mata

1. Putar satu lap penuh dari **helikopter**. Lihat atap, celah kosong, dan mobil yang tertutup bangunan.
2. Putar satu lap penuh dari **kamera kejar**. Lihat benda yang muncul tiba-tiba, kedipan, dan pagar yang ditembus.
3. Hentikan di 5 titik, lalu bandingkan dengan foto asli.
4. Buka musim lain di sirkuit yang sama. Benda harus tetap di tempatnya.
5. Buka di ukuran HP (390x844).
6. Tekan Jeda dan Putar beberapa kali. Pindah ke sirkuit lain lalu kembali.
7. Console harus bersih.
