# Keputusan (ADR)

Keputusan penting tentang arsitektur, cakupan, data atau aset dicatat satu berkas per keputusan, dengan nama `DEC-NNN-judul-singkat.md` dan nomor berurutan (DEC-001, DEC-002, ...). Keputusan yang sudah tidak berlaku tidak dihapus. Ubah statusnya, lalu tulis keputusan pengganti di kolom Menggantikan.

Riwayat teknis 3D tetap di [PROGRESS-3D](../PROGRESS-3D.md). Ringkasan keputusan 3D di sana menautkan ke ADR di folder ini.

## Templat

```markdown
# DEC-NNN · Judul singkat

- Status: Diusulkan | Diterima (Accepted) | Ditolak | Digantikan oleh DEC-NNN
- Tanggal: YYYY-MM-DD, atau "tanggal tidak tercatat" bila sumbernya tidak memuat tanggal
- Terkait: ID roadmap atau bagian riwayat yang relevan
- Keputusan: apa yang diputuskan, dalam satu atau dua kalimat
- Alasan: data, batasan atau tujuan produk yang mendasarinya
- Konsekuensi: yang berubah, termasuk biaya dan risiko
- Menggantikan: Tidak ada atau DEC-NNN
```

## Daftar

Keempat keputusan berasal dari bagian § Keputusan di PROGRESS-3D. Bagian itu tidak memuat tanggal, jadi tanggalnya dicatat sebagai "tanggal tidak tercatat".

| ADR | Status | Tanggal |
|---|---|---|
| [DEC-001 · WebGL2, shader, dan AudioWorklet](DEC-001-webgl2-shader-audioworklet.md) | Diterima (Accepted) | tanggal tidak tercatat |
| [DEC-002 · Data GP Bahrain 2026 mengikuti Sepang](DEC-002-data-bahrain-sepang.md) | Diterima (Accepted) | tanggal tidak tercatat |
| [DEC-003 · Tanpa logo tim atau sponsor asli](DEC-003-tanpa-logo-tim-sponsor.md) | Diterima (Accepted) | tanggal tidak tercatat |
| [DEC-004 · Bangunan sekitar trek adalah gambaran gaya](DEC-004-bangunan-gambaran-gaya.md) | Diterima (Accepted) | tanggal tidak tercatat |
| [DEC-005 · Penurunan kualitas otomatis hanya membatasi sesi](DEC-005-penurunan-kualitas-sesi.md) | Diterima (Accepted) | 2026-12-25 |
| [DEC-006 · Istilah F1 serapan tetap dalam bentuk Inggris di antarmuka Indonesia](DEC-006-istilah-f1-serapan-bahasa-indonesia.md) | Diterima (Accepted) | 2026-12-26 |
| [DEC-007 · Waktu lap memakai koma desimal di antarmuka Indonesia](DEC-007-waktu-lap-koma-desimal.md) | Diterima (Accepted) | 2026-12-26 |
| [DEC-008 · Nama ban diterjemahkan, nama negara dari data mengikuti bahasa, Driver of the Day tetap](DEC-008-nama-ban-negara-dan-driver-of-the-day.md) | Diterima (Accepted) | 2026-12-26 |
| [DEC-009 · Satu status Reveal bersama untuk mode bebas spoiler](DEC-009-reveal-bersama-bebas-spoiler.md) | Diterima (Accepted) | 2026-12-26 |
