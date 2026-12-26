# DEC-008 · Nama ban diterjemahkan, nama negara dari data mengikuti bahasa, Driver of the Day tetap

- Status: Diterima (Accepted). Pemilik boleh membatalkannya
- Tanggal: 2026-12-26
- Terkait: [P09](../roadmap/02-pemula.md) (kriteria P09.5), [DEC-006](DEC-006-istilah-f1-serapan-bahasa-indonesia.md), [DEC-007](DEC-007-waktu-lap-koma-desimal.md)
- Keputusan:
  1. **Ban:** kompon ditulis lunak, sedang, keras (intermediate dan basah untuk ban hujan) di semua layar Indonesia. Kartu strategi, simulator, legenda keausan ban dan tab lain memakai satu sumber: `compoundName()`. Huruf S/M/H pada lencana dan alokasi Pirelli (C1–C5) tidak berubah.
  2. **Negara dari data:** nama negara berbahasa Inggris dari data (misalnya "United Arab Emirates" di header balapan) dipetakan lewat tabel kode wilayah ISO ke `Intl.DisplayNames('id')` ("Uni Emirat Arab"). Nama yang tidak ada di tabel tampil apa adanya. Fungsinya `localizeCountry` di `src/client/lib/country-name.ts`.
  3. **"Driver of the Day":** tetap dalam bentuk Inggris sebagai nama penghargaan resmi F1. Judul kartunya diberi penjelasan Indonesia ("Driver of the Day — Voting penggemar").
- Alasan: DEC-006 mempertahankan istilah Inggris hanya bila terjemahannya bentrok dengan kata lain di aplikasi (lap vs putaran) atau tidak lazim. Nama ban tidak bentrok, "lunak/sedang/keras" sudah dipakai di tab Hasil, Strategi dan alokasi Pirelli sejak P09.4, dan lebih mudah dipahami pemula. Jadi satu kosakata diterjemahkan, bukan dua kosakata dicampur. Nama negara adalah nama baku yang punya padanan Indonesia resmi, jadi Intl cukup tanpa daftar tulisan tangan. "Driver of the Day" adalah nama merek penghargaan yang dipakai media F1 Indonesia apa adanya.
- Konsekuensi: `check:i18n` memastikan kartu strategi dan tab lain sepakat soal nama ban, dan menguji `localizeCountry`. Nama GP, sirkuit, tim dan pembalap dari data tidak diterjemahkan. Halaman dossier pembalap dan konstruktor belum bahasa Indonesia, jadi negaranya belum diterjemahkan di sana. Bila pemilik lebih suka "soft/medium/hard", ubah tiga nilai `race.compound.*` dan `strategist.compound.*`.
- Menggantikan: Tidak ada
