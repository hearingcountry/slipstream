# DEC-001 · WebGL2, shader, dan AudioWorklet

- Status: Diterima (Accepted)
- Tanggal: tanggal tidak tercatat
- Terkait: [V02](../roadmap/validasi.md) (profil 3D di HP), [S01](../roadmap/03-sirkuit.md) (kualitas Hemat/Seimbang/Tinggi), [F07](../roadmap/01-fondasi.md) (pemulihan WebGL), [riwayat 3D § Keputusan](../PROGRESS-3D.md)
- Keputusan: Renderer 3D memakai WebGL2, shader, dan AudioWorklet. WebGPU dan WASM tidak dipakai.
- Alasan: Belum ada kebutuhan WebGPU atau WASM yang terukur (tercatat di riwayat 3D § Keputusan).
- Konsekuensi: Pengukuran FPS dan waktu GPU di riwayat 3D memakai jalur WebGL2. Jika pengukuran di HP (V02) atau target 60 fps di Monza dan Suzuka menunjukkan kebutuhan yang tidak terpenuhi, keputusan ini perlu ditinjau dengan angka terukur. Pemulihan WebGL (F07) berlaku untuk jalur ini.
- Menggantikan: Tidak ada
