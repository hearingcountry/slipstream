# 11. Masalah yang sering muncul

[Daftar isi](../README.md) · [← 10-camera-and-rules](10-camera-and-rules.md) · [12-checks →](12-checks.md)

## Tidak muncul

| Gejala | Kemungkinan penyebab | Perbaikan |
| --- | --- | --- |
| Tidak ada yang berubah | Lupa mendaftar di `nightflight-venues.ts`, atau `circuitId` salah | Bandingkan dengan `circuitId` dari perintah `data` |
| Gedung tidak ada | Lupa `towers.flush(arch)`, atau memanggil `volume` setelah `flush` | Panggil `flush` sekali, paling akhir |
| Satu bangunan tidak ada | `settle` mengembalikan `null`, atau `clear` mengembalikan `false` | Cetak hasilnya dengan `console.log`, lalu hapus lagi |
| Bangunan ada, tetapi tidak terlihat | Berada di luar gambar | Pakai kamera `orbit`, atau hitung detiknya |
| Semua bangunan hilang | Menu Layers mematikan bangunan | Nyalakan lagi |
| Dinding hilang dari satu arah | Urutan titik terbalik, jadi sisi belakang yang terlihat | Balik urutannya. `side: THREE.DoubleSide` hanya untuk benda tipis |

## Letak salah

| Gejala | Kemungkinan penyebab | Perbaikan |
| --- | --- | --- |
| Terbalik utara-selatan | z positif itu selatan | Balik tanda z |
| Membelakangi jalan | Tanda arah terbalik | Pakai `-outX, -outZ` |
| Bergeser di musim lain | Koordinat ditulis mati | Pakai `corner(n)` atau `to(x, z)` |
| Memotong tikungan | Memakai 420 frame | Pakai `densifyCircuit(circuit, 3)` |
| Melayang di lereng | Memakai `p.y`, yaitu tinggi jalan | Pakai `ground(x, z).h` |
| Terkubur | Tinggi tanah berubah jauh di bawah bangunan lebar | Ambil tinggi dari beberapa sudut |
| Pohon menembus bangunan | Lupa `claim`, atau jari-jarinya kurang | `claim` setelah menaruh |

## Gambar rusak

| Gejala | Kemungkinan penyebab | Perbaikan |
| --- | --- | --- |
| Permukaan berkedip atau bergaris | Dua permukaan hampir sejajar | Lukis di material bawahnya |
| Garis tipis berkilau | Lebih kecil dari satu piksel | Pudarkan dengan `fwidth` |
| Dua material terlihat sama | Kunci `surfaceMaterial` sama | Beri kunci unik |
| Layar hitam saat malam | Shader menghasilkan angka rusak | Batasi: `max(x, 1e-4)`, `clamp(...)` |
| Warna gabungan hilang | `mergeGeometries` membuang warna | Pakai `bake` |
| Garis di sambungan jalan dan rumput | Bentuk bahu dan tanah tidak bertemu | Jangan ubah tanah di bawah 30 m |
| Mobil bercahaya malam di sirkuit siang | Material mobil tidak dipulihkan | Lihat `resetCar` di Marina Bay |

## Lambat

| Gejala | Kemungkinan penyebab | Perbaikan |
| --- | --- | --- |
| Draw call melonjak | Mesh atau material dibuat di dalam loop | `instance`, `mergeGeometries` |
| Halaman lama terbuka | `shape` atau `ground` terlalu mahal | Simpan hasil, kurangi panggilan |
| Lambat hanya di malam hari | Terlalu banyak lapisan tembus pandang | Perkecil atau kurangi genangan |

Tabel umum lain ada di [RULES.md](../../../playbook-3d/RULES.md#1-tidak-boleh-glitch).
