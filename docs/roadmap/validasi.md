# Pengujian dan arsitektur

[Roadmap dan aturan kerja](README.md)

| ID | Status | Pekerjaan (kriteria di bawah tabel) | Konteks / bukti |
|---|---|---|---|
| V01 | Verifikasi | **Performa dan aksesibilitas halaman** · kriteria V01.1–V01.2 | Lab 60 sel (10 rute × 6 perangkat), 2026-12-25 · [bukti](bukti/v01-2026-12-25.md) · overflow horizontal di 320/360 px, CLS tinggi di constructors dan telemetry, LCP race tidak stabil antar jalan · ukur ulang 2026-12-25 · [bukti ulang](bukti/v01-ulang-2026-12-25.md): 16 sel overflow dan 13 sel melewati ambang, sama seperti awal karena PR #26 (b5e584b) belum ada di produksi · PR #26 (digabung di b5e584b) ada di produksi sejak deploy 2026-12-26 aaa14590, ukur ulang produksi belum dijalankan · **2026-12-27** uji ulang lokal dengan `BASE=http://localhost:5173 OUT=.cache/perf-audit-2026-12-27.json node scripts/perf-audit.mjs` (Chrome terpasang lewat `CHROME_PATH`) terhadap `pnpm dev` dari main fa099d9. Mesin Windows. Desktop tanpa throttling, lima ukuran HP dengan CPU 4× dan 1,6 Mbps/150 ms seperti skrip. 10 rute × 6 perangkat = 60 sel, 0 gagal dimuat, 0 error halaman, 0 sel overflow horizontal. 13 sel melewati ambang: 6 di 1440 px (CLS 0,191–0,562 di lima sel; LCP 3.152 ms di `/atlas`) dan 7 di HP (LCP 88–91 s, CLS 0,158–0,817). **43 dari 60 sel tidak punya LCP tercatat**, hampir semua HP, karena halaman belum selesai dimuat dalam sekitar 60 detik dengan bundel dev 10–13 MB. Jadi LCP HP tidak terukur dan bukti overflow HP lemah. Angka dev bukan produksi dan tidak dibandingkan dengan angka produksi 2025-12-25. Centang V01.1 dan V01.2 tidak berubah. · belum: verifikasi produksi setelah deploy main (PR #26), LCP HP dari build produksi, median beberapa jalan, data lapangan, INP, penyebab CLS di 1440 px dan di constructors, telemetry, serta kalender, HP fisik. |
| V02 | Periksa | **Profil 3D di HP fisik** · kriteria V02.1 | Angka desktop di [log teknis](../PROGRESS-3D.md) tidak mewakili HP. |
| V03 | Rencana | **Uji tugas pemula** · kriteria V03.1–V03.2 | Status target: **Usulan**, perlu validasi dengan uji pengguna. Angka di bawah disetujui pemilik tanpa perubahan (25 Desember 2026) dan belum diuji dengan pengguna. |
| V04 | Verifikasi | **Pemisahan modul besar** · kriteria V04.1–V04.2 | Ikuti [arsitektur](../ARCHITECTURE.md). Hindari refactor massal. 2026-12-26 · cabang `refactor/v04-split`, digabung ke main di a42923c (PR #51) · Deploy: 2026-12-26 aaa14590 · putaran 1: ChampionshipProgression 2.511 → 2.076 baris (+ lib 176, komponen 292), TelemetryLabPage 2.334 → 2.233 (+ lib 117) · `check:progression`, `check:telemetry-session`, typecheck, boundaries, i18n, build lulus · cek browser sebelum/sesudah, teks identik · [bukti](bukti/v04-2026-12-26.md) · belum: RaceReplayConsole, NightFlightCanvas, openapi, empat pembangun opsi ECharts, Safari/HP. |
| V05 | Verifikasi | **Aksesibilitas WCAG 2.2 AA** · kriteria V05.1–V05.5 | Dari tinjauan desain 2026-12-29 (skill comprehensive-design-review) pada /2026 dan /2026/race/6 produksi. Cabang feat/v05-aa-accessibility. Ruang lingkup: AA dan level A yang menjadi prasyaratnya; AAA di luar cakupan. · 2026-12-29 · PR #141 digabung ke main di ca43d61: fokus terlihat dan scroll-padding untuk header dan navigasi bawah, label nama aksesibel, target switch 24 px, tombol tidak bisa difokus, ARIA yang diizinkan, urutan heading · pindai /2026: A 6 → 0, AA 60 → 51 (27 dengan reduced motion; sisanya artefak waktu scrollIntoView, uji keyboard tidak menemukan fokus tertutup); /2026/race/6: A 3 → 0, AA 8 → 6 · pengecualian: input tersembunyi dan tautan lompat (2.5.8), teks sr-only (1.4.12) · belum: kontras AA (1.4.3) dan AA sisa perlu ditinjau; uji di HP sungguhan dan pembaca layar; halaman lain belum dipindai · Deploy: Pending ca43d61 |

## Kriteria selesai

Kriteria dicentang satu per satu. Centang hanya jika ada bukti tercatat (commit, hasil uji, atau catatan verifikasi). Status tetap di tabel.

- **V01** · Performa dan aksesibilitas halaman
  - [x] V01.1 Ukur performa halaman reguler dan aksesibilitas pada matriks di bawah. Bukti: scripts/perf-audit.mjs, 60 sel di produksi (2026-12-25); INP dan data lapangan belum.
  - [x] V01.2 Simpan hasil per rute dan perangkat. Bukti: [bukti/v01-2026-12-25.md](bukti/v01-2026-12-25.md), satu baris per rute dan perangkat.
- **V02** · Profil 3D di HP fisik
  - [ ] V02.1 Profilkan 3D pada HP fisik, termasuk jeda, pemulihan dan pergantian sirkuit.
- **V03** · Uji tugas pemula
  - [ ] V03.1 Uji tugas pemula dengan 5–8 peserta.
  - [ ] V03.2 Catat waktu, keberhasilan tanpa bantuan dan istilah yang membingungkan.
- **V04** · Pemisahan modul besar
  - [x] V04.1 Saat menyentuh modul besar, pisahkan tanggung jawab yang menghambat perubahan. Bukti: putaran 1 memisahkan ChampionshipProgression dan TelemetryLabPage ([bukti](bukti/v04-2026-12-26.md)); modul besar lain menunggu giliran saat disentuh.
  - [x] V04.2 Pertahankan perilaku dengan tes. Bukti: `check:progression` dan `check:telemetry-session`, plus cek browser sebelum/sesudah, untuk dua modul putaran 1.
- **V05** · Aksesibilitas WCAG 2.2 AA
  - [x] V05.1 Fokus keyboard terlihat dan tidak tertutup header atau navigasi bawah (2.4.7, 2.4.11).
  - [x] V05.2 Nama aksesibel memuat teks yang terlihat, tombol yang bisa difokus, dan ARIA yang diizinkan (2.5.3, 2.1.1, 4.1.2).
  - [x] V05.3 Target operabel minimal 24×24 px dan berjarak; pengecualian untuk input tersembunyi dan tautan lompat tercatat (2.5.8).
  - [x] V05.4 Teks tidak terpotong saat spasi teks diperbesar; pengecualian sr-only tercatat (1.4.12).
  - [ ] V05.5 Pindai ulang /2026 dan /2026/race/6: nol pelanggaran A dan AA, atau pengecualian tercatat dengan alasan.

## Pemeriksaan per tugas

- Jalankan `pnpm typecheck` setelah perubahan. Untuk PR ikuti [CONTRIBUTING](../../CONTRIBUTING.md), termasuk `pnpm check:boundaries` dan `pnpm build`. Pilih tes domain yang relevan, misalnya `pnpm check:story` dan `pnpm check:standings`. Ikuti semua pemeriksaan [panduan 3D](../3d-guide/en/00-ai-agent.md) untuk tugas terkait.
- Catat tanggal, cabang, rute, perangkat, ukuran, hasil, regresi dan yang belum diuji di baris terkait atau tautkan bukti. Tes otomatis tidak menggantikan pemeriksaan visual.
- Audit 25 Desember 2026 melaporkan typecheck, boundaries, 3D, story dan standings lulus. Contoh tambahan F01 tetap gagal. Clearance mencakup Monaco dan Marina Bay 2025/2026 serta Zandvoort 2026, masing-masing 420 sampel. Ulangi pada revisi yang dikerjakan.

## V01 dan V02 · Target

- Dashboard pada persentil ke-75 kunjungan, LCP ≤ 2,5 detik, INP ≤ 200 ms, CLS ≤ 0,1 menurut [Core Web Vitals](https://web.dev/articles/vitals). Pisahkan data lapangan dan tes laboratorium. Periksa jaringan agar halaman biasa tidak memuat mesin khusus 3D.
- Uji 320, 360, 390, 430 px, desktop dan landscape. Cek Safari iOS, Android kelas menengah, koneksi lambat dan reduced motion. Tanpa overflow horizontal halaman. Cek keyboard, kontras AA, safe area dan target utama 44 px. [WCAG 2.2](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) menetapkan minimum 24 × 24 CSS px dengan pengecualian.
- 3D menargetkan stabil 30 FPS di HP menengah dan mendekati 60 di kelas tinggi. Panduan repo menetapkan ≤ 450 draw call dan mobil terhalang ≤ 3 dari 60 sampel. Bandingkan waktu frame, memori dan kondisi termal saat bergerak, diam, kembali dari latar dan setelah berpindah venue.

## V03 · Tugas tanpa petunjuk

| Tugas | Target awal per tugas |
|---|---|
| Temukan pemenang GP terakhir atau pemimpin musim | 10 detik masing-masing |
| Buka 3D, temukan replay atau cari arti VSC | 15 detik masing-masing |
| Bedakan juara tim dan pembalap atau bandingkan dua pembalap | 30 detik masing-masing |
| Jelaskan satu grafik telemetri dengan kata sendiri | 60 detik |

## V04 · Saat modul terkait berubah

Pisahkan pemilihan lap dari tampilan TelemetryLabPage, transformasi dari grafik ChampionshipProgression, timeline dari playback RaceReplayConsole, serta lifecycle GPU dari kebijakan kualitas NightFlightCanvas. Pecah schema OpenAPI per domain ketika perlu. Tambahkan kasus historis lintas era saat mengubah aturan skor. Jaga batas impor modul.
