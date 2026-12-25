# 2 · F1 untuk pemula

[Roadmap dan aturan kerja](README.md) · [Validasi](validasi.md)

Urutkan informasi dari kejadian, arti, bukti, lalu detail teknis. Pertahankan akses ke mode Pro. Gunakan [prinsip desain](../DESIGN.md) dan [cakupan data](../DATA.md).

| ID | Status | Pekerjaan (kriteria di bawah tabel) | Konteks / bukti |
|---|---|---|---|
| P01 | Verifikasi | **Kamus ketuk** · kriteria P01.1–P01.2 | Perluas [glossary telemetri](../../src/client/lib/telemetry-glossary.ts). Contoh [panduan Sprint F1](https://www.formula1.com/en/latest/article/the-beginners-guide-to-the-f1-sprint.55yJBEiF7vYkZEwSV9lZJ9). · 2026-12-25 · 8633505 · 11 istilah ditambahkan; popover WDC dan DNF diuji browser · belum: VSC, FP, pole belum dipasang di halaman |
| P02 | Verifikasi | **Race in 60 Seconds** · kriteria P02.1–P02.3 | Lanjutkan F01 dan F02 dengan [RaceStory](../../src/client/modules/race/components/RaceStory.tsx). · 2026-12-25 · e69872e · poin dan tautan lap diuji browser · belum: rangkaian start ke finis dan dampak klasemen |
| P03 | Verifikasi | **Explain this chart** · kriteria P03.1–P03.2 | Mulai dari satu grafik klasemen, lalu pakai ulang pola Story/Pro. · 2026-12-25 · 4999a3e · grafik WDC: Explain dan tabel diuji browser · belum: grafik konstruktor, filter berubah |
| P04 | Verifikasi | **Navigasi Race** · kriteria P04.1–P04.2 | [Daftar tampilan](../../src/client/lib/race-views.ts). Koordinasikan dengan F03. · 2026-12-25 · def0d72 · 8 tampilan dan URL lama diuji · belum: grup Circuit belum ada di tab bar; overflow horizontal 441/388 px dari baris pemilih sesi (sudah ada sebelum batch); fokus panah belum memilih tab |
| P05 | Selesai | **Grafik aksesibel** · kriteria P05.1 | Periksa [EChartBox](../../src/client/components/charts/EChartBox.tsx) bersama P03. · 2026-12-25 · 4999a3e · ringkasan, tabel, fokus, tombol PNG 53×26 px diuji browser · belum: sentuhan asli · digabung ke main di f69555d (PR #21) · semua kriteria tercentang dengan bukti tercatat |
| P06 | Rencana | **Bebas spoiler** · kriteria P06.1–P06.2 | Mulai dari [season-headline](../../src/shared/season-headline.ts). |
| P07 | Verifikasi | **Identitas pembalap dan tim** · kriteria P07.1–P07.2 | Utamakan beranda dan legenda grafik di HP. · 2026-12-25 · 01eec4c · kalimat dua kejuaraan dan nama sebelum kode di tabel standings diuji browser · belum: label grafik dan inisial avatar masih kode |
| P08 | Verifikasi | **Asal dan kepastian data** · kriteria P08.1–P08.2 | Periksa [RaceExplorerPage](../../src/client/modules/race/pages/RaceExplorerPage.tsx) dan sumber per sesi. · 2026-12-25 · b304a39 · label dan komponen diuji skrip; tampil di desktop · belum: badge tidak tampil di HP; Estimated, Simulated, Reconstructed belum dipasang; catatan cakupan belum terlihat saat QA |
| P09 | Rencana | **Bahasa Indonesia** · kriteria P09.1–P09.3 | Selaraskan istilah dengan P01 dan waktu dengan F09. |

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
  - [ ] P03.2 Tangani data kosong dan filter berubah.
- **P04** · Navigasi Race
  - [ ] P04.1 Uji kelompok Overview, Replay, Strategy, Analysis dan Circuit.
  - [x] P04.2 Semua tampilan lama tetap dapat ditemukan dan URL lama tetap terbuka. Bukti: QA browser: 8 tampilan ada; ?tab=pace dan ?tab=simulator terbuka (2026-12-25).
- **P05** · Grafik aksesibel
  - [x] P05.1 Sediakan ringkasan teks, angka alternatif, fokus terlihat dan aksi ekspor yang dapat diketuk. Bukti: QA browser: ringkasan, tabel, fokus, tombol PNG 53×26 px (2026-12-25).
- **P06** · Bebas spoiler
  - [ ] P06.1 Sembunyikan hasil hingga dipilih atau lap tercapai.
  - [ ] P06.2 Uji HTML awal, metadata, pencarian, kartu, klasemen, replay dan muat ulang.
- **P07** · Identitas pembalap dan tim
  - [ ] P07.1 Tampilkan nama sebelum kode pada pengenalan pertama.
  - [x] P07.2 Jelaskan perbedaan dua kejuaraan dengan aturan musim terkait. Bukti: QA browser: kalimat di kedua kartu kejuaraan (2026-12-25).
- **P08** · Asal dan kepastian data
  - [ ] P08.1 Bedakan hasil resmi, hitungan, estimasi, simulasi, rekonstruksi dan data kosong.
  - [ ] P08.2 Jelaskan cakupan musim sebelum membuka fitur terbatas.
- **P09** · Bahasa Indonesia
  - [ ] P09.1 Mulai dari alur Season → Race → Story.
  - [ ] P09.2 Simpan pilihan, jaga format angka dan waktu lokal.
  - [ ] P09.3 Uji teks panjang serta fallback Inggris.
