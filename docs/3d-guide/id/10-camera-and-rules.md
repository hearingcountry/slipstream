# 10. Kamera, lakukan, dan jangan

[Daftar isi](../README.md) · [← 09-marina-bay](09-marina-bay.md) · [11-troubleshooting →](11-troubleshooting.md)

## Kamera dan komposisi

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

Angka helikopter ada di satu tempat: `HELI_CAM` di `nightflight-types.ts`. Kamera dan Resep D memakainya bersama. Di kota asli (`planHeli: true`, Monaco dan Baku) angka ini hanya posisi yang paling disukai: di sana helikopter naik sampai 68 m atau pindah sisi kalau ada rumah yang menghalangi. Kalau diubah, batas tinggi gedung ikut berubah, jadi jalankan lagi `measure` ([12-checks](12-checks.md)) di Monaco dan sirkuitmu.


## Lakukan dan jangan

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
