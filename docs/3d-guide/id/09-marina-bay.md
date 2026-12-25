# 09. Studi kasus malam: Marina Bay

[Daftar isi](../README.md) · [← 08-monaco](08-monaco.md) · [10-camera-and-rules →](10-camera-and-rules.md)

![Empat gambar Marina Bay: deretan lampu, roda pengamatan, jalan kota, dan jembatan di malam hari](../../screenshots/3d-singapura.jpg)

Berkas: `nightflight-venue-marina-bay.ts`, `-landmarks`, dan `-lights`.

## Tiga tingkat cahaya malam

![Tiga gambar malam: tanpa cahaya jalan, cahaya sederhana, dan peta cahaya Marina Bay](../../screenshots/3d-malam.jpg)
*Kiri: hanya kepala lampu yang menyala. Tengah: Resep I. Kanan: peta cahaya Marina Bay.*

| Tingkat | Cara | Hasil | Contoh |
| --- | --- | --- | --- |
| 0 | Hanya mengganti ke `"midnight"` | Jalan hampir hitam. **Tidak boleh dirilis** | |
| 1 | Resep I: genangan cahaya dan cahaya pengisi | Cukup baik dan murah. Mobil masih agak gelap | Lusail |
| 2 | Peta cahaya | Jalan, pagar, orang, dan mobil disinari lampu yang sama | Marina Bay |

Mulai dari tingkat 1. Naik ke tingkat 2 hanya kalau sirkuitnya memang jadi unggulan.

Kenapa tidak memakai lampu Three.js biasa? Marina Bay punya lebih dari seribu lampu. Setiap `SpotLight` dihitung untuk setiap piksel, jadi sepuluh saja sudah berat.

## Cara kerja peta cahaya

Semua ada di `nightflight-venue-marina-bay-lights.ts`:

1. **Tiang dan rangka.** Rangka baja setinggi 10 m mengikuti lap di satu sisi. Lampu tiap 4 m, tiang tiap sekitar 32 m (`buildRig`).
2. **Dibakar sekali.** `bakeField` menghitung cahaya semua lampu ke gambar dari atas, 2 m per piksel. Isinya: terang, tinggi jalan, dan jarak ke deretan lampu.
3. **Dibaca semua material.** `floodLit` menyisipkan beberapa baris ke setiap material standar di dekat lintasan, termasuk mobil. Karena itu semuanya berada dalam cahaya yang sama.
4. **Cahaya umum dikecilkan** menjadi 0,3 di dekat jalan, dan 0,55 untuk mobil supaya bentuknya tetap terbaca.
5. **Bayangan.** Saat malam hanya mobil yang membuat bayangan. Bayangan lembut di bawah mobil dihitung di shader.
6. **Dikembalikan saat ditutup.** Mobil dipakai ulang di sirkuit lain, jadi materialnya harus dipulihkan. Kalau tidak, mobil di sirkuit siang ikut bercahaya malam.

Kalau sirkuit malam kedua ingin memakai tingkat 2, jangan menyalin berkas itu. Pindahkan `bakeField` dan `floodLit` ke berkas bersama, lalu pakai dari dua tempat.

## Yang membuat malam terlihat asli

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

## Tanah kota

Marina Bay tidak memakai tanah umum. Satu mesh dengan gambar 2048 piksel menggantikannya. Warna merah berarti rumput, hijau berarti trotoar dan jalan, biru berarti jarak di belakang pagar. Gambarnya dibaca dengan sampling halus (B-spline), karena sampling biasa memperlihatkan tepi bergerigi.

## Mengisi belakang pagar

Fungsi `lot(meter, sisi, panjang, jarak, dalam)` mengambil satu petak kosong di belakang pagar, atau `null` kalau sudah terisi. Setiap jenis benda mencoba mengambil petak di meter `s`, lalu mengembalikan panjang yang dipakai. Dengan cara ini tenda, truk, tribun, dan taman berbaris rapi tanpa saling menembus. Pola ini bagus untuk ditiru di sirkuit kota mana pun.
