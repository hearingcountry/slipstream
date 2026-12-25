# 05. Alat: `VenueKit` dan fungsi lain

[Daftar isi](../README.md) · [← 04-steps](04-steps.md) · [06-recipes →](06-recipes.md)

## `VenueKit`

`build(kit)` menerima semua ini:

| Nama | Isi dan cara pakai |
| --- | --- |
| `circuit` | Data lintasan: `frames`, `corners`, `totalLengthM`, `trackHalfWidthM`, `pitLanePoints`, `tunnel`, `bounds` |
| `sc` | Baris `SCENERY` sirkuit ini |
| `sides` | Pinggir jalan pada 420 frame. Untuk benda di dekat pagar, hitung sendiri dengan frame rapat seperti di contoh |
| `front` | Jarak pagar yang sudah dihaluskan pada frame rapat. Untuk benda panjang yang sejajar jalan |
| `cx`, `cz`, `radius` | Pusat dan jari-jari lintasan |
| `seaY` | Tinggi air: 3 m di bawah titik terendah lintasan |
| `group`, `arch` | Tempat menaruh mesh. Lihat [02-concepts](02-concepts.md#dua-kelompok-benda) |
| `rand()` | Acak 0..1 yang selalu sama untuk sirkuit ini |
| `uTime` | Detik berjalan, untuk shader yang bergerak |
| `ground(x, z)` | `{ h, d }`: tinggi tanah dan jarak ke lintasan |
| `clear(x, z, jarak, jarakPit?)` | `true` kalau titik itu bebas dari pagar, pit, air, dan benda yang sudah di-`claim`. `jarakPit` bawaannya `jarak + 6` |
| `settle(titik, setengahLebar, dalam, jangkauan?)` | Menggeser tapak menjauhi jalan sampai bebas. `null` kalau tidak ada tempat dalam 60 m |
| `claim(x, z, r)` | Menandai lingkaran sebagai terisi |
| `taken(x, z)` | `true` di tanah yang sudah ditandai, di sekitar jalur pit, dan di laut |
| `surface(x, z)` | Tinggi tanah seperti yang digambar. Pakai untuk benda datar di atasnya, misalnya jalan |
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
| `build` | ya | Membuat isi. Mengembalikan `skip` dan `applyAtmosphere`, dan bila perlu `update` (setiap bingkai) dan `planHeli` (helikopter mencari jalannya sendiri melewati rumah tinggi) |
| `load` | tidak | Mengunduh sesuatu sebelum `build` berjalan, misalnya peta |

## Bentuk

| Fungsi | Berkas | Gunanya |
| --- | --- | --- |
| `makeBox(lebar, tinggi, dalam, x, y, z, putarX?)` | scene-builders | Balok. `y` adalah **titik tengah** balok |
| `mergeGeometries([...])` | scene-builders | Menggabungkan. Hanya menyimpan posisi, arah, dan uv. **Bagian aslinya dibuang** |
| `extrudeDualWallProfile(fine, jarak, profil, opsi)` | scene-builders | Menarik irisan di sepanjang lintasan: trotoar, tembok rendah |
| `strut(a, b, tebal)` | boats | Batang dari titik a ke b |
| `bake([[geo, warna], ...])` | boats | Menggabungkan bentuk dengan warna sendiri-sendiri. Pakai material `vertexColors: true` |

## Gedung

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

## Orang

`Person` berisi `x, y, z` (telapak kaki), `look` (arah pandang, `Math.atan2(arahX, arahZ)`), `kind`, dan `sit`.

| `kind` | Untuk |
| --- | --- |
| `fan` | Penonton |
| `marshal` | Petugas lintasan |
| `photographer` | Fotografer |
| `crew` | Kru tim |
| `guest` | Tamu di balkon atau kapal |

Kumpulkan semua orang dalam satu daftar, lalu panggil `buildPeople` sekali. Berapa pun jumlahnya, hanya satu kali gambar. Untuk tribun pakai `buildStandCrowd`.

## Pohon, air, kapal

- `buildForest(titik[], rand, keep)` mengembalikan grup. Masukkan ke `group`. **Panggil sekali saja** dengan semua pohon pilihanmu, karena setiap panggilan membuat gambar pohonnya sendiri.
- `buildWater(cx, cz, seaY, uTime)` membuat air. Sudah otomatis kalau `waterDeg` diisi.
- `buildMarina(kit, seaY, dermaga[], basah, jangkar?)` membuat dermaga dan kapal. Mengembalikan fungsi lampu malam.

## Angka

- `smooth(a, b, v)`: 0 di `a`, 1 di `b`, halus di tengah. `a` boleh lebih besar dari `b`.
- `fbm(x, z)`: acak halus sekitar 0..1. Bagi koordinat dengan ukuran gumpalannya, misalnya `fbm(x / 200, z / 200)`.
- `mulberry(angka)`: dadu sendiri. Pakai untuk bagian besar seperti kota, supaya mengubah bagian lain tidak mengacak kotamu.
