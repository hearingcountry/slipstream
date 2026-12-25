# 1 · Fondasi

[Roadmap dan aturan kerja](README.md) · [Validasi](validasi.md)

Ambil F01 dahulu untuk akurasi atau F02–F05 untuk alur HP. F06–F08 menyentuh renderer yang sama. Periksa pekerjaan lokal dan [log 3D](../PROGRESS-3D.md) sebelum membagi tugas.

| ID | Status | Pekerjaan (kriteria di bawah tabel) | Konteks / bukti |
|---|---|---|---|
| F01 | Verifikasi | **Biggest climb** · kriteria F01.1–F01.3 | [race-story](../../src/client/modules/race/lib/race-story.ts) menghasilkan klaim +4 terbesar pada contoh sintetis meski tes lama lulus. · 2026-12-25 · cabang feat/dashboard-batch-1, belum di-merge · check:story (+9/+4, seri, tanpa grid, DNF), check:standings, typecheck lulus · belum: buktikan regresi gagal di kode lama, cek tab Result |
| F02 | Verifikasi | **Ringkasan GP di HP** · kriteria F02.1–F02.2 | [LatestRaceInSixty](../../src/client/modules/season/components/LatestRaceInSixty.tsx) hanya memberi tautan pada versi ringkas. · 2026-12-25 · cabang feat/dashboard-batch-1 · typecheck, check:standings lulus · belum: uji 360 px, cek data musim lama |
| F03 | Verifikasi | **Replay dan 3D dari Race** · kriteria F03.1–F03.2 | [RaceHeroHeader](../../src/client/modules/race/components/RaceHeroHeader.tsx) menyembunyikan kelompok aksi di HP. · 2026-12-25 · cabang feat/dashboard-batch-1 · typecheck, check:story, check:boundaries lulus; grep: RaceHeroHeader tidak mengimpor mesin 3D · belum: uji 360 px dan tap target, cek data 3D per putaran |
| F04 | Lanjutan | **Konteks lintas halaman** · kriteria F04.1–F04.4 | [AppShell](../../src/client/modules/shell/components/AppShell.tsx) memakai session=Race di navigasi bawah. |
| F05 | Verifikasi | **Target sentuh** · kriteria F05.1–F05.3 | [CSS](../../src/client/index.css) mencari atribut, beberapa komponen memakai class. · 2026-12-25 · cabang feat/dashboard-batch-1 · selector kini mencocokkan class, typecheck lulus · belum: uji dengan jari, cek tumpang tindih 44 px di baris tombol yang rapat |
| F06 | Lanjutan | **Jeda 3D** · kriteria F06.1–F06.3 | [NightFlightCanvas](../../src/client/components/nightflight/NightFlightCanvas.tsx) tetap merender saat waktu lap berhenti. |
| F07 | Periksa | **Pemulihan WebGL** · kriteria F07.1–F07.2 | Periksa lifecycle canvas dan renderer di [NightFlightCanvas](../../src/client/components/nightflight/NightFlightCanvas.tsx). Belum direproduksi di HP. |
| F08 | Periksa | **Loading 3D** · kriteria F08.1–F08.2 | Cocokkan status [NightFlight3DPage](../../src/client/pages/NightFlight3DPage.tsx) dengan aset asinkron di canvas. |
| F09 | Verifikasi | **Jam lokal** · kriteria F09.1–F09.2 | [RaceHeroHeader](../../src/client/modules/race/components/RaceHeroHeader.tsx) menampilkan UTC. · 2026-12-25 · cabang feat/dashboard-batch-1 · check:race-time lulus (normal, ganti hari, tengah malam, tanpa atau rusak jam), typecheck · belum: cek tampilan di HP |

## Kriteria selesai

Kriteria dicentang satu per satu. Centang hanya jika ada bukti tercatat (commit, hasil uji, atau catatan verifikasi). Status tetap di tabel.

- **F01** · Biggest climb
  - [x] F01.1 Biggest climb memperhitungkan pemenang. Bukti: check:story, kasus +9/+4 (2026-12-25).
  - [x] F01.2 Jika sudah disebut, gabungkan narasi. Bukti: check:story, baris pemenang memuat kenaikan (2026-12-25).
  - [x] F01.3 Tambah regresi untuk pemenang +9 melawan +4, seri dan grid kosong. Bukti: check:story (2026-12-25).
- **F02** · Ringkasan GP di HP
  - [ ] F02.1 Ringkasan GP di HP menampilkan pemenang, posisi start jika tersedia dan tautan cerita.
  - [ ] F02.2 Bedakan pemenang GP dari juara musim.
- **F03** · Replay dan 3D dari Race
  - [ ] F03.1 Replay dan 3D dapat dibuka langsung dari Race pada 360 px jika tersedia.
  - [x] F03.2 Preview ringan tanpa mengunduh mesin 3D sebelum dipilih. Bukti: grep, RaceHeroHeader tidak mengimpor mesin 3D (2026-12-25).
- **F04** · Konteks lintas halaman
  - [ ] F04.1 Konteks lintas halaman mempertahankan musim, GP dan sesi.
  - [ ] F04.2 Uji Qualifying → Telemetry → kembali.
  - [ ] F04.3 Pertahankan pembalap, pasangan dan lap yang kompatibel.
  - [ ] F04.4 Jelaskan jika harus beralih sesi.
- **F05** · Target sentuh
  - [x] F05.1 Cocokkan selector dan markup. Bukti: grep, selector index.css kini `.data-touch-target` (2026-12-25).
  - [ ] F05.2 Uji kontrol telemetri dan peta dengan jari.
  - [ ] F05.3 Target utama 44 px tanpa area tumpang tindih.
- **F06** · Jeda 3D
  - [ ] F06.1 Hentikan render penuh berulang saat diam atau tab tersembunyi.
  - [ ] F06.2 Drag, seek, aset siap, HUD dan resume tetap bekerja.
  - [ ] F06.3 Bandingkan frame sebelum dan sesudah.
- **F07** · Pemulihan WebGL
  - [ ] F07.1 Reproduksi kehilangan context dan uji pemulihan, retry serta alternatif 2D.
  - [ ] F07.2 Posisi lap tetap tersimpan.
- **F08** · Loading 3D
  - [ ] F08.1 Tunjukkan progres sampai frame lintasan dan mobil jika tersedia.
  - [ ] F08.2 Uji jaringan lambat, gagal muat dan retry.
- **F09** · Jam lokal
  - [x] F09.1 Tampilkan zona perangkat dan UTC sebagai rujukan. Bukti: check:race-time (2026-12-25).
  - [x] F09.2 Uji pergantian tanggal dan jadwal tanpa jam. Bukti: check:race-time, kasus ganti hari dan jam hilang (2026-12-25).
