# 08. Studi kasus siang: Monaco

[Daftar isi](../README.md) · [← 07-materials](07-materials.md) · [09-marina-bay →](09-marina-bay.md)

![Empat gambar Monaco: pelabuhan dengan kapal pesiar, terowongan, alun-alun kasino, dan rumah di samping jalur pit](../../screenshots/3d-monaco.jpg)

Berkas: `nightflight-venue-monaco.ts` dengan `-tunnel`, `-pool`, dan `-mason`, peta `public/3d/monaco.bin`, dan kotanya di `src/client/vendor/riviera/`.

## Dari mana kotanya

Versi pertama memakai rumah karangan, dan hasilnya tidak pernah mirip acuan. Penyebabnya bukan shader. **Game Astra punya peta asli**: 1.500 rumah dekat jalan dan 3.900 di bukit, dengan denah dan tinggi asli, lereng asli, pelabuhan asli. Jadi peta dan kodenya kita ambil alih, dengan izin pembuatnya, dan semua sumbernya dicantumkan.

Pelajarannya: kalau acuan terlihat lebih bagus, tanyakan dulu **data apa** yang dipakainya. Data yang lebih baik mengalahkan gambar yang lebih baik.

## Urutan pembuatannya

| No | Bagian | Pelajaran |
| --- | --- | --- |
| 1 | `load`: peta diunduh sebelum apa pun dibuat | Kalau unduhannya gagal, sirkuitnya tetap jalan, dengan kota umum |
| 2 | Peta dipasang ke lap: putaran, skala, geseran, lalu dorongan kecil di dekat jalan | Setiap musim punya geseran sendiri. Dorongan itu menjaga rumah tetap di belakang pagar |
| 3 | Tanah: `shape` memakai lereng hasil ukur | Di tempat tanah akan menembus jalan, tanahnya diturunkan |
| 4 | Semua yang kita buat sendiri menandai tanahnya | Rumah dari peta menjauhinya |
| 5 | Terowongan dan hotel di atasnya | Lihat di bawah |
| 6 | Pit, tribun, gereja, kolam renang | |
| 7 | Kotanya: rumah, jalan, pohon, kapal pesiar, dan tujuh tempat buatan tangan | Kasino, hotel di tikungan jepit, tikungan terakhir, kota tua, jalan utama, klub kapal, dermaga |
| 8 | Tembok penahan, trotoar, pagar, lampu | Menutup celah antara jalan dan lereng |
| 9 | Tenda besar, semak di lereng kosong | |
| 10 | Orang | Terakhir, setelah semua lantai ada |
| 11 | `planHeli`: jalur helikopter | Menghitung untuk satu lap penuh di mana ia harus naik atau pindah sisi |

Langkah 1, 2, 7, dan 11 sama untuk semua sirkuit: itulah [Resep L](06-recipes.md#resep-l-kota-asli). Hanya tujuh tempat itu, tanah hasil ukur, dan fotonya yang khusus milik Monaco.

## Kenapa rumahnya terlihat asli

- **Berdiri di tempat aslinya**, tepat di belakang pagar. Jarak sempit ini membuat jalannya terasa seperti lorong.
- **Setiap denah berbeda.** Tidak ada deretan kotak yang sama.
- **Detail tergantung jarak.** Sampai 95 m dari jalan: balkon berpagar, tanaman, tenda. Sampai 375 m: lis dan tepi atap. Lebih jauh: hanya jendela dari gambar.
- **Ukuran lantai benar**, sekitar 3,2 m.
- **Sudutnya menyambung.** Balkon berbelok di sudut rumah, tidak berhenti di sana.
- **Atap terisi.** Rumah lift, antena, teras. Atap datar kosong membuat kota terlihat seperti maket.
- **Matahari menerangi sisi yang kamu lihat.** `sunTurn` di `SCENERY` memutar langit. Monaco memakai 73 derajat; sebelumnya semua dinding di pelabuhan berada di sisi teduh.
- **Draw call sedikit.** Rumah digabung per kotak 440 m, pohon per kotak 230 m. Kotak lebih besar menghemat draw call, tetapi menggambar lebih banyak segitiga.

## Terowongan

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

## Cahaya siang

- Matahari di `SUN_DIR.daylight`. Semua bayangan buatan harus searah dengannya.
- Bloom mati di siang hari.
- Bayangan dari peta bayangan 2048 piksel yang mengikuti mobil. Jadi bayangan gedung jauh tidak tajam, dan itu wajar.
- Beri dinding sedikit cahaya pantulan dari jalan. Tanpa itu sisi teduh terlalu hitam.
