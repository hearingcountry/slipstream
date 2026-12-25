# Roadmap Slipstream

Tujuan produk — pengguna HP bisa menemukan hasil, memahami jalannya balapan, lalu menjelajahi sirkuit dan data tanpa harus hafal istilah F1.

Mulai dari [Fase 1](01-fondasi.md). Pilih satu ID dan minta agen memeriksa statusnya. Perintah cek ada di bawah.

## Perintah

Tabel fase adalah satu-satunya sumber status. Tidak ada berkas turunan yang perlu disinkronkan.

```bash
pnpm roadmap              # ringkasan per status dan fase
pnpm roadmap:check        # validasi tabel, daftar kriteria, tautan, dan ROADMAP.md
pnpm roadmap:sync        # tulis ulang ROADMAP.md dari tabel (jangan edit ROADMAP.md dengan tangan)
pnpm roadmap:show F03     # detail satu ID beserta kriterianya
pnpm roadmap:next         # ID terbuka berikutnya
pnpm roadmap:test         # tes parser
```

`roadmap:check` menolak: ID duplikat, status di luar tabel di atas, kriteria yang tidak sama dengan rentang di kolom pekerjaan, ID di fase yang salah, status Selesai dengan kriteria belum tercentang, status Selesai tanpa hash commit di kolom konteks, dan tautan relatif yang rusak. Ia tidak bisa memastikan merge ke `main` atau isi bukti; itu tetap dicek manusia. Urutan fase adalah rekomendasi. Setiap item bisa diambil sendiri jika prasyaratnya terpenuhi.

| Fase | Hasil yang diinginkan | ID |
|---|---|---|
| [1 · Fondasi](01-fondasi.md) | Cerita akurat, navigasi HP dan 3D stabil | F01–F09 |
| [2 · F1 untuk pemula](02-pemula.md) | Pengguna memahami hasil dan grafik | P01–P09 |
| [3 · Sirkuit 3D](03-sirkuit.md) | Belajar lintasan lewat tur dan perbandingan | S01–S07 |
| [4 · Eksplorasi](04-eksplorasi.md) | Personalisasi, sejarah dan permainan strategi | E01–E07 |
| [Pengujian dan arsitektur](validasi.md) | Target mobile, bukti dan perawatan kode | V01–V04 |

## Cara meminta pekerjaan

- “Cek F01 dulu. Sudah ada yang mengerjakan atau belum?”
- “Aku ingin tur sirkuit di HP. Cocokkan dengan roadmap dan progres 3D.”
- “Apa tiga item yang bisa diambil tanpa bentrok dengan perubahan lokal?”
- “Audit ulang status fase 1 tanpa mengubah file.”

## Sebelum mengubah aplikasi

1. Cari ID, nama fitur, sinonim Indonesia/Inggris dan komponennya di seluruh folder ini. Periksa kode, tes, riwayat terkait dan `git status --short`. Untuk 3D, baca [panduan agen](../3d-guide/en/00-ai-agent.md) serta bagian terbaru [PROGRESS-3D](../PROGRESS-3D.md). Periksa cabang atau PR terkait bila tersedia. Jika belum bisa dicek, sebutkan batasnya.
2. Laporkan ID, status tercatat, bukti implementasi saat ini, bagian yang kurang dan kemungkinan benturan. Jangan simpulkan “belum dikerjakan” hanya karena tidak ada di daftar. Jika status bertentangan, jelaskan perbedaannya. Jangan timpa perubahan lokal.
3. Tanyakan satu keputusan sebelum implementasi dan tunggu jawaban, kecuali pemilik sudah menyetujui cakupan setelah pemeriksaan atau meminta langsung jalan tanpa pertanyaan. Contoh “S03 tercatat Lanjutan. Duel sudah ada. Mau lanjut bagian penjelasan selisih waktu saja?” Untuk ide baru, tawarkan catat saja atau catat dan kerjakan. Untuk item selesai, tawarkan verifikasi atau perluasan.
4. Sesudah disetujui, gunakan kembali ID yang ada. Untuk cakupan baru, ambil nomor kosong berikutnya pada fase terkait tanpa menomori ulang. Catat cabang dan lingkup saat mulai. Periksa ulang baris dan file terkait sebelum menyimpan bila ada pekerjaan paralel.
5. Setelah perubahan, jalankan pemeriksaan [validasi](validasi.md). Perbarui baris yang sama dengan tanggal, hasil, bukti dan sisa pekerjaan. Bila aturan tugas membatasi file yang boleh diedit, berikan usulan pembaruan di laporan. Jangan menandai selesai atas dasar rencana.

## Satu tempat untuk setiap informasi

- **Status produk** hanya di baris ID pada file fase atau validasi. Kolom terakhir memuat konteks awal dan kemudian bukti terbaru. Jangan buat daftar centang kedua di sini.
- **Riwayat teknis 3D** tetap di [docs/PROGRESS-3D.md](../PROGRESS-3D.md). Tambahkan catatan bertanggal dan ID saat diizinkan. Tautkan bagian itu dari baris roadmap. Detail per sirkuit, hasil pengukuran, keputusan dan riwayat cabang cukup di sana. Baca entri terbaru per topik karena ringkasan awal dapat tertinggal. Templat playbook untuk proyek lain tidak membuat log baru di Slipstream.
- **Implementasi aktual** diperiksa pada cabang aktif. Bedakan perubahan lokal, commit, merge dan versi live. Jangan menganggap pekerjaan sudah dirilis. Persetujuan roadmap tidak mengizinkan merge atau deploy.

| Status | Arti |
|---|---|
| Rencana | Usulan disetujui secara produk, implementasi perlu dicek saat diambil |
| Lanjutan | Sebagian kemampuan sudah ada. Kerjakan selisihnya saja |
| Periksa | Ada risiko, status usang atau bukti yang perlu dikonfirmasi |
| Aktif | Sedang dikerjakan. Cantumkan cabang dan ruang lingkup |
| Terhambat | Catat penghalang dan syarat untuk melanjutkan |
| Verifikasi | Implementasi tersedia, sebagian pemeriksaan masih tertunda |
| Selesai | Kriteria terpenuhi, sudah digabung ke `main`, dan bukti pemeriksaan tercatat |
| Ditunda | Dihentikan sementara oleh pemilik. Catat alasan dan syarat untuk lanjut |
| Dibatalkan | Tidak dikerjakan lagi. Catat alasan singkat |

Contoh isi kolom terakhir saat serah terima — `YYYY-MM-DD · cabang/commit · tes yang lulus · belum diuji di Safari · langkah berikutnya`.

## Status deployment

Status deploy terpisah dari status fitur: `—` (tidak ada yang dirilis), `Pending` (sudah digabung, belum diterbitkan), `Live` (sudah di produksi), `Failed` (deploy gagal), `Rolled back` (dikembalikan). Tulis di kolom bukti dengan awalan `Deploy:`, misalnya `Deploy: Pending · commit abc1234`. Deploy hanya setelah persetujuan pemilik.

## Keputusan dan pertanyaan terbuka

Keputusan penting tentang arsitektur, cakupan, data atau aset dicatat sebagai ADR di [docs/decisions](../decisions/README.md). Riwayat teknis 3D tetap di [PROGRESS-3D](../PROGRESS-3D.md).

Pertanyaan untuk pemilik tercatat di sini, bukan di file fase. Keduanya sudah dijawab pada 25 Desember 2026:

1. Target usulan di [V03](validasi.md) (jumlah peserta dan waktu per tugas) disetujui tanpa perubahan angka, dengan status **Usulan**. Validasi dengan uji pengguna masih terbuka.
2. Keputusan di [PROGRESS-3D § Keputusan](../PROGRESS-3D.md) dipindah ke ADR [DEC-001 sampai DEC-004](../decisions/README.md). Ringkasan tetap di log dengan tautan ke ADR.

## Format laporan progres

Saat diminta progres, jawab dengan urutan: (1) jumlah ID per status, (2) yang terakhir dikerjakan dengan tanggal dan commit, (3) yang menghambat, (4) yang berikutnya. Angka diambil dari tabel fase, bukan dari ingatan.

Ringkasan per status dihitung otomatis dari tabel fase oleh `pnpm roadmap`, jadi tidak ditulis ulang di sini. Status awal berasal dari audit 25 Desember 2026. Audit mencakup kode lokal, screenshot dokumentasi dan tes otomatis. FPS HP, baterai, aksesibilitas penuh dan pengalaman pemula belum diukur langsung.
