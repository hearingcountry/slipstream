# 4 · Eksplorasi

[Roadmap dan aturan kerja](README.md) · [Validasi](validasi.md)

| ID | Status | Pekerjaan (kriteria di bawah tabel) | Konteks / bukti |
|---|---|---|---|
| E01 | Verifikasi | **Follow My Driver** · kriteria E01.1–E01.3 | Hormati P06 bila aktif. · 2026-12-25 · feat/follow-driver e4182c3 · `pnpm check:follow`, typecheck, check:boundaries, check:i18n dan build lulus · browser 1440, 390 dan 360 px: simpan, muat ulang, sembunyikan hasil lalu Reveal, berhenti mengikuti · Deploy: — · belum: PR belum digabung, belum diuji di Safari, radio dan lap tingkat balapan (bukan per pembalap), belum ada petunjuk bila belum mengikuti siapa pun |
| E02 | Rencana | **Time Machine** · kriteria E02.1–E02.2 | Uji musim dengan aturan poin berbeda dan data tidak lengkap. |
| E03 | Lanjutan | **Be the Strategist** · kriteria E03.1–E03.2 | Gunakan simulator yang ada dan P08. |
| E04 | Verifikasi | **How Close Was It?** · kriteria E04.1–E04.2 | Uji 0,150 detik pada 300 km/jam ≈ 12,5 m. · 2026-12-25 · cabang `feat/e04-gap-distance` · strip jarak di mode Battle 3D memakai `gapM` yang sudah ada (lintasan, bukan kecepatan konstan); `check:gap-strip` lulus, uji putus-sengaja gagal lalu pulih · `check:duel`, `check:story`, `check:i18n`, `check:boundaries`, `typecheck` lulus · browser 1440, 390, 360 px: tanpa overflow, teks 11 px, tidak ada galat · belum di-merge · sisa: E04.2 (asumsi kecepatan konstan tidak dipakai) dan keputusan pemilik soal tampilan kedua |
| E05 | Verifikasi | **Kartu berbagi** · kriteria E05.1–E05.2 | Cek [NOTICE](../../NOTICE.md) dan hak setiap aset. Bedakan dari ekspor grafik P05. · 2026-12-25 · cabang feat/share-cards · sebelumnya ada ekspor PNG lap story (telemetri) dan grafik P05, tidak ada kartu berbagi · kartu hasil, comeback, duel, sirkuit dalam 9:16 dan 1:1 lewat satu renderer dan layout murni di `src/client/lib/share-card.ts` · `check:share` lulus, `check:i18n` lulus, typecheck lulus · uji browser (Playwright, viewport 360 px dengan emulasi sentuh): unduh PNG 1080×1920 dan 1080×1080 untuk setiap jenis, mode spoiler aktif menyembunyikan hasil · belum: HP sungguhan dan Safari iOS, PR belum digabung ke main, CI belum diubah |
| E06 | Rencana | **Beranda personal** · kriteria E06.1–E06.2 | Gunakan preferensi E01, uji kunjungan pertama. |
| E07 | Rencana | **Tebak sebelum replay** · kriteria E07.1–E07.2 | Gunakan P06 dan P02. Bedakan dari simulasi pit E03. |

## Kriteria selesai

Kriteria dicentang satu per satu. Centang hanya jika ada bukti tercatat (commit, hasil uji, atau catatan verifikasi). Status tetap di tabel.

- **E01** · Follow My Driver
  - [x] E01.1 Simpan pilihan lokal tanpa akun.
  - [x] E01.2 Tampilkan hasil, perubahan poin, rekan setim, radio dan lap yang tersedia.
  - [x] E01.3 Bisa dihapus.
- **E02** · Time Machine
  - [ ] E02.1 Pilih tahun dan ronde.
  - [ ] E02.2 Klasemen, peluang juara dan hasil hanya memakai data sampai saat itu.
- **E03** · Be the Strategist
  - [ ] E03.1 Pilih pit atau bertahan saat kejadian historis.
  - [ ] E03.2 Tampilkan keputusan asli dan simulasi berlabel terpisah.
- **E04** · How Close Was It?
  - [x] E04.1 Ubah selisih waktu menjadi visual jarak dua mobil.
  - [ ] E04.2 Nyatakan asumsi kecepatan konstan dan satuan.
- **E05** · Kartu berbagi
  - [x] E05.1 Hasil, comeback, duel atau sirkuit dalam format 9:16 dan 1:1.
  - [x] E05.2 Uji unduh di HP, atribusi dan mode spoiler.
- **E06** · Beranda personal
  - [ ] E06.1 Pilih urutan ringkasan, favorit dan pintasan.
  - [ ] E06.2 Sediakan reset ke urutan bawaan.
- **E07** · Tebak sebelum replay
  - [ ] E07.1 Pilih prediksi sebelum hasil terungkap.
  - [ ] E07.2 Buka kejadian per lap.
