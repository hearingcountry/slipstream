# 2 · F1 untuk pemula

[Roadmap dan aturan kerja](README.md) · [Validasi](validasi.md)

Urutkan informasi dari kejadian, arti, bukti, lalu detail teknis. Pertahankan akses ke mode Pro. Gunakan [prinsip desain](../DESIGN.md) dan [cakupan data](../DATA.md).

| ID | Status | Pekerjaan (kriteria di bawah tabel) | Konteks / bukti |
|---|---|---|---|
| P01 | Verifikasi | **Kamus ketuk** · kriteria P01.1–P01.2 | Perluas [glossary telemetri](../../src/client/lib/telemetry-glossary.ts). Contoh [panduan Sprint F1](https://www.formula1.com/en/latest/article/the-beginners-guide-to-the-f1-sprint.55yJBEiF7vYkZEwSV9lZJ9). · 2026-12-25 · 8633505 · 11 istilah ditambahkan; popover WDC dan DNF diuji browser · 2026-12-25 · feat/explain-terms-empty-states, digabung ke main di 6606e01 (PR #35) · 0b27514 · pemicu Pole (atlas) dan P1 (kecepatan puncak) · belum: VSC dan FP belum punya pemicu di halaman; Stint, Undercut, DSQ dan DNS belum dipasang di halaman; aturan musim kualifikasi dan poin tidak ada di repo, jadi definisi tidak menyebut musim |
| P02 | Verifikasi | **Race in 60 Seconds** · kriteria P02.1–P02.3 | Lanjutkan F01 dan F02 dengan [RaceStory](../../src/client/modules/race/components/RaceStory.tsx). · 2026-12-25 · e69872e · poin dan tautan lap diuji browser · belum: rangkaian start ke finis dan dampak klasemen |
| P03 | Selesai | **Explain this chart** · kriteria P03.1–P03.2 | Mulai dari satu grafik klasemen, lalu pakai ulang pola Story/Pro. · 2026-12-25 · 4999a3e · grafik WDC: Explain dan tabel diuji browser · 2026-12-25 · feat/explain-terms-empty-states · 27084d3 · check:explain (baris kosong, putaran berubah, baris dipersempit) dan QA 1280 px: putaran, tab WCC, ganti musim, musim tanpa data · digabung ke main di 6606e01 (PR #35) · belum: grafik konstruktor belum punya Explain (di luar grafik klasemen yang menjadi cakupan P03) · semua kriteria tercentang dengan bukti tercatat |
| P04 | Selesai | **Navigasi Race** · kriteria P04.1–P04.2 | [Daftar tampilan](../../src/client/lib/race-views.ts). Koordinasikan dengan F03. · 2026-12-25 · def0d72 · 8 tampilan dan URL lama diuji · belum: grup Circuit belum ada di tab bar; overflow horizontal 441/388 px dari baris pemilih sesi (sudah ada sebelum batch); fokus panah belum memilih tab · 2026-12-25 · def0d72, 73d39ec · grup dan tautan Circuit diuji browser · belum: divider tab bar dan fokus keyboard di HP asli · digabung ke main di a9653af (PR #22) · semua kriteria tercentang dengan bukti tercatat |
| P05 | Selesai | **Grafik aksesibel** · kriteria P05.1 | Periksa [EChartBox](../../src/client/components/charts/EChartBox.tsx) bersama P03. · 2026-12-25 · 4999a3e · ringkasan, tabel, fokus, tombol PNG 53×26 px diuji browser · belum: sentuhan asli · digabung ke main di f69555d (PR #21) · semua kriteria tercentang dengan bukti tercatat |
| P06 | Verifikasi | **Bebas spoiler** · kriteria P06.1–P06.2 | Mulai dari [season-headline](../../src/shared/season-headline.ts). · 2026-12-25 · cc9ec75, e1247f1 · pemenang dan podium tersembunyi sampai Reveal; persist di muat ulang (diuji browser) · belum: reveal berdasarkan lap, klasemen dan kalender, HTML awal dan metadata server |
| P07 | Selesai | **Identitas pembalap dan tim** · kriteria P07.1–P07.2 | Utamakan beranda dan legenda grafik di HP. · 2026-12-25 · 01eec4c · kalimat dua kejuaraan dan nama sebelum kode di tabel standings diuji browser · belum: label grafik dan inisial avatar masih kode · 2026-12-25 · 01eec4c, c8ab492 · kalimat dua kejuaraan, nama sebelum kode di standings dan label grafik 1280 px diuji · belum: inisial avatar tanpa foto di HP, label bar race di 390 px tidak diuji (kontrol tersembunyi) · digabung ke main di a9653af (PR #22) · semua kriteria tercentang dengan bukti tercatat |
| P08 | Verifikasi | **Asal dan kepastian data** · kriteria P08.1–P08.2 | Periksa [RaceExplorerPage](../../src/client/modules/race/pages/RaceExplorerPage.tsx) dan sumber per sesi. · 2026-12-25 · b304a39 · label dan komponen diuji skrip; tampil di desktop · belum: badge tidak tampil di HP; Estimated, Simulated, Reconstructed belum dipasang; catatan cakupan belum terlihat saat QA · 2026-12-25 · b304a39, 134aeaa, e1247f1 · badge di HP dan catatan pra-2018 diuji browser · belum: Reconstructed belum dipakai; Official dan Calculated belum diberi label |
| P09 | Verifikasi | **Bahasa Indonesia** · kriteria P09.1–P09.4 | Selaraskan istilah dengan P01 dan waktu dengan F09. · 2026-12-25 · 68e0f48, d084944, 08663b0, e75664c (digabung di 228af81, PR #24) · pilihan bahasa tersimpan, `check:i18n` lulus · 2026-12-25 · 2acf3f3 (PR #29) · alur Season → race → cerita sudah berbahasa Indonesia di 1440 dan 390 px · definisi glosarium musim (10 istilah) kini punya teks Indonesia dan mengikuti bahasa aktif (telemetry-glossary.ts, check-glossary) · Driver of the Day dan kredit foto sudah Indonesia di i18n · 2026-12-26 · cabang feat/p09-id-terms (2208c9b, ffb759b; PR terbuka, belum digabung) · [DEC-006](../decisions/DEC-006-istilah-f1-serapan-bahasa-indonesia.md): Lap, Grid, Pit, VSC, DNF, Safety Car tetap Inggris dengan ketukan glosarium Indonesia (baris "Istilah:" di cerita balapan dan ringkasan balapan terbaru); alasan pensiun dari data dipetakan ke Indonesia (198 nilai F1DB 1950–2026, nilai baru tampil apa adanya); matriks hasil musim, bilah fokus, judul sesi, tooltip segmen mini dan angka desimal sudah Indonesia; `check:i18n` (nilai alasan, nama sesi) dan `check:glossary` lulus; QA Playwright id di 1440 dan 390 px, Season → Race → Cerita, tanpa error halaman dan tanpa overflow · belum: DEC-006 menunggu persetujuan pemilik, terjemahan alasan pensiun belum ditinjau penutur asli, tab race lain, panel Sector Shootout kualifikasi, nama negara dari data dan "Driver of the Day" masih Inggris (P09.4) |

## Kriteria selesai

Kriteria dicentang satu per satu. Centang hanya jika ada bukti tercatat (commit, hasil uji, atau catatan verifikasi). Status tetap di tabel.

- **P01** · Kamus ketuk
  - [ ] P01.1 Menjelaskan P1, pole, DNF, DNS, DSQ, VSC, FP, stint, undercut, delta dan WDC sesuai musim.
  - [x] P01.2 Bisa dibuka dengan sentuhan dan keyboard. Bukti: QA browser 360 px: ketuk, Enter, Escape berfungsi; pemicu 44 px (2026-12-25).
- **P02** · Race in 60 Seconds
  - [ ] P02.1 Rangkai start, perubahan penting, strategi, finis dan dampak poin.
  - [x] P02.2 Tautkan ke lap replay jika tersedia. Bukti: QA browser: tautan Lap 15 membuka Replay pada lap 15 (2026-12-25).
  - [x] P02.3 Hilangkan klaim sebab tanpa bukti. Bukti: audit kata sebab di race-story; tidak ada kalimat sebab tanpa data (2026-12-25).
- **P03** · Explain this chart
  - [x] P03.1 Jelaskan ukuran, cara membaca dan satu temuan berdasarkan data yang terlihat. Bukti: QA browser 390 px: panel Explain dan tabel (2026-12-25).
  - [x] P03.2 Tangani data kosong dan filter berubah. Bukti: check:explain (baris kosong, putaran berubah, baris dipersempit, input tidak diubah); QA browser 1280 px: putaran R24 ke R18 mengubah ringkasan dan temuan, tab WCC tidak menampilkan Explain, ganti musim menutup panel dan menampilkan angka musim baru, musim tanpa progres hanya menampilkan pesan kosong (2026-12-25).
- **P04** · Navigasi Race
  - [x] P04.1 Uji kelompok Overview, Replay, Strategy, Analysis dan Circuit. Bukti: QA browser: tautan Circuit ke /3d, tidak mengubah tab aktif (2026-12-25).
  - [x] P04.2 Semua tampilan lama tetap dapat ditemukan dan URL lama tetap terbuka. Bukti: QA browser: 8 tampilan ada; ?tab=pace dan ?tab=simulator terbuka (2026-12-25).
- **P05** · Grafik aksesibel
  - [x] P05.1 Sediakan ringkasan teks, angka alternatif, fokus terlihat dan aksi ekspor yang dapat diketuk. Bukti: QA browser: ringkasan, tabel, fokus, tombol PNG 53×26 px (2026-12-25).
- **P06** · Bebas spoiler
  - [ ] P06.1 Sembunyikan hasil hingga dipilih atau lap tercapai.
  - [ ] P06.2 Uji HTML awal, metadata, pencarian, kartu, klasemen, replay dan muat ulang.
- **P07** · Identitas pembalap dan tim
  - [x] P07.1 Tampilkan nama sebelum kode pada pengenalan pertama. Bukti: QA browser 1280 px: label bar race dan standings tampil dengan nama lengkap (2026-12-25).
  - [x] P07.2 Jelaskan perbedaan dua kejuaraan dengan aturan musim terkait. Bukti: QA browser: kalimat di kedua kartu kejuaraan (2026-12-25).
- **P08** · Asal dan kepastian data
  - [ ] P08.1 Bedakan hasil resmi, hitungan, estimasi, simulasi, rekonstruksi dan data kosong.
  - [x] P08.2 Jelaskan cakupan musim sebelum membuka fitur terbatas. Bukti: QA browser 390 px: catatan pra-2018 tampil di hero sebelum fitur terbatas (2026-12-25).
- **P09** · Bahasa Indonesia
  - [x] P09.1 Mulai dari alur Season → Race → Story. Bukti: QA browser Playwright, bahasa id, 1440 dan 390 px, Season (4 tab) → Hasil balapan Abu Dhabi 2026 → Cerita balapan (dan Hasil 2010): semua teks Indonesia kecuali istilah serapan yang disengaja (DEC-006), nama tim, sirkuit, negara dan "Driver of the Day"; ketukan Lap, Grid, Pit, VSC, Safety Car, DNF menampilkan penjelasan Indonesia; alasan DNF Indonesia; tanpa error halaman dan tanpa overflow horizontal; tangkapan layar di luar repo (2208c9b, ffb759b, 2026-12-26). Lingkup: tab Hasil sesi Balapan; tab race lain dan sesi Kualifikasi masuk P09.4.
  - [x] P09.2 Simpan pilihan, jaga format angka dan waktu lokal. Bukti: pilihan bahasa disimpan di store (68e0f48); `check:i18n` memastikan angka koma tanpa pemisah ribuan dan tanggal hari-dulu (2026-12-25).
  - [x] P09.3 Uji teks panjang serta fallback Inggris. Bukti: `check:i18n` memastikan kunci id yang hilang jatuh ke Inggris, tab terpanjang 23 karakter (batas 24), dan nama panjang tidak terpotong (e75664c, 2026-12-25).
  - [ ] P09.4 Terjemahkan sisa tab Race (Putar ulang, Radio & kontrol, Strategi, Penyalipan & pit, Simulator, Ritme, Kecepatan & cuaca), panel Qualifying Sector Shootout, nama negara dari data, dan halaman lain. Belum dimulai.
