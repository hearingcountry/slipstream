# DEC-007 · Waktu lap memakai koma desimal di antarmuka Indonesia

- Status: Diterima (Accepted). Pemilik boleh membatalkannya
- Tanggal: 2026-12-26
- Terkait: [P09](../roadmap/02-pemula.md) (kriteria P09.2 dan P09.4), [F09](../roadmap/01-fondasi.md) (jam lokal), [DEC-006](DEC-006-istilah-f1-serapan-bahasa-indonesia.md)
- Keputusan: Di tab Race, waktu lap dan selisih waktu ditulis dengan koma desimal saat bahasa Indonesia aktif ("1:27,335", "+0,512s", "22,01s"). Bahasa Inggris tetap memakai titik. Pemisah ribuan tidak dipakai.
- Alasan: P09.2 sudah menetapkan angka dengan koma tanpa pemisah ribuan, dan cerita balapan sudah menulis "selisih 1,672s". Tabel hasil dengan titik ("1:27.335") di layar yang sama tampak tidak konsisten. F09 hanya mengatur jam lokal dan UTC, bukan angka desimal, jadi tidak bertentangan. Jam dinding (13.00 UTC) dan stopwatch lap tidak sama: jam dinding tidak berubah.
- Konsekuensi: `formatLapTime`, `formatMillisLap` dan `formatDelta` di `src/client/lib/utils.ts` menerima locale (bawaan Inggris, jadi pemanggil lama tidak berubah). `localizeTimeText` mengganti titik pada teks waktu dari data (waktu pemenang, selisih, Q1–Q3, lap tercepat). Tabel hasil, Sector Shootout, Ritme, Simulator, Pit stop, Cuaca dan Kecepatan memakainya. Lab telemetri, Atlas, Bandingkan dan HUD 3D memakai aturan yang sama sejak P09.5 (termasuk jam lap HUD dan angka desimal lain lewat `formatNumber`). `check:i18n` menguji bentuknya. Bila pemilik lebih suka titik di semua waktu lap (seperti grafik siaran), ubah `localizeTimeText` dan `formatLapTime` agar mengabaikan locale.
- Menggantikan: Tidak ada
