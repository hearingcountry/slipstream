# 08. Studi kasus siang: Monaco

[Daftar isi](../README.md) · [← 07-materials](07-materials.md) · [09-marina-bay →](09-marina-bay.md)

![Empat gambar Monaco: jalan di pelabuhan, terowongan, alun-alun kasino, dan tribun di tepi dermaga](../../screenshots/3d-monaco.jpg)

Berkas: `nightflight-venue-monaco.ts` dan tiga berkas pendamping.

## Urutan pembuatannya

| No | Bagian | Pelajaran |
| --- | --- | --- |
| 1 | Peta: 19 tikungan dipaskan ke data | Dipaskan dengan putaran, skala, dan geseran. Hasilnya disimpan supaya tidak dihitung ulang |
| 2 | Garis pantai | Sebagian ditulis dari peta, sebagian mengikuti jalan: 17 m dari jalan, 26 m di tempat tribun, 30 m di terowongan |
| 3 | Tanah: `shape` | Jalan, lalu lereng dari 30 sampai 230 m, dermaga setinggi 1,1 m, dasar laut -11 m |
| 4 | Dermaga | Mesh sendiri, karena kotak medan terlalu kasar untuk tepi tajam |
| 5 | Ruang untuk bangunan | Menghitung batas tinggi di sepanjang jalur helikopter, untuk mobil dan 15 m jalan di depannya. Sama dengan Resep D |
| 6 | Bangunan terkenal | Dibuat **sebelum** rumah biasa, supaya rumah mengisi sisa tempat |
| 7 | Terowongan dan hotel di atasnya | Lihat di bawah |
| 8 | Pelabuhan, kolam, kapal | Kapal paling banyak menentukan kesan Monaco |
| 9 | Pit, tribun, gereja | |
| 10 | Deretan rumah | Lihat di bawah |
| 11 | Tembok penahan, trotoar, pagar | Menutup celah antara jalan dan lereng |
| 12 | Tenda, pohon, tebing | |
| 13 | Orang | Terakhir, setelah semua lantai ada |

## Kenapa rumahnya terlihat asli

- **Menempel tepat di belakang pagar.** Di tanjakan, dinding rumah hanya 2,4 sampai 2,9 m dari pagar. Jarak sempit ini membuat jalannya terasa seperti lorong.
- **Rapat.** Celah antar rumah 0,5 m. Hanya sebagian kecil diberi gang 7 sampai 13 m.
- **Lebar dan tinggi berbeda-beda.** Lebar 13 sampai 23 m, tinggi 5 sampai 9 lantai.
- **Ukuran lantai benar.** Lantai dasar 4,4 m, lantai atas 3 sampai 3,5 m.
- **Baris dekat punya balkon sungguhan**, tenda toko, dan tanaman. Baris jauh hanya memakai shader.
- **Jendela punya kedalaman.** Shader menghitung ceruk jendela, jadi ada bayangan di tepinya.
- **Atap terisi.** Lift, tangki air, taman kecil. Atap datar kosong membuat kota terlihat seperti maket.
- **Lereng berlapis.** 24 baris rumah mengikuti garis pantai, makin ke atas makin jarang.
- **Dadu sendiri** (`mulberry(1929)`), jadi menambah pohon tidak mengacak kota.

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
