# Aturan kerja 3D

## 1. Tidak boleh glitch

Periksa dengan bingkai berurutan, bukan satu screenshot. Gambar diam bisa terlihat benar padahal gerakannya rusak.

| Gejala | Penyebab yang biasa | Perbaikan |
|---|---|---|
| Permukaan berkedip atau bergaris di kejauhan | Dua permukaan hampir sejajar berebut kedalaman. `polygonOffset` pada bidang yang sangat luas juga bisa menembus benda lain. | Ubah material aslinya, jangan menumpuk lapisan kedua. Kalau terpaksa menumpuk, buat kecil dan beri jarak nyata. |
| Gerakan tersentak | Posisi dan waktunya dari sumber berbeda, atau datanya berisik | Pilih satu sumber kebenaran (misalnya kecepatan), koreksi pelan memakai sumber lain |
| Kamera tertinggal atau masuk ke bodi | Peredaman diterapkan ke posisi dunia | Redam jarak relatif terhadap objek. Kamera yang menempel di bodi tidak diredam. |
| Benda muncul tiba-tiba | Pergantian tingkat detail tanpa peralihan | Pudarkan di rentang beberapa meter |
| Garis atau pagar berkilau dari jauh | Detail lebih kecil dari satu piksel | Lebar tepi pakai `fwidth()`, pudarkan detail menurut jarak, pakai mipmap |
| Tepi bergerigi pada tekstur topeng | Resolusi topeng terlalu kasar | Sampling halus (B-spline) atau topeng lebih besar |
| Benda melayang | Tidak ada bayangan kontak | Bayangan lembut tepat di bawah benda, terpisah dari bayangan matahari |
| Potongan kecil berserakan | Pagar atau tembok hasil rumus menyisakan potongan pendek | Buang potongan di bawah ±18 m, atau sesuaikan skalanya |
| Dua objek saling menembus | Mulai dari titik yang sama | Geser ke samping saat dekat, tetapi angka yang ditampilkan tetap asli |
| Objek penting di luar gambar | Kamera hanya mengikuti objek utama | Mundurkan kamera saat objek kedua dekat, dengan peralihan halus |

Juga tidak boleh ada: benda di atas jalan, benda setengah terkubur, kamera menembus bangunan, dan error di console.

## 2. Terlihat asli

- Pelajari foto aslinya dulu. Tulis ciri yang membuat orang langsung mengenali tempat itu.
- Jangan mengulang satu "paket" hiasan di semua tempat. Pola yang sama di mana-mana paling cepat terlihat palsu.
- Permukaan bersih terlihat palsu. Beri variasi: tambalan, sambungan, noda, bekas ban, beda warna.
- Data asli tetap asli. Skala, ketinggian, dan arah mengikuti data; hiasan menyesuaikan.
- Tempelkan bangunan ke titik acuan (nomor tikungan, persentase lintasan), bukan koordinat tetap.
- Malam bukan siang yang digelapkan. Matikan cahaya umum, lalu beri cahaya di bawah lampunya. Cek aspal tidak menjadi ungu atau hijau.
- Perbaiki yang paling jelek dulu. Setelah beberapa kali gagal, buang dan buat ulang.
- Tanpa logo atau merek asli. Buat nama sendiri.

## 3. Lancar

- Ukur sebelum dan sesudah, di build produksi, sepanjang adegan, bukan di satu titik.
- **Lihat p95 dan p99, bukan hanya rata-rata.** Rata-rata bisa tetap sementara hentakan naik dua kali lipat.
- Catat GPU yang dipakai. Chrome headless bisa memakai GPU bawaan, bukan GPU utama.
- Jangan mengukur saat proses lain memakai GPU.
- Jangan mengunggah tekstur atau canvas tiap bingkai. Batasi ±10 kali per detik, dan hanya saat terlihat.
- Gabungkan geometri, pakai instancing, dan bagi material. Objek kedua dan seterusnya cukup versi ringan.
- Turunkan resolusi render otomatis saat bingkai melambat.
- Data yang berubah tiap bingkai jangan lewat state React. Hindari `backdrop-filter` di atas canvas.
- WebGL2 dan shader biasanya cukup. Pindah ke WebGPU atau WASM hanya kalau pengukuran menunjukkan perlu.

## 4. Suara

- Jangan memutar loop pendek yang diubah kecepatannya jauh dari aslinya. Hasilnya pecah dan terdengar berulang. Sintesis di AudioWorklet lebih stabil untuk suara mesin.
- Nada mengikuti satu nilai yang sama dengan gambar (misalnya putaran mesin dari kecepatan dan gigi).
- Haluskan perubahan nilai, tetapi jangan sampai terlambat dari gambarnya.
- Ukur puncak, pemotongan sinyal, dan lonjakan antar sampel. Mati dan jeda harus benar-benar hening.
- Pengukuran tidak menggantikan telinga. Katakan kalau belum ada yang mendengarkan.

## 5. Tampilan dan kontrol

- Bawaannya sederhana: satu objek utama. Mode perbandingan dan tampilan ramai adalah pilihan.
- Navigasi projek tetap terlihat di halaman 3D.
- Cek 390x844, 844x390, dan 1440x810. Tidak ada overflow mendatar, dan panel tidak menutupi objek utama.
- Pilihan panjang memakai combobox yang bisa dicari.
- Suara mati saat halaman dibuka.

## 6. Aset

- Hanya CC0 atau atribusi. Catat nama, pembuat, tautan, dan lisensinya saat aset ditambahkan.
- Utamakan yang prosedural. Beri batas ukuran unduhan sejak awal.

## 7. Cara mengerjakan

1. Simpan screenshot "sebelum" dan angka performanya.
2. Buat versi kasar yang jalan dari awal sampai akhir.
3. Amati, perbaiki yang paling jelek, ulangi.
4. Minta kritik dari mata yang baru, tanpa penjelasan darimu.
5. Satu putaran penyempurnaan penuh lagi, lalu ukur ulang. Perbaikan visual bisa menambah hentakan.
6. Uji build produksi, bukan hanya server pengembangan.
7. Perbarui catatan kemajuan.

Pembagian kerja ke subagen aman kalau tiap subagen punya berkasnya sendiri dan worktree sendiri. Bagian bersama dikerjakan lebih dulu.

## 8. Git dan rilis

- Branch, commit kecil, pull request. Merge dan deploy hanya dengan izin pemilik.
- Setelah deploy, uji situs live: halaman utama, API, aset 3D, FPS, dan suara. Catat perintah untuk kembali ke versi sebelumnya.
- Merge PR setelah deploy, supaya deploy berikutnya dari branch utama tidak mengembalikan versi lama.

## 9. Melapor

- Sebut angka beserta kondisinya: perangkat, ukuran layar, build.
- Tulis yang masih lemah dan yang tidak bisa diperiksa. Jangan menyebut "selesai" untuk yang belum diuji.
- Klip yang dirangkai per bingkai bukan bukti FPS.
