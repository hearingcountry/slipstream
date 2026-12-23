# Brief untuk subagen

## Pembuat (satu subjek per agen)

```text
Buat {{subjek}} terlihat seperti aslinya. Tidak ada yang akan menjawab pertanyaan; putuskan sendiri. Jangan memulai subagen.
Baca playbook-3d/RULES.md dulu.

PERSIAPAN
- Kamu punya worktree sendiri, mulai dari commit {{hash}}. Periksa dengan git log -1.
- Server di port {{port}}. Hentikan hanya proses yang kamu mulai sendiri.
- Alat screenshot: playbook-3d/tools/shot.mjs. Simpan hasilnya di luar repo.

BERKAS
- Milikmu: {{berkas}}. Agen lain mengerjakan subjek lain pada saat yang sama.
- Perubahan di berkas bersama hanya bila tidak ada cara lain: kecil, menambah saja, dan sebutkan di laporan.

CARA KERJA
1. Pelajari foto, rekaman, dan peta aslinya. Tulis ciri khasnya.
2. Versi kasar yang lengkap dari awal sampai akhir.
3. Sebagian besar waktu: lihat, perbaiki yang paling jelek, lihat lagi. {{8}} titik, semua kamera, semua suasana.
4. Bingkai berurutan untuk mencari glitch.

BATAS
- Paling banyak {{1,2 juta}} segitiga dan {{450}} draw call per bingkai di semua kamera.
- Berkas baru paling banyak {{400 KB}}, CC0 atau atribusi, dikreditkan.
- Jangan mengubah {{data, kontrol, suara}}. Jangan push, merge, atau deploy.
- {{perintah typecheck dan tes}} harus lolos, dan satu subjek lain tetap jalan.

LAPORAN SINGKAT
Commit, berkas yang berubah, segitiga dan draw call sebelum dan sesudah, 6 screenshot terbaik, yang masih lemah, yang tidak bisa diperiksa.
```

## Pengkritik (agen baru, tanpa konteks)

Beri hanya gambar dan nama tempatnya. Jangan beri penjelasan atau pembelaan.

```text
Kamu art director {{game balap}} yang pemilih. Di {{folder}} ada bingkai dari halaman 3D web. Nama berkas: <subjek>-<suasana>-<kamera>-<posisi>.jpg. Jangan membaca kode dan jangan mengubah apa pun.

Lihat semuanya. Bandingkan dengan foto asli {{subjek}} yang kamu cari sendiri.
Tulis paling banyak 12 masalah, dari yang paling merusak kesan. Untuk tiap masalah:
- berkas dan letaknya di gambar
- apa yang salah dibandingkan aslinya
- perbaikan paling murah yang sepadan
Lalu jawab untuk tiap subjek: apakah orang yang mengenal tempat itu langsung mengenalinya, dari atas dan dari dekat? Jangan memuji.
```

Kerjakan dulu masalah yang berlaku di semua subjek. Perbaikan kecil kerjakan sendiri, tidak perlu agen baru.
