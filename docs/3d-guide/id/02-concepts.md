# 02. Konsep dasar dan kamus

[Daftar isi](../README.md) · [← 01-start](01-start.md) · [03-files →](03-files.md)

## Koordinat

Three.js memakai sumbu **y ke atas**. Semua angka dalam meter.

```
            utara (z negatif)
                 ↑
 barat           |           timur
 (x negatif) ----+----→ (x positif)
                 |
                 ↓
            selatan (z positif)

 y = ketinggian, ke arah langit
```

Hati-hati: **z positif mengarah ke selatan**. Kalau bangunanmu muncul terbalik utara-selatan, tanda z-nya salah.

Titik (0, 0) berada kira-kira di tengah lintasan. Titik terendah lintasan ada di `y = 0`.

Rumus dari telemetri (sudah dikerjakan di `nightflight-track.ts`, kamu tidak perlu menulisnya):

```
x =  (X - pusatX) * 0,1
y =  (Z - Zterendah) * skala
z = -(Y - pusatY) * 0,1
```

## Progress `u`

Posisi di sepanjang lap ditulis sebagai angka 0 sampai 1, biasa disebut `u`.

- `u = 0`: garis start.
- `u = 0.5`: setengah lap.
- `u = 1`: kembali ke garis start, sama dengan 0.

Mengubah meter ke `u`: `u = meter / circuit.totalLengthM`.

## Frame

Lintasan dipotong menjadi 420 titik yang disebut **frame**. Setiap frame (`SplineFrame3D`) berisi:

| Kolom | Arti |
| --- | --- |
| `pos` | Titik tengah jalan `[x, y, z]` |
| `tangent` | Arah mobil melaju, panjang 1 |
| `right` | Arah ke kanan mobil, panjang 1 |
| `up` | Arah ke atas |
| `progress`, `sMeters` | Posisi di lap, sebagai 0..1 dan sebagai meter |
| `curvature` | Kelengkungan. **Positif = belok kiri, negatif = belok kanan** |
| `bank` | Kemiringan tikungan, dalam radian. Kosong kalau datar |

Titik apa pun di samping jalan dihitung begini:

```
titik = pos + right * jarak      // jarak positif = kanan, negatif = kiri
```

Ada tiga tingkat kerapatan:

| Dipakai untuk | Kerapatan |
| --- | --- |
| Medan dan perhitungan umum | 420 frame |
| Pagar dan semua yang berdiri di pinggir jalan | `densifyCircuit(circuit, 3)` |
| Aspal dan bahu jalan | `densifyCircuit(circuit, 6)` |

**Penting:** benda di pinggir jalan harus memakai frame yang sama rapatnya dengan pagar (`densifyCircuit(circuit, 3)`). Kalau memakai 420 frame, benda itu memotong tikungan.

## Sisi jalan

`0` = kiri, `1` = kanan, dilihat dari arah laju mobil. Aturan ini berlaku di semua fungsi.

## Irisan jalan

`computeTrackside(fine, sc.street)` menghitung pinggir jalan untuk setiap frame:

```
 tengah jalan
      |<-- hw -->|                 hw   = setengah lebar jalan (6,75 m; Monaco 5,4 m)
      |==========|~~~~~~~~|####|........ tanah
      |  aspal   | bahu   |pagar|
      |<------- wall ---->|        wall = jarak pagar dari tengah jalan
      |<-------- edge --------->|  edge = tempat bahu bertemu tanah
```

| Kolom | Arti |
| --- | --- |
| `wall[i]` | Jarak pagar dari tengah jalan |
| `edge[i]` | Jarak sampai tanah umum mulai, sedikit di belakang pagar |
| `gap[i]` | 1 = tidak ada pagar di sini, misalnya di jalan masuk pit |
| `runoff[i]` | 0..1, luasnya area aman di luar tikungan |
| `kerb[i]` | Di atas 0,5 berarti ada kerb |
| `pit[i]` | 1 = jalur pit ada di samping |

Jarak pagar dasarnya: `hw + 1,7 m` di sirkuit jalan raya dan `hw + 8,5 m` di sirkuit permanen, lalu ditambah area aman di tikungan.

## Dua kelompok benda

- `group`: selalu terlihat. Untuk tanah, air, dan pohon.
- `arch`: bisa dimatikan pengguna lewat menu Layers. Untuk bangunan, tribun, tiang, dan orang.

Semua yang masuk ke dua kelompok ini dibersihkan otomatis saat halaman ditutup. Tekstur buatan sendiri didaftarkan lewat `keep(...)` supaya ikut dibersihkan.

## Kamus istilah

| Istilah | Arti |
| --- | --- |
| Apex | Titik terdalam sebuah tikungan |
| Armco | Pagar rel baja |
| Bloom | Efek cahaya terang yang menyebar di layar |
| Draw call | Satu perintah gambar ke GPU. Makin sedikit makin baik |
| Emissive | Warna yang tetap terlihat tanpa disinari |
| FOV | Lebar pandangan kamera, dalam derajat |
| Frame lintasan | Satu dari 420 titik di sepanjang jalan. Berbeda dengan bingkai gambar |
| Geometry | Bentuk: kumpulan titik dan segitiga |
| Instancing | Menggambar banyak benda sama dengan satu draw call |
| Kerb | Pembatas merah putih di tepi tikungan |
| Material | Cara permukaan menerima cahaya |
| Mesh | Geometry ditambah material |
| p95, p99 | 95 atau 99 persen bingkai lebih cepat dari angka ini |
| Prosedural | Dibuat oleh kode, bukan dari berkas gambar atau model |
| Run-off | Area aman di luar tikungan |
| Shader (GLSL) | Program kecil yang jalan di GPU untuk setiap piksel |
| Telemetri | Data posisi dan kecepatan mobil yang asli |
| Uniform | Angka yang dikirim dari TypeScript ke shader |
| UV | Koordinat tekstur di permukaan |
| Venue | Tempat buatan sendiri untuk satu sirkuit |
| Z-fighting | Dua permukaan berebut tampil sehingga berkedip |
