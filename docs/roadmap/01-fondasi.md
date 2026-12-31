# 1 · Fondasi

[Roadmap dan aturan kerja](README.md) · [Validasi](validasi.md)

Ambil F01 dahulu untuk akurasi atau F02–F05 untuk alur HP. F06–F08 menyentuh renderer yang sama. Periksa pekerjaan lokal dan [log 3D](../PROGRESS-3D.md) sebelum membagi tugas.

| ID | Status | Pekerjaan (kriteria di bawah tabel) | Konteks / bukti |
|---|---|---|---|
| F01 | Selesai | **Biggest climb** · kriteria F01.1–F01.3 | [race-story](../../src/client/modules/race/lib/race-story.ts) menghasilkan klaim +4 terbesar pada contoh sintetis meski tes lama lulus. · 2026-12-25 · cabang feat/dashboard-batch-1 · check:story (+9/+4, seri, tanpa grid, DNF), check:standings, typecheck lulus · bukti: kode lama gagal di assert +9/+4 (exit 1), kode baru lulus (2026-12-25) · belum: cek tab Result, assert seri/tanpa grid/DNF belum terbukti gagal di kode lama · digabung ke main di f69555d (PR #21) · semua kriteria tercentang dengan bukti tercatat · Deploy: 2026-12-26 aaa14590 |
| F02 | Selesai | **Ringkasan GP di HP** · kriteria F02.1–F02.2 | [LatestRaceInSixty](../../src/client/modules/season/components/LatestRaceInSixty.tsx) hanya memberi tautan pada versi ringkas. · 2026-12-25 · cabang feat/dashboard-batch-1 · typecheck, check:standings lulus; browser 360 dan 390 px di /2026: tanpa overflow, Start P4, label juara terpisah · belum: cek data musim lama · digabung ke main di f69555d (PR #21) · semua kriteria tercentang dengan bukti tercatat · Deploy: 2026-12-26 aaa14590 |
| F03 | Selesai | **Replay dan 3D dari Race** · kriteria F03.1–F03.2 | [RaceHeroHeader](../../src/client/modules/race/components/RaceHeroHeader.tsx) menyembunyikan kelompok aksi di HP. · 2026-12-25 · cabang feat/dashboard-batch-1 · typecheck, check:story, check:boundaries lulus; grep: RaceHeroHeader tidak mengimpor mesin 3D · browser 360 px di /2026/race/23: Replay dan 3D terlihat, 50 px, tanpa overflow; 2017 tanpa kartu (a5bb573) · belum: tap target di HP asli, data 3D per putaran · digabung ke main di f69555d (PR #21) · semua kriteria tercentang dengan bukti tercatat · Deploy: 2026-12-26 aaa14590 |
| F04 | Selesai | **Konteks lintas halaman** · kriteria F04.1–F04.4 | [AppShell](../../src/client/modules/shell/components/AppShell.tsx) memakai session=Race di navigasi bawah. · 2026-12-25 · cabang feat/dashboard-batch-1, commit f881817 · navigasi bawah kini menjaga sesi dan fokus pembalap; check:cross-page-links lulus · belum: uji browser Qualifying → Telemetry → kembali; Sidebar.tsx masih memakai session=Race · 2026-12-25 · f881817, 566ca89, 8294e60 · QA browser: navigasi bawah, sidebar, dan fallback sprint lulus · belum: uji sentuh asli · digabung ke main di f69555d (PR #21) · semua kriteria tercentang dengan bukti tercatat · Deploy: 2026-12-26 aaa14590 |
| F05 | Verifikasi | **Target sentuh** · kriteria F05.1–F05.3 | [CSS](../../src/client/index.css) mencari atribut, beberapa komponen memakai class. · 2026-12-25 · cabang feat/dashboard-batch-1 · selector kini mencocokkan class, typecheck lulus · 7e2f3f8: area 44 px dihapus di baris rapat agar tidak bertumpang tindih · belum: uji dengan jari di HP dan tablet; keputusan pemilik 2026-12-25: target utama cukup 24 px (WCAG 2.2 AA), jadi F05.3 ditutup · belum: F05.2 uji dengan jari di HP dan tablet · 2026-12-26 · fix/qa-small-bugs · temuan QA diperbaiki, diukur di 360, 390, 1440 px: tautan Atlas R17→R18 20 → 24 px; segmen batang poin /constructors (6 px lebar) diganti baris tautan 32 px; ketukan di luar tombol Replay memutar replay sampai 16 px dari tepi, kini hanya sampai 6 sampai 9 px (penyebab: area sentuh 44 px ditambah pelebaran ketukan Chrome; Replay kini tombol biasa 24 px) · F05.2 tetap belum · PR #21 digabung ke main di f69555d, PR #61 (`fix/qa-small-bugs`) di dc77fd2 · Deploy: 2026-12-27 5b00c78a |
| F06 | Verifikasi | **Jeda 3D** · kriteria F06.1–F06.3 | Render berhenti saat kamera diam (c4bf6ef). Belum diuji di HP atau Safari. · 2026-12-26 · build produksi, Chromium SwiftShader: diam 0 bingkai (10 dtk) dan 0 bingkai (15 dtk setelah mengendap 40 dtk), seek 0:30.00, main, seret 21 bingkai, document.hidden ditiru 0 bingkai; [bukti](bukti/qa-sweep-2026-12-26.md) · belum: tab tersembunyi sungguhan · digabung ke main di 2f58ecd (PR #23); bukti QA 2026-12-26 digabung di dfe38ea (PR #59) · Deploy: 2026-12-26 aaa14590 · semua kriteria tercentang, tetap Verifikasi karena HP atau GPU sungguhan belum diuji |
| F07 | Verifikasi | **Pemulihan WebGL** · kriteria F07.1–F07.2 | Overlay Retry dan alternatif 2D (2e96ac2). Belum diuji di GPU sungguhan atau HP. · 2026-12-26 · build produksi, 390 px sentuh: loseContext, overlay, Retry (kanvas baru, 0:30.00), restoreContext otomatis, Back to 2D map ke /telemetry; [bukti](bukti/qa-sweep-2026-12-26.md) · digabung ke main di 2f58ecd (PR #23); bukti QA 2026-12-26 digabung di dfe38ea (PR #59) · Deploy: 2026-12-26 aaa14590 · semua kriteria tercentang, tetap Verifikasi karena HP atau GPU sungguhan belum diuji |
| F08 | Verifikasi | **Loading 3D** · kriteria F08.1–F08.2 | Tahap progres dan Retry (f23e67f). Belum diuji cache dingin atau HP. · 2026-12-26 · build produksi, cache dingin, 1,6 Mbps + 700 ms per API, 390 px sentuh: 25 permintaan, 4,53 MB, tahap S1 dan S2 terlihat, HUD siap 26–36 dtk; API ditolak menampilkan panel dengan Retry Load yang berhasil; [bukti](bukti/qa-sweep-2026-12-26.md) · belum: HP dan jaringan seluler · digabung ke main di 2f58ecd (PR #23); bukti QA 2026-12-26 digabung di dfe38ea (PR #59) · Deploy: 2026-12-26 aaa14590 · semua kriteria tercentang, tetap Verifikasi karena HP atau GPU sungguhan belum diuji |
| F09 | Selesai | **Jam lokal** · kriteria F09.1–F09.2 | [RaceHeroHeader](../../src/client/modules/race/components/RaceHeroHeader.tsx) menampilkan UTC. · 2026-12-25 · cabang feat/dashboard-batch-1 · check:race-time lulus (normal, ganti hari, tengah malam, tanpa atau rusak jam), typecheck · belum: cek tampilan di HP · digabung ke main di f69555d (PR #21) · semua kriteria tercentang dengan bukti tercatat · Deploy: 2026-12-26 aaa14590 |
| F10 | Verifikasi | **Stabilitas CLS, iOS zoom, dialog & tabel HP** · kriteria F10.1–F10.4 | 2026-12-31 · cabang `feat/batch1-mobile-i18n-perf` · skeleton `/constructors`, `MobileFold` di luar `Deferred`, input `text-base sm:text-sm`, backdrop close & `dvh` dialog, pruning kolom kualifikasi, fix active-state bottom-nav `/3d` & `/night-flight`, proteksi spoiler `championLeader` di `LatestRaceInSixty`, kontrol replay 44 px, `fetchPriority="high"` hero · `typecheck`, `check:boundaries`, `check:i18n`, `check:spoiler`, `build` lulus · belum: QA browser/HP fisik untuk CLS dan iOS Safari |
| F11 | Verifikasi | **PWA & dukungan offline dasar** · kriteria F11.1–F11.2 | 2026-12-31 · cabang `feat/batch4-schedule-pwa-share` · `manifest.webmanifest`, `public/icon.svg`, `apple-touch-icon` di `index.html`, dan Service Worker `public/sw.js` terdaftar di `main.tsx` untuk cache aset & fallback offline · `typecheck`, `build` lulus · belum: uji installability & offline di Chrome Android / iOS Safari |
| F12 | Verifikasi | **Jadwal sesi lengkap F1DB & Next Race** · kriteria F12.1–F12.2 | 2026-12-31 · cabang `feat/batch4-schedule-pwa-share` · migrasi `0010_weekend_schedule_and_penalty.sql`, simpan `schedule_json` & `grid_penalty_reason` di `sync-season.ts` & `db-queries.ts`, tampilkan alasan penalti di `ClassificationPanel`, serta `NextRaceCard.tsx` + `race-ics.ts` untuk ekspor `.ics` · `typecheck`, `check:boundaries`, `build` lulus · belum: `db:migrate:local` & sync ulang data produksi |
| F13 | Verifikasi | **Keandalan backend, cache, radio search & CI** · kriteria F13.1–F13.4 | 2026-12-31 · cabang `feat/batch1-mobile-i18n-perf` · cache CF Images sebelum fetch & bucket lebar, `/radio/search` filter `season_year IN (...)` untuk `races` & `season_entrants`, `AbortSignal.timeout(8000)` TracingInsights, fix `madring` 2026, plus `roadmap:check`, `roadmap:test`, dan 16 `check:*` di `ci.yml` · `typecheck`, `check:radio`, `check:boundaries`, `roadmap:check`, `build` lulus · belum: uji CI di GitHub & Worker preview |

## Kriteria selesai

Kriteria dicentang satu per satu. Centang hanya jika ada bukti tercatat (commit, hasil uji, atau catatan verifikasi). Status tetap di tabel.

- **F01** · Biggest climb
  - [x] F01.1 Biggest climb memperhitungkan pemenang. Bukti: check:story, kasus +9/+4 (2026-12-25).
  - [x] F01.2 Jika sudah disebut, gabungkan narasi. Bukti: check:story, baris pemenang memuat kenaikan (2026-12-25).
  - [x] F01.3 Tambah regresi untuk pemenang +9 melawan +4, seri dan grid kosong. Bukti: check:story (2026-12-25).
- **F02** · Ringkasan GP di HP
  - [x] F02.1 Ringkasan GP di HP menampilkan pemenang, posisi start jika tersedia dan tautan cerita. Bukti: browser 360 dan 390 px, /2026 (2026-12-25).
  - [x] F02.2 Bedakan pemenang GP dari juara musim. Bukti: browser 360 px, baris "Race winner" dan "Championship leader" terpisah (2026-12-25).
- **F03** · Replay dan 3D dari Race
  - [x] F03.1 Replay dan 3D dapat dibuka langsung dari Race pada 360 px jika tersedia. Bukti: browser 360 px, /2026/race/23 dan /2017/race/1 (a5bb573).
  - [x] F03.2 Preview ringan tanpa mengunduh mesin 3D sebelum dipilih. Bukti: grep, RaceHeroHeader tidak mengimpor mesin 3D (2026-12-25).
- **F04** · Konteks lintas halaman
  - [x] F04.1 Konteks lintas halaman mempertahankan musim, GP dan sesi. Sebagian: navigasi bawah selesai, Sidebar.tsx belum. Bukti: QA browser 1280 px: sidebar mempertahankan session=Qualifying (2026-12-25).
  - [x] F04.2 Uji Qualifying → Telemetry → kembali. Belum diuji di browser. Bukti: QA browser 390 px: Qualifying, lalu Telemetry, lalu Race tetap Qualifying (2026-12-25).
  - [x] F04.3 Pertahankan pembalap, pasangan dan lap yang kompatibel. Bukti: check:cross-page-links, 5 assert lulus (2026-12-25).
  - [x] F04.4 Jelaskan jika harus beralih sesi. Kode ada (catatan fallback), belum dirender. Bukti: QA browser: catatan sesi pengganti tampil saat Sprint tidak ada (2026-12-25).
- **F05** · Target sentuh
  - [x] F05.1 Cocokkan selector dan markup. Bukti: grep, selector index.css kini `.data-touch-target` (2026-12-25).
  - [ ] F05.2 Uji kontrol telemetri dan peta dengan jari.
  - [x] F05.3 Target utama minimal 24 px tanpa area tumpang tindih (batas WCAG 2.2 AA), bukan 44 px. Keputusan pemilik 2026-12-25: tombol Play replay 24 px diterima. Bukti: tumpang tindih dihapus (7e2f3f8).
- **F06** · Jeda 3D
  - [x] F06.1 Hentikan render penuh berulang saat diam atau tab tersembunyi. Bukti: commit c4bf6ef; frame dalam 10 detik turun dari 149 ke 0 setelah kamera diam. Guard tab tersembunyi: 0 bingkai dengan `document.hidden` ditiru di build produksi (2026-12-26), tab tersembunyi sungguhan belum.
  - [x] F06.2 Drag, seek, aset siap, HUD dan resume tetap bekerja. Bukti: uji browser pada c4bf6ef (drag, seek, resume, HUD, tampilan diam).
  - [x] F06.3 Bandingkan frame sebelum dan sesudah. Bukti: 149 frame sebelum, 0 sesudah (10 detik, dalam browser).
- **F07** · Pemulihan WebGL
  - [x] F07.1 Reproduksi kehilangan context dan uji pemulihan, retry serta alternatif 2D. Bukti: 2e96ac2, WEBGL_lose_context di browser; overlay Retry dan "Kembali ke peta 2D". GPU sungguhan dan HP belum diuji.
  - [x] F07.2 Posisi lap tetap tersimpan. Bukti: 2e96ac2; retry dan restoreContext kembali ke 0:30.00.
- **F08** · Loading 3D
  - [x] F08.1 Tunjukkan progres sampai frame lintasan dan mobil jika tersedia. Bukti: f23e67f; tahap circuit, mobil dan telemetri, lintasan, frame pertama, siap.
  - [x] F08.2 Uji jaringan lambat, gagal muat dan retry. Bukti: f23e67f; delay 700–900 ms per API (circuit ~2,1 dtk, mobil ~3,4 dtk). Gagal muat race-data menampilkan Retry dan berhasil. Cache dingin dan HP belum diuji.
- **F09** · Jam lokal
  - [x] F09.1 Tampilkan zona perangkat dan UTC sebagai rujukan. Bukti: check:race-time (2026-12-25).
  - [x] F09.2 Uji pergantian tanggal dan jadwal tanpa jam. Bukti: check:race-time, kasus ganti hari dan jam hilang (2026-12-25).
- **F10** · Stabilitas CLS, iOS zoom, dialog & tabel HP
  - [x] F10.1 Hilangkan CLS besar di `/constructors` (skeleton) dan `SeasonOverviewPage` (`MobileFold` di luar `Deferred`). Bukti: `ConstructorPage.tsx`, `SeasonOverviewPage.tsx`, `build` lulus (2026-12-31).
  - [x] F10.2 Naikkan input/select mobile ke `text-base sm:text-sm` dan perbaiki backdrop close + `dvh` pada `<dialog>`. Bukti: `GlobalSearch.tsx`, `AppShell.tsx`, `PersonalHome.tsx`, `ConstructorPage.tsx`, `DriverDossierPage.tsx`, `RaceControlPanel.tsx`, `select.tsx` (2026-12-31).
  - [x] F10.3 Pruning kolom kualifikasi di HP, perbaiki tab aktif `/3d` & `/night-flight`, serta tutup kebocoran `championLeader` di `LatestRaceInSixty compact`. Bukti: `ClassificationPanel.tsx`, `AppShell.tsx`, `LatestRaceInSixty.tsx`, `check:spoiler` lulus (2026-12-31).
  - [x] F10.4 Perluas target sentuh kontrol replay/search dan tambah `fetchPriority="high"` pada gambar hero utama. Bukti: `RaceReplayConsole.tsx`, `GlobalSearch.tsx`, `SeasonKpiStrip.tsx`, `RaceHeroHeader.tsx`, `build` lulus (2026-12-31).
- **F11** · PWA & dukungan offline dasar
  - [x] F11.1 Tambah `manifest.webmanifest`, `apple-touch-icon`, dan favicon statis di `index.html`. Bukti: `public/manifest.webmanifest`, `public/icon.svg`, `index.html` (2026-12-31).
  - [x] F11.2 Tambah Service Worker ringan untuk cache aset dan fallback offline. Bukti: `public/sw.js`, `src/client/main.tsx`, `build` lulus (2026-12-31).
- **F12** · Jadwal sesi lengkap F1DB & Next Race
  - [x] F12.1 Simpan jadwal FP1–Race dan alasan penalti grid F1DB ke migrasi D1. Bukti: `migrations/0010_weekend_schedule_and_penalty.sql`, `scripts/lib/f1db.ts`, `scripts/sync-season.ts`, `db-queries.ts` (2026-12-31).
  - [x] F12.2 Tampilkan kartu Next Race, countdown lokal, dan tombol ekspor `.ics`. Bukti: `NextRaceCard.tsx`, `race-ics.ts`, `ClassificationPanel.tsx`, `build` lulus (2026-12-31).
- **F13** · Keandalan backend, cache, radio search & CI
  - [x] F13.1 Perbaiki urutan cache & allowlist lebar pada proxy Cloudflare Images. Bukti: `src/worker/modules/telemetry/routes.ts`, `typecheck` & `build` lulus (2026-12-31).
  - [x] F13.2 Optimalkan `/api/v1/radio/search` agar tidak memuat penuh tabel `races` dan `season_entrants`. Bukti: `src/worker/modules/radio/routes.ts`, `check:radio` lulus (2026-12-31).
  - [x] F13.3 Tambah timeout fetch TracingInsights dan perbaiki pemetaan sirkuit `madring` 2026. Bukti: `src/worker/services/tracing-insights.ts`, `src/worker/services/external-datasets.ts`, `typecheck` lulus (2026-12-31).
  - [x] F13.4 Tambahkan `roadmap:check` dan skrip `check:*` yang belum berjalan ke `.github/workflows/ci.yml`. Bukti: `.github/workflows/ci.yml`, `roadmap:check` lulus (2026-12-31).
