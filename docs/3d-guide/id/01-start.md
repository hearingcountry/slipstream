# 01. Mulai di sini

[Daftar isi](../README.md) · [← 00-ai-agent](00-ai-agent.md) · [02-concepts →](02-concepts.md)

Panduan ini menjelaskan cara membuat sirkuit 3D sekelas **Monaco** (siang) dan **Marina Bay** (malam) di Slipstream, dari nol sampai siap di-merge. Kamu cukup bisa TypeScript dasar. Three.js dan shader dijelaskan seperlunya.

## Jalan tercepat

```sh
node scripts/circuit-3d.mjs data 2025/race/7
node scripts/circuit-3d.mjs new imola A G J
```

Dua perintah ini membuat venue Imola yang langsung jalan, lengkap dengan tribun, pohon, dan satu rumah. Penjelasannya ada di [04-steps](04-steps.md). Siapkan projeknya dulu di bawah.

**Ada kota di sekitar sirkuitnya?** Satu perintah lagi mengambil rumah, jalan, dan pohon aslinya, digambar dengan gaya Monaco:

```sh
node scripts/circuit-3d.mjs map imola
node scripts/circuit-3d.mjs new imola A G J L
```

Baku dibuat dengan cara ini. Lihat [Resep L](06-recipes.md#resep-l-kota-asli).

## Lima belas aturan utama

1. **Lintasan adalah data asli.** Bentuk, panjang, dan ketinggian datang dari telemetri. Jangan pernah menggeser jalan supaya cocok dengan bangunan. Bangunanlah yang menyesuaikan.
2. **Tidak boleh ada benda di jalan** atau di antara jalan dan pagar. `pnpm check:3d` memeriksanya.
3. **Tempelkan benda ke tikungan atau ke peta yang dipaskan**, bukan ke koordinat mati. Koordinat bergeser setiap musim.
4. **Riset dulu, baru koding.** Tulis 3 sampai 5 ciri khas tempat itu. Kerjakan ciri itu lebih dulu.
5. **Satuan selalu meter.** Orang 1,75 m, lantai rumah 3 sampai 3,5 m, pagar 3,65 m. Ukuran yang salah langsung terasa seperti mainan.
6. **Yang dekat jalan paling penting.** Kamera kejar berada 1,7 m di atas jalan. Detail di 0 sampai 30 m dari pagar jauh lebih terlihat daripada gedung yang jauh.
7. **Aspal harus tenang.** Tidak ada garis gelap, retakan, sambungan, atau bekas rem di aspal. Ini permintaan pemilik projek.
8. **Malam bukan siang yang digelapkan.** Lampu harus benar-benar menerangi jalan. Lihat [09-marina-bay](09-marina-bay.md).
9. **Jangan menumpuk dua permukaan yang hampir rata.** Hasilnya berkedip. Ubah material yang di bawahnya.
10. **Gabungkan.** Benda yang sama digambar dengan instancing, benda kecil digabung per material.
11. **Hasil harus sama setiap kali dibuka.** Pakai `rand` dari kit, jangan `Math.random()`.
12. **Hanya nama kita sendiri di papan:** SLIPSTREAM, PIT WALL, NIGHT FLIGHT, dan seterusnya. Tidak ada merek atau logo asli.
13. **Periksa sambil bergerak.** Satu gambar diam bisa menipu.
14. **Jangan bilang "sudah beres" sebelum melihatnya sendiri** dari kamera helikopter dan kamera kejar, sepanjang satu lap.
15. **Jangan mengabaikan acuan.** Kalau pemilik memberi tiga contoh, bandingkan hasilmu dengan ketiganya.

## Hasil seperti apa yang wajar

Game acuan Monaco Opus terlihat sangat nyata karena membawa 327 MB model, tekstur, dan cahaya yang sudah dihitung sebelumnya, dan memakai WebGPU. Kode game itu sendiri hanya sekitar 0,8 MB. Slipstream menggambar hampir semuanya dengan kode, untuk puluhan sirkuit sekaligus. Peta satu kota asli hanya unduhan 0,1 MB. Cuma Monaco yang juga punya tanah hasil ukur dan foto udara, seluruhnya 4,6 MB.

Jadi targetmu: tempatnya langsung dikenali, ukurannya benar, dan gambarnya bersih. Tekstur sehalus foto tidak bisa dicapai hanya dengan mengikuti panduan ini.

## Persiapan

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
| <http://localhost:5173/2025/race/7/3d> | Imola, belum punya tempat buatan sendiri. Kita pakai untuk contoh |

Pola alamatnya `/{tahun}/race/{ronde}/3d`. Halaman 3D butuh telemetri, jadi hanya jalan untuk **2018 ke atas**.

### Yang perlu dibuka berdampingan

1. Halaman 3D sirkuitmu.
2. Halaman 3D Monaco atau Marina Bay sebagai pembanding.
3. DevTools (F12), tab Console. Harus bersih dari error.
