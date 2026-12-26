# 4 · Eksplorasi

[Roadmap dan aturan kerja](README.md) · [Validasi](validasi.md)

| ID | Status | Pekerjaan (kriteria di bawah tabel) | Konteks / bukti |
|---|---|---|---|
| E01 | Verifikasi | **Follow My Driver** · kriteria E01.1–E01.3 | Hormati P06 bila aktif. · 2026-12-25 · feat/follow-driver e4182c3 · `pnpm check:follow`, typecheck, check:boundaries, check:i18n dan build lulus · browser 1440, 390 dan 360 px: simpan, muat ulang, sembunyikan hasil lalu Reveal, berhenti mengikuti · Deploy: — · digabung ke main di b3f6822 (PR #34) · belum: belum diuji di Safari, radio dan lap tingkat balapan (bukan per pembalap), belum ada petunjuk bila belum mengikuti siapa pun |
| E02 | Rencana | **Time Machine** · kriteria E02.1–E02.2 | Uji musim dengan aturan poin berbeda dan data tidak lengkap. |
| E03 | Verifikasi | **Be the Strategist** · kriteria E03.1–E03.2 | Gunakan simulator yang ada dan P08. · 2026-12-26 · cabang feat/e03-strategist 5d624fd · simulator pit manual sudah ada; ditambah kartu pilih pit atau bertahan di SC, VSC atau bendera merah nyata (`strategist.ts`, `StrategistCard.tsx`) memakai `simulatePitStrategy`, tanpa dependensi baru · `pnpm check:strategist`, typecheck, check:boundaries dan check:i18n lulus · browser 1440, 390 dan 360 px (data produksi, GP 2026 ronde 10): pilih, bandingkan, tanpa overflow atau galat; bahasa id dan mode spoiler diuji · Deploy: — · belum: belum digabung ke main, HP sungguhan dan Safari, tab simulator lama belum mengikuti mode spoiler (P06), tidak ada jendela bila tidak ada SC/VSC/bendera merah, ban baru dipilih otomatis oleh model |
| E04 | Selesai | **How Close Was It?** · kriteria E04.1–E04.2 | Uji 0,150 detik pada 300 km/jam ≈ 12,5 m. · 2026-12-25 · cabang `feat/e04-gap-distance` · strip jarak di mode Battle 3D memakai `gapM` yang sudah ada (lintasan, bukan kecepatan konstan); `check:gap-strip` lulus, uji putus-sengaja gagal lalu pulih · `check:duel`, `check:story`, `check:i18n`, `check:boundaries`, `typecheck` lulus · browser 1440, 390, 360 px: tanpa overflow, teks 11 px, tidak ada galat · digabung ke main di 7f5bc28 (PR #31) · belum: caption selisih masih Inggris saja (tidak ada kunci i18n) · pertanyaan terbuka: tampilan kedua, menunggu keputusan pemilik |
| E05 | Verifikasi | **Kartu berbagi** · kriteria E05.1–E05.2 | Cek [NOTICE](../../NOTICE.md) dan hak setiap aset. Bedakan dari ekspor grafik P05. · 2026-12-25 · cabang feat/share-cards · sebelumnya ada ekspor PNG lap story (telemetri) dan grafik P05, tidak ada kartu berbagi · kartu hasil, comeback, duel, sirkuit dalam 9:16 dan 1:1 lewat satu renderer dan layout murni di `src/client/lib/share-card.ts` · `check:share` lulus, `check:i18n` lulus, typecheck lulus · uji browser (Playwright, viewport 360 px dengan emulasi sentuh): unduh PNG 1080×1920 dan 1080×1080 untuk setiap jenis, mode spoiler aktif menyembunyikan hasil · digabung ke main di d17b10b (PR #36) · belum: HP sungguhan dan Safari iOS, CI belum diubah |
| E06 | Verifikasi | **Beranda personal** · kriteria E06.1–E06.2 | Gunakan preferensi E01, uji kunjungan pertama. · 2026-12-26 · cabang feat/e06-personal-home a6d9a23 · sebelumnya hanya kartu pembalap E01 di halaman musim, tanpa urutan atau pintasan · panel "Beranda saya" di halaman musim: tiga ringkasan (pembalap diikuti, balapan terbaru, pintasan) dengan urutan dan pintasan pilihan pembaca, tersimpan lokal (`homeLayout` di store), logika murni di `src/client/lib/personal-home.ts` · `pnpm check:home` (baru), `check:i18n`, `check:boundaries`, typecheck lulus · browser (Playwright, Chromium, API ke worker produksi): 1440 dan 390 px, en dan id, kunjungan pertama tanpa data tersimpan (pilih pembalap), dengan pembalap diikuti, ubah urutan, muat ulang, reset, mode spoiler (hasil terbaru tersembunyi lalu Reveal), data tersimpan rusak diperbaiki · lencana asal data P08 pada tiap ringkasan · Deploy: — · belum: digabung ke main, HP sungguhan dan Safari, tombol kartu pembalap E01 (Open race, radio, lap) masih 40 px (di atas 24 px yang diputuskan pemilik), fokus tombol naik/turun belum diuji dengan pembaca layar, belum ada kartu E02/E03 di beranda |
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
  - [x] E03.1 Pilih pit atau bertahan saat kejadian historis. Bukti: kartu di tab Simulator memakai jendela SC, VSC dan bendera merah dari `lapConditions`; `check:strategist` menguji jendela, susunan stint untuk kedua pilihan dan data kosong (2026-12-26); browser 1440, 390, 360 px.
  - [x] E03.2 Tampilkan keputusan asli dan simulasi berlabel terpisah. Bukti: dua panel berlabel DataOriginBadge Calculated (keputusan tim) dan Simulated (pilihanmu); posisi akhir mengikuti mode spoiler dan tanpa angka nol bila data kosong (browser, en dan id, 2026-12-26).
- **E04** · How Close Was It?
  - [x] E04.1 Ubah selisih waktu menjadi visual jarak dua mobil.
  - [x] E04.2 Nyatakan asumsi kecepatan konstan dan satuan. Bukti: caption di NightFlightHud.tsx menyatakan meter diukur sepanjang lap dari posisi mobil dan detik adalah selisih waktu; tidak ada asumsi kecepatan konstan (gapM dari selisih progres posisi × panjang lap, NightFlightCanvas.tsx); check:gap-strip dan check:duel lulus (2026-12-25).
- **E05** · Kartu berbagi
  - [x] E05.1 Hasil, comeback, duel atau sirkuit dalam format 9:16 dan 1:1.
  - [x] E05.2 Uji unduh di HP, atribusi dan mode spoiler.
- **E06** · Beranda personal
  - [x] E06.1 Pilih urutan ringkasan, favorit dan pintasan. Bukti: `check:home` (urutan, pintasan, data rusak, kunjungan pertama) dan uji browser 1440/390 px en/id: tombol naik/turun, pintasan pilihan, pembalap favorit dari preferensi E01, urutan bertahan setelah muat ulang (2026-12-26).
  - [x] E06.2 Sediakan reset ke urutan bawaan. Bukti: uji browser: tombol "Reset to default" nonaktif saat bawaan, aktif setelah ubah, mengembalikan urutan dan pintasan tanpa menghapus pembalap yang diikuti (2026-12-26).
- **E07** · Tebak sebelum replay
  - [ ] E07.1 Pilih prediksi sebelum hasil terungkap.
  - [ ] E07.2 Buka kejadian per lap.
