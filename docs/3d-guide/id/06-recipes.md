# 06. Resep siap tempel

[Daftar isi](../README.md) · [← 05-toolbox](05-toolbox.md) · [07-materials →](07-materials.md)

Setiap resep adalah satu berkas kode di folder [code](../code). Semua sudah diuji bersama contohnya.

## Cara memakai

**Venue belum ada:** sebut hurufnya saat membuat.

```sh
node scripts/circuit-3d.mjs new imola A B J
```

**Venue sudah ada:** buka berkas resepnya. Isinya dibagi oleh baris bertanda `// ---`:

| Tanda | Tempel di |
| --- | --- |
| `imports` | Paling atas berkas venue, bersama impor lain |
| `inside` | Di dalam `build()`, tepat di atas baris `// RECIPES GO HERE` |
| `outside` | Paling bawah berkas, setelah kurung tutup `build()` |

**L ditempel di bawah semua resep lain**, karena kotanya mengisi tempat yang masih kosong. Perintah `new` sudah mengaturnya sendiri.

Setelah menempel, jalankan `pnpm typecheck`. Lalu **ubah angkanya**: letak di contoh cocok untuk Imola.

## Daftar resep

| Resep | Hasil | Yang diubah |
| --- | --- | --- |
| [A](../code/recipe-a-stand.ts) | Tribun terbuka penuh penonton | Daftar meter di baris terakhir, dan sisi (0 kiri, 1 kanan) |
| [B](../code/recipe-b-pavement.ts) | Trotoar berubin di belakang pagar | `progress > 0.36` dan `< 0.44`, sisi, warna di `col` |
| [C](../code/recipe-c-street.ts) | Deretan gedung sepanjang jalan | `0.46` dan `0.52`, jarak `10`, tinggi `14 + rand() * 18` |
| [D](../code/recipe-d-heli-sight.ts) | Gedung tinggi yang tidak menutupi mobil dari helikopter | `0.56` dan `0.6`, atau pakai `sight(x, z, r)` di bangunanmu sendiri |
| [E](../code/recipe-e-boards.ts) | Papan sendiri di tiang | Daftar meter, ukuran |
| [F](../code/recipe-f-bridge.ts) | Jembatan di atas jalan | `u = 0.66` |
| [G](../code/recipe-g-trees.ts) | Barisan pohon pilihan | `0.24` dan `0.3`, jenis, tinggi |
| [H](../code/recipe-h-harbour.ts) | Dermaga dan kapal. Butuh `waterDeg` di `SCENERY` | Jumlah dan panjang dermaga |
| [I](../code/recipe-i-night.ts) | Cahaya malam sederhana. Hanya untuk `"dusk"` atau `"midnight"` | `0.16` dan `0.9` |
| [J](../code/recipe-j-corner-building.ts) | Satu rumah di dekat tikungan | Baris konstanta di atas |
| [K](../code/recipe-k-map-building.ts) | Satu bangunan di titik peta, menghadap lintasan | Baris konstanta di atas |
| [L](../code/recipe-l-real-town.ts) | Kota asli: rumah berbalkon, jalan, pohon. Jalankan `circuit-3d.mjs map <id>` dulu | Hanya id sirkuitnya |

Resep J dan K boleh ditempel berkali-kali. Yang lain cukup sekali, karena nama variabelnya akan bentrok.

## Catatan per resep

**A, tribun.** Jangan taruh di sisi pit, kecuali garasi umum dimatikan dengan `skip: ["pit"]`. Kalau semua tribun kamu buat sendiri, tambahkan `"stands"` ke `skip`. Satu tribun 14 baris berisi sekitar 550 orang, atau sekitar 1.100 segitiga.

**B, trotoar.** Cara membaca profil: titik pertama 0,7 m di belakang pagar dan 0,6 m di bawah jalan, naik ke 14 cm, mendatar sampai 4,6 m, lalu turun ke tanah. Teknik yang sama dipakai untuk tembok rendah, parit, dan pembatas.

**C, deretan gedung.** Untuk kota yang meyakinkan, buat 2 sampai 3 baris: baris depan rendah dan rapat, baris belakang lebih tinggi. Kota rapat tidak boleh punya celah besar yang memperlihatkan tanah kosong.

**D, batas tinggi.** Kamera bawaan adalah helikopter, 36 m di belakang dan 25 m di atas mobil. `sight(x, z, r)` memberi ketinggian maksimum di titik itu, supaya mobil dan 15 m jalan di depannya tetap terlihat. `Infinity` berarti tidak ada batas.

**E, papan.** Satu papan berbentuk 4:1. Supaya tulisan tidak gepeng, `lebar ÷ tinggi` harus sekitar `4 × count`. Papan di pagar sudah otomatis. Resep ini untuk gedung, jembatan, dan tribun.

**F, jembatan.** Tidak boleh ada apa pun di antara 0,07 dan 4,6 m di atas jalan. Kakinya harus di luar pagar kedua sisi.

**G, pohon.** `open: true` untuk pohon yang berdiri sendiri: cabangnya sampai ke bawah. Hutan biasa tidak perlu resep ini, cukup atur `trees` dan `treeCount`.

**H, dermaga.** Kalau tidak ada yang muncul, airnya lebih jauh dari 160 m. Besarkan angkanya, atau tulis posisi dermaga dari peta dengan `to(x, z)`.

**I, malam.** Kalau jalan terlihat seperti susu cokelat, turunkan `0.16`. Kalau pagar dan tribun terlalu gelap, naikkan `0.9`. Penjelasannya di [09-marina-bay](09-marina-bay.md).

**J dan K, bangunan.** Kalau tidak ada tempat, cek jalan bersih mencetak pesan `recipe J: no room there` atau `recipe K: that point is ...`. Setelah bangunannya berdiri, hapus bagian `else console.log(...)`.

## Resep L: kota asli

Dengan resep ini sebuah sirkuit mendapat gaya Monaco tanpa menggambar rumah satu per satu.

```sh
node scripts/circuit-3d.mjs map imola
node scripts/circuit-3d.mjs new imola A G J L
```

Perintah pertama mengunduh semua rumah, jalan, dan pohon di sekitar sirkuit dari OpenStreetMap, lalu menulis `public/3d/imola.bin`, sekitar 0,1 MB. Perintah kedua membuat venue-nya. Kalau venue-nya sudah ada, tempel resepnya.

**Yang kamu dapat**

- Setiap rumah berdiri di tempat aslinya, dengan bentuk denah aslinya. Sampai 380 m dari jalan, rumahnya punya jendela, balkon, tenda, dan orang. Sampai 900 m berupa rumah polos.
- Peta dipasang ke lap yang sedang dibuka, untuk setiap musim. Rumah dekat jalan ikut bergeser dan tetap di belakang pagar.
- Rumah, jalan, dan pohon menjauhi semua yang kamu tandai dengan `claim`. Jadi buat bangunan khasmu lebih dulu.
- Helikopter naik atau pindah sisi kalau ada rumah yang akan menutupi mobil. Resep D tidak perlu untuk rumah-rumah ini.
- Tulisan "© OpenStreetMap contributors" muncul di bawah layar. **Tulisan ini harus tetap ada.** Lisensinya meminta itu.

**Yang tidak diketahui peta**

| Yang kurang | Yang harus dilakukan |
| --- | --- |
| Tinggi rumah yang belum dipetakan siapa pun. Skrip menebak 1 sampai 6 lantai dari jenis dan ukuran rumah, dan mencetak jumlahnya | Buat sendiri yang penting dengan J atau K. Tandai dengan `claim`, maka rumah peta di tempat itu tidak muncul |
| Bangunan terkenal: menara di peta hanya berupa kotak | Sama: bangunan khas lebih dulu, dengan J, K, atau kodemu sendiri |
| Gaya negara lain. Semua rumah berplester dan berbalkon seperti Riviera, dan yang lebih dari sembilan lantai bergaya modern | Cocok untuk Eropa dan pusat kota tua. Untuk menara kaca pakai `createTowers`, seperti di Marina Bay |
| Bukit | Pakai `shape`. Rumah, jalan, dan pohon mengikuti tanahnya |
| Air | `waterDeg` di `SCENERY`, dan Resep H untuk kapal |
| Tata letak lama. Garis sirkuitnya adalah yang sekarang | Lihat juga satu musim lama. Di tempat jalannya dulu berbeda, rumah digeser atau tidak dibuat |

**Memperbarui peta.** Jalankan `map` lagi. Rumahnya bisa berubah, karena OpenStreetMap terus diperbaiki orang. Jangan menjalankannya untuk Monaco: peta itu juga berisi tanah hasil ukur dan foto, dan skrip akan menolak.

**Sirkuit mana?** Sirkuit jalan raya paling banyak mendapat manfaat. Di sirkuit taman, kotanya hanya terlihat di cakrawala dan dekat pintu masuk.
