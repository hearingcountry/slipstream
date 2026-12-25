# 13. Selesai: Git, lisensi, dan daftar periksa

[Daftar isi](../README.md) · [← 12-checks](12-checks.md) · [14-practice →](14-practice.md)

## Git, PR, dan rilis

- Satu sirkuit, satu branch: `feat/3d-<nama>`.
- Commit kecil dengan pola yang sudah dipakai: `feat(3d): ...`, `fix(3d): ...`, `docs(3d): ...`.
- **Jangan** ikutkan `.cache/`, `console.log`, atau venue percobaan.
- Isi PR sesuai templat. Sertakan foto helikopter dan kamera kejar, hasil cek jalan bersih, draw call, dan FPS beserta perangkatnya.
- Tulis juga yang masih lemah. Jangan menyebut "selesai" untuk yang belum diuji.
- **Merge dan deploy hanya dengan izin pemilik.** Merge tidak otomatis menayangkan situs. Deploy memakai `pnpm run deploy`.
- Tambahkan sirkuitmu ke [PROGRESS-3D.md](../../PROGRESS-3D.md).

## Lisensi dan merek

- **Jangan menyalin** kode, model, tekstur, atau suara dari repo atau game lain tanpa izin tertulis dan catatan di [DATA.md](../../DATA.md#sources-and-credits). Belajar dari tampilannya boleh.
- **Izin dari pembuat game belum tentu mencakup isinya.** Repo Monaco Opus dan Astra memakai data OpenStreetMap (lisensi ODbL, nama sumber wajib terlihat di aplikasi), foto udara IGN, dan aset lain dengan lisensi masing-masing. Baca berkas kreditnya per aset sebelum memindahkan apa pun. Yang kita ambil dari Astra tercatat di [NOTICE.md](../../../NOTICE.md).
- **Peta dari Resep L** adalah data OpenStreetMap. Tulisan sumber di bawah layar harus tetap terlihat, dan berkas di `public/3d/` tetap berlisensi ODbL.
- Utamakan yang prosedural. Kalau butuh aset, pakai CC0 atau atribusi, dan catat nama, pembuat, tautan, dan lisensinya **saat itu juga**.
- **Tidak ada merek, logo, atau nama sponsor asli** di papan, gedung, kapal, atau mobil.
- Bangunan terkenal dibuat dengan bentuk kita sendiri yang mengingatkan pada aslinya. Jangan menulis nama hotel atau perusahaan aslinya.
- Peta, foto, dan artikel boleh dipakai untuk riset. Tulis sumbernya di komentar atas berkas venue. Fotonya jangan dimasukkan ke repo.

## Daftar periksa sebelum selesai

**Riset**
- [ ] Ciri khas 3 sampai 5 tertulis di atas berkas, beserta sumbernya
- [ ] Orang yang tahu F1 bisa menebak sirkuitnya dari satu gambar tanpa nama

**Data**
- [ ] `SCENERY`, `RACE_LIGHT`, dan tabel lintasan sudah benar
- [ ] Letak benda memakai tikungan atau peta yang dipaskan
- [ ] Sudah dicoba di minimal dua musim, kalau datanya ada

**Tampilan**
- [ ] Belakang pagar terisi sepanjang lap
- [ ] Atap bagus dari helikopter
- [ ] Mobil tidak pernah tertutup bangunan lebih dari sekejap
- [ ] Tidak ada garis atau retakan di aspal
- [ ] Tidak ada yang melayang, terkubur, atau saling menembus
- [ ] Kalau malam: jalan terang merata, langit tidak biru, papan menyala
- [ ] Tidak ada merek asli

**Teknis**
- [ ] `pnpm typecheck` lolos
- [ ] `pnpm check:3d` lolos
- [ ] Cek jalan bersih lolos dengan `.cache/<nama>.json`
- [ ] `pnpm build` lolos
- [ ] `measure`: draw call, segitiga, dan mobil tertutup sesuai [12-checks](12-checks.md)
- [ ] FPS diukur, dan p95 dicatat
- [ ] Console bersih, juga setelah pindah sirkuit dan kembali
- [ ] `console.log` dan kode percobaan sudah dihapus, termasuk `else console.log` dari Resep J dan K
- [ ] Monaco dan Marina Bay tidak berubah, kalau kamu menyentuh berkas bersama

**Serah terima**
- [ ] Foto dari helikopter dan kamera kejar ada di PR
- [ ] Yang masih lemah ditulis dengan jujur
- [ ] Sumber dan lisensi tercatat
