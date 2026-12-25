# 2 · F1 untuk pemula

[Roadmap dan aturan kerja](README.md) · [Validasi](validasi.md)

Urutkan informasi dari kejadian, arti, bukti, lalu detail teknis. Pertahankan akses ke mode Pro. Gunakan [prinsip desain](../DESIGN.md) dan [cakupan data](../DATA.md).

| ID | Status | Pekerjaan (kriteria di bawah tabel) | Konteks / bukti |
|---|---|---|---|
| P01 | Lanjutan | **Kamus ketuk** · kriteria P01.1–P01.2 | Perluas [glossary telemetri](../../src/client/lib/telemetry-glossary.ts). Contoh [panduan Sprint F1](https://www.formula1.com/en/latest/article/the-beginners-guide-to-the-f1-sprint.55yJBEiF7vYkZEwSV9lZJ9). |
| P02 | Lanjutan | **Race in 60 Seconds** · kriteria P02.1–P02.3 | Lanjutkan F01 dan F02 dengan [RaceStory](../../src/client/modules/race/components/RaceStory.tsx). |
| P03 | Rencana | **Explain this chart** · kriteria P03.1–P03.2 | Mulai dari satu grafik klasemen, lalu pakai ulang pola Story/Pro. |
| P04 | Lanjutan | **Navigasi Race** · kriteria P04.1–P04.2 | [Daftar tampilan](../../src/client/lib/race-views.ts). Koordinasikan dengan F03. |
| P05 | Lanjutan | **Grafik aksesibel** · kriteria P05.1 | Periksa [EChartBox](../../src/client/components/charts/EChartBox.tsx) bersama P03. |
| P06 | Rencana | **Bebas spoiler** · kriteria P06.1–P06.2 | Mulai dari [season-headline](../../src/shared/season-headline.ts). |
| P07 | Lanjutan | **Identitas pembalap dan tim** · kriteria P07.1–P07.2 | Utamakan beranda dan legenda grafik di HP. |
| P08 | Lanjutan | **Asal dan kepastian data** · kriteria P08.1–P08.2 | Periksa [RaceExplorerPage](../../src/client/modules/race/pages/RaceExplorerPage.tsx) dan sumber per sesi. |
| P09 | Rencana | **Bahasa Indonesia** · kriteria P09.1–P09.3 | Selaraskan istilah dengan P01 dan waktu dengan F09. |

## Kriteria selesai

Kriteria dicentang satu per satu. Centang hanya jika ada bukti tercatat (commit, hasil uji, atau catatan verifikasi). Status tetap di tabel.

- **P01** · Kamus ketuk
  - [ ] P01.1 Menjelaskan P1, pole, DNF, DNS, DSQ, VSC, FP, stint, undercut, delta dan WDC sesuai musim.
  - [ ] P01.2 Bisa dibuka dengan sentuhan dan keyboard.
- **P02** · Race in 60 Seconds
  - [ ] P02.1 Rangkai start, perubahan penting, strategi, finis dan dampak poin.
  - [ ] P02.2 Tautkan ke lap replay jika tersedia.
  - [ ] P02.3 Hilangkan klaim sebab tanpa bukti.
- **P03** · Explain this chart
  - [ ] P03.1 Jelaskan ukuran, cara membaca dan satu temuan berdasarkan data yang terlihat.
  - [ ] P03.2 Tangani data kosong dan filter berubah.
- **P04** · Navigasi Race
  - [ ] P04.1 Uji kelompok Overview, Replay, Strategy, Analysis dan Circuit.
  - [ ] P04.2 Semua tampilan lama tetap dapat ditemukan dan URL lama tetap terbuka.
- **P05** · Grafik aksesibel
  - [ ] P05.1 Sediakan ringkasan teks, angka alternatif, fokus terlihat dan aksi ekspor yang dapat diketuk.
- **P06** · Bebas spoiler
  - [ ] P06.1 Sembunyikan hasil hingga dipilih atau lap tercapai.
  - [ ] P06.2 Uji HTML awal, metadata, pencarian, kartu, klasemen, replay dan muat ulang.
- **P07** · Identitas pembalap dan tim
  - [ ] P07.1 Tampilkan nama sebelum kode pada pengenalan pertama.
  - [ ] P07.2 Jelaskan perbedaan dua kejuaraan dengan aturan musim terkait.
- **P08** · Asal dan kepastian data
  - [ ] P08.1 Bedakan hasil resmi, hitungan, estimasi, simulasi, rekonstruksi dan data kosong.
  - [ ] P08.2 Jelaskan cakupan musim sebelum membuka fitur terbatas.
- **P09** · Bahasa Indonesia
  - [ ] P09.1 Mulai dari alur Season → Race → Story.
  - [ ] P09.2 Simpan pilihan, jaga format angka dan waktu lokal.
  - [ ] P09.3 Uji teks panjang serta fallback Inggris.
