# 3 · Sirkuit 3D

[Roadmap dan aturan kerja](README.md) · [Validasi](validasi.md) · [Riwayat teknis](../PROGRESS-3D.md) · [Panduan agen](../3d-guide/en/00-ai-agent.md)

Periksa F06–F08 sebelum mengubah renderer. Untuk pekerjaan lingkungan, ikuti kartu dan batas file panduan 3D. Pastikan cakupan perubahan mesin atau HUD diizinkan sebelum mengedit. Riwayat per venue tetap di log teknis.

| ID | Status | Pekerjaan (kriteria di bawah tabel) | Konteks / bukti |
|---|---|---|---|
| S01 | Lanjutan | **Kualitas Hemat, Seimbang, Tinggi** · kriteria S01.1–S01.3 | Sudah ada DPR adaptif. Hipotesis awal DPR 1 / 1,25 / 1,5, bayangan minimal / 1024 / 2048. Validasi V02 dahulu. 2026-12-25 · cabang `feat/quality-step-down`, digabung ke main di e12dce8 (PR #33) · penurunan otomatis satu preset dengan catatan, diuji di browser: Tinggi → Seimbang → Hemat, pilihan tersimpan tetap Tinggi · pemulihan hanya lulus uji logika, belum terlihat di browser · FPS dan panas di HP belum diukur · [log 3D](../PROGRESS-3D.md#penurunan-kualitas-otomatis-dan-uji-browser-25-desember-2026-cabang-featquality-step-down-s013) · [DEC-005](../decisions/DEC-005-penurunan-kualitas-sesi.md) · Deploy: — |
| S02 | Lanjutan | **Guided Circuit Tour** · kriteria S02.1–S02.2 | Gunakan [kontrol tikungan HUD](../../src/client/components/nightflight/NightFlightHud.tsx) dan data lap. Pilot satu sirkuit sebelum memperluas. · 2026-12-25 · cabang feat/s02-guided-tour, digabung ke main di 25ef206 (PR #27) · tur Monaco: [lib](../../src/client/lib/nightflight-tour.ts) memilih tiga tikungan dari data (pertama, apex paling pelan, pengereman paling tajam), kamera terbang 4 detik dan berhenti 80 m sebelum apex, kecepatan masuk dan keluar dari lap pole · diuji browser di desktop dan HP: Lewati, Berikutnya, Selesai · belum: marker T2 dan T9 jatuh di lintasan lurus (apex 265 km/h, lihat PR #28), tur sudah memilih pengereman paling tajam sehingga keduanya tidak dipakai, perbaikan sumber data menunggu keputusan pemilik; titik pengereman belum ditandai; uji reduced motion hanya dari kode |
| S03 | Lanjutan | **Ghost Battle** · kriteria S03.1–S03.2 | [Log 3D](../PROGRESS-3D.md) 24 Desember mencatat Duel lintas musim, rekan setim, pole dan URL berbagi. Bayangan rekan (kaca berasap, alfa 0,58) sudah ada. · 2026-12-25 · cabang `feat/ghost-battle-gap`, digabung ke main di 2693ab0 (PR #30) · baru: keterangan selisih saat keluar tikungan, label Estimated pada selisih · tes: check-duel dengan asersi keluar tikungan, check:3d lulus · browser 1440 dan 390 px: catatan muncul (T2, T4), label tampil · belum: tanda Estimated juga dipasang di titik yang diukur waktu (garis dan ujung sektor), belum dibedakan; HP fisik belum diuji · Deploy: — |
| S04 | Verifikasi | **Brake Challenge** · kriteria S04.1–S04.2 | Gunakan satu tikungan S02 untuk uji awal. · 2026-12-26 · cabang `feat/s04-brake-challenge` (PR, belum digabung) · tombol Brake challenge di panel tur: ketuk garis 300 m sebelum apex, bandingkan dengan titik rem pertama di lap pembalap terpilih (sampel rem dan posisi lap, [lib](../../src/client/lib/nightflight-brake.ts)), lalu Replay dan Try again · label Estimated, tanpa angka karangan · `check:brake` lulus · browser Monaco 2026 (VER lap 25) di 1440 dan 390 px: T1, T6 dan T10 memberi titik rem, ketuk dan papan tombol lulus · belum: jalur Lewati (lap tanpa data rem) baru diuji lewat `check:brake`, belum terlihat di browser; Replay dengan reduced motion belum terlihat memindahkan mobil; HP fisik dan Safari belum; titik rem tidak dibandingkan dengan sumber lain · [log 3D](../PROGRESS-3D.md#brake-challenge-26-desember-2026-cabang-feats04-brake-challenge-s04) · Deploy: — |
| S05 | Lanjutan | **Circuit DNA** · kriteria S05.1 | Hubungkan Atlas dan 3D. Jangan mengisi data hilang dengan nol. 2026-12-25 · cabang `feat/circuit-dna` · blok di tab Layout dossier Atlas: median pole lap, salip dan pit per balapan, altitude venue; tiap baris menampilkan musim dan jumlah balapan · `check:circuit-dna` lulus · browser 1440 dan 390 px lulus dengan data produksi, dan dengan fixture untuk salip dan pit karena API produksi belum memuat field baru · belum ada di data: kecepatan puncak, pengereman, jenis tikungan, elevasi sepanjang lap, cuaca · Deploy: — |
| S06 | Periksa | **Tingkat detail dan landmark** · kriteria S06.1–S06.3 | Cocokkan registry dengan entri terbaru [log 3D](../PROGRESS-3D.md). Jangan menyalin jumlah sirkuit tersisa dari ringkasan lama. 2026-12-25 · cabang `feat/3d-city-from-map` · Monaco dan Baku memakai kota asli dari peta, cek jalan bersih lulus · klasifikasi S06.1 belum · Deploy: — |
| S07 | Periksa | **Pemuatan aset bertahap** · kriteria S07.1–S07.2 | Tiga aset lokal Monaco sekitar 4,56 MB di disk saat audit. Ukur transfer dan memori GPU terpisah. 2026-12-25 · cabang `feat/3d-city-from-map` · unduhan peta Monaco 4,7 MB, Baku 0,09 MB; gagal unduh tidak menghentikan halaman · memori GPU belum diukur · Deploy: — |

## Kriteria selesai

Kriteria dicentang satu per satu. Centang hanya jika ada bukti tercatat (commit, hasil uji, atau catatan verifikasi). Status tetap di tabel.

- **S01** · Kualitas Hemat, Seimbang, Tinggi
  - [ ] S01.1 Ukur FPS dan panas. Belum tuntas: A/B FPS tidak meyakinkan (kedua preset 2,7–4,2 fps di browser tanpa GPU idle); suhu belum diukur; DPR cap tidak teruji karena DPR 1. 25 Desember: mesin uji dibebani dan memakai GPU perangkat lunak, bingkai 2–6 detik, jadi tidak bisa dipakai sebagai ukuran FPS.
  - [x] S01.2 Pertahankan preferensi. Bukti: 9b774b3; pilihan tersimpan setelah reload, lap tetap saat diganti.
  - [ ] S01.3 Uji penurunan dan pemulihan otomatis. Penurunan: diuji di browser (Monaco, tanpa beban tambahan): Tinggi → Seimbang → Hemat, catatan muncul, pilihan tersimpan tetap Tinggi. Pemulihan: belum terlihat di browser, karena bingkai di mesin uji jauh di atas 20 ms; baru lulus `scripts/check-quality-step.ts`.
- **S02** · Guided Circuit Tour
  - [ ] S02.1 Pilih tiga tikungan Monaco, navigasi satu tangan, perlambat menjelang pengereman dan jelaskan kecepatan masuk/keluar bila ada.
  - [x] S02.2 Sediakan lewati dan reduced motion. Bukti: Lewati diuji browser (desktop dan 390 px). Reduced motion: kamera berpindah langsung tanpa terbang, dilihat dari kode dan panel diuji dengan emulasi reduced motion (2026-12-25).
- **S03** · Ghost Battle
  - [x] S03.1 Tambahkan pembanding transparan dan penjelasan selisih saat keluar tikungan pada Duel yang kompatibel. Bukti: bayangan transparan sudah ada ([nightflight-car.ts](../../src/client/lib/nightflight-car.ts)); keterangan keluar tikungan baru, diuji check-duel dan browser 1440 dan 390 px ("At T4 exit, VER 25 is 0.62 s ahead.").
  - [x] S03.2 Tandai estimasi GPS. Bukti: label Estimated pada selisih live dan keterangan keluar tikungan, browser 1440 dan 390 px. Belum dibedakan dari titik yang diukur waktu.
- **S04** · Brake Challenge
  - [x] S04.1 Tebak titik rem dengan ketukan, bandingkan jarak dengan sampel lap dan putar ulang. Bukti: browser Monaco 2026 di 1440 dan 390 px, ketuk lalu "Too early by 31 m" (T1: tebakan 120 m, lap 89 m), Replay memindahkan lap ke 3 detik sebelum rem dan memutar (terlihat di 1440 px); tombol panah dan Enter juga diuji.
  - [ ] S04.2 Lewati bila data tidak memadai. Logika lulus `check:brake` (tanpa kanal rem, tanpa penurunan kecepatan, zona di luar jendela, sampel jarang: hasil null, bukan 0). Pesan lewati di UI belum terlihat di browser.
- **S05** · Circuit DNA
  - [ ] S05.1 Rangkum kecepatan, pengereman, jenis tikungan, elevasi, salip, pit dan cuaca dengan musim serta ukuran sampel.
- **S06** · Tingkat detail dan landmark
  - [ ] S06.1 Klasifikasikan Essential, Enhanced atau Signature berdasarkan isi aktual.
  - [ ] S06.2 Pilih venue yang masih kurang.
  - [ ] S06.3 Uji visual dan clearance per venue.
- **S07** · Pemuatan aset bertahap
  - [ ] S07.1 Prioritaskan jalan dan mobil, lalu lingkungan dan tekstur bertingkat.
  - [ ] S07.2 Ukur transfer dan memori setelah beberapa pergantian sirkuit.
