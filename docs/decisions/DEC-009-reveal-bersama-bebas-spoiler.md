# DEC-009 · Satu status Reveal bersama untuk mode bebas spoiler

- Status: Diterima (Accepted). Pemilik boleh membatalkannya
- Tanggal: 2026-12-26
- Terkait: [P06](../roadmap/02-pemula.md) (kriteria P06.1, P06.2), [E07](../roadmap/04-eksplorasi.md), [E03](../roadmap/04-eksplorasi.md), [E05](../roadmap/04-eksplorasi.md)
- Keputusan: Mode bebas spoiler memakai satu daftar ronde yang sudah ditampilkan (`revealedRounds`, kunci `tahun:ronde`) di store `useSlipstreamStore`, tersimpan di perangkat. Reveal di satu tempat membuka ronde itu di semua permukaan. Hasil ronde yang belum ditampilkan (pemenang, podium, urutan finis, klasemen dan total yang memuat ronde itu) disembunyikan atau diganti penanda dengan tombol Reveal. Menyalakan sakelar bebas spoiler lagi mengosongkan daftar. Server tidak pernah menulis hasil di HTML awal.
- Alasan: QA 2026-12-26 menemukan Reveal berstatus lokal per komponen (membuka di header tidak membuka kartu lain) dan banyak permukaan yang masih menampilkan hasil. Satu sumber status adalah syarat agar P06.1 bisa diuji. HTML awal dari Worker tidak bisa membaca preferensi pembaca, jadi satu-satunya cara aman adalah tidak menulis hasil di sana.
- Konsekuensi:
  - **Definisi ronde "baru".** Permukaan per balapan (header, tab Hasil, simulator, kartu pembalap, kartu Strategist, Time Machine) memakai ronde yang sedang dilihat, sama seperti kode P06 sebelumnya (semua ronde, kecuali Time Machine yang hanya menyembunyikan ronde terbaru). Permukaan tingkat musim (spanduk juara, grafik klasemen, matriks hasil, kalender, Constructors, ringkasan karier pembalap, Compare) memakai ronde terakhir yang punya hasil pada musim yang ditampilkan (`latestResultRound`), jadi musim lama juga butuh satu Reveal.
  - **Klasemen "sampai ronde terakhir yang ditampilkan" tidak dihitung.** Bagian yang memuat total diganti penanda (`RevealGate`) sampai ronde itu dibuka. Time Machine tetap bisa memilih ronde sebelumnya.
  - **HTML awal Worker** memuat judul dan meta saja. Spanduk juara dan konstruktor berupa kotak kosong berukuran sama (tanpa nama, angka atau foto). Pembaca yang tidak memakai mode ini kehilangan foto juara di cetak pertama sampai React memuat data (tinggi kotak tetap, jadi tidak ada geser tata letak).
  - Pilihan musim di header tidak menyebut juara, dan titik warna tim pemenang di pemilih ronde disembunyikan, sampai ronde terakhir musim itu dibuka.
  - Kunci reveal disimpan (maksimal 300) di `slipstream-preferences-v2`. Reveal bertahan setelah muat ulang. Ini menggantikan perilaku lama: Reveal hilang saat muat ulang.
  - Belum ditutup: lihat baris P06 di roadmap (Atlas, tab Teams dan Pit stops, telemetri, kartu E07 setelah tebakan dikunci, reveal berdasarkan lap).
- Menggantikan: Tidak ada
