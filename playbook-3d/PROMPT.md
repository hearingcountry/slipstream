# Prompt utama

Isi `{{...}}`, hapus baris yang tidak relevan, lalu tempel ke agen.

```text
Baca playbook-3d/RULES.md dulu. Semua aturan di sana berlaku.

TUGAS
{{Buat / Poles}} {{halaman atau adegan 3D, beserta rutenya}} sampai {{orang yang sehari-hari mengerjakan hal ini, misalnya pembuat game balap}} terkesan melihatnya.

Kerjakan dengan tenang, waktunya cukup. Saya tidak ada untuk menjawab pertanyaan, jadi ambil sendiri keputusan kreatifnya. {{Boleh / Jangan}} memakai subagen.

MULAI DARI REFERENSI
Pelajari foto dan rekaman benda atau tempat aslinya sebelum mengubah apa pun. Fokus ke:
- {{subjek 1: ciri yang membuatnya langsung dikenali}}
- {{subjek 2: ...}}
- {{subjek 3: ...}}
Catat ciri khas tiap subjek, bandingkan dengan yang ada sekarang, lalu simpan screenshot "sebelum". Buat dulu versi kasar yang jalan dari awal sampai akhir.

LALU HABISKAN SEBAGIAN BESAR WAKTU UNTUK MENGAMATI DAN MEMPERBAIKI
Ambil screenshot dari semua kamera ({{daftar kamera}}) dan semua suasana ({{siang, senja, malam}}). Perbesar, bandingkan dengan referensi, perbaiki yang paling jelek dulu, lalu periksa lagi.

Yang menurut saya masih lemah:
- {{contoh: pohon bentuknya mirip semua}}
- {{contoh: permukaan terlalu mulus}}
Saya memperhatikan detail kecil. Satu benda latar yang terlihat palsu sudah merusak kesan. Kalau sesuatu masih tidak pas setelah beberapa kali disesuaikan, buang dan buat ulang.

PERIKSA GERAKANNYA
Ambil bingkai berurutan saat {{gerakan penting, misalnya mengerem dan menikung}}. Cari semua gejala di bagian "Tidak boleh glitch" pada RULES.md. Periksa juga saat adegan berulang dan saat ganti {{objek utama}}.

COBA SEPERTI PENGGUNA
Di laptop dan ukuran HP (tegak dan miring): {{daftar tindakan pengguna}}.

BATASAN
- Lancar: target {{60}} fps di {{perangkat}} pada {{1440x810}}. Ukur sebelum dan sesudah.
- Jangan rusak yang sudah jalan: {{daftar}}.
- Aset luar harus berlisensi bebas atau atribusi, kreditnya masuk {{NOTICE.md}}. Jangan pakai logo atau merek asli.
- Berkas baru paling banyak {{400 KB}}.
- Kerjakan di branch dengan commit kecil, lalu buka pull request. Jangan merge atau deploy tanpa izin saya.

SAAT KAMU MERASA SELESAI
Anggap itu draf pertama. Minta subagen baru mengkritik bingkai-bingkainya memakai brief "Pengkritik" di playbook-3d/BRIEFS.md. Lalu lakukan satu putaran penyempurnaan penuh lagi.

HASIL AKHIR
- Screenshot {{2560x1440}} dari tiap subjek
- Perbandingan sebelum dan sesudah
- Satu klip pendek {{momen penting}}
Periksa sendiri semuanya. Perbarui docs/PROGRESS.md, lalu beri tahu saya bagian mana yang masih lemah dan apa yang tidak bisa kamu periksa.
```

## Contoh isian dari Slipstream

| Bagian | Isinya |
|---|---|
| Tugas | Poles halaman "3D circuit" sampai pembuat game balap atau grafis siaran F1 terkesan |
| Referensi | Spa: hutan, bukit, Eau Rouge. Monaco: jalan sempit, gedung rapat, pelabuhan. Singapura: malam, lampu sorot, gedung kota |
| Yang lemah | Pohon mirip semua, gedung berupa kotak, bukit terlalu mulus, mobil satu warna, mobil bayangan seperti jaring kawat |
| Tindakan pengguna | Ganti sirkuit lewat combobox, ganti pembalap, mulai battle, geser posisi lap, ganti kamera, nyalakan suara, layar penuh, kembali |
| Tidak boleh rusak | Gerak mobil dari telemetri, selisih battle, default 1 mobil, navlist, combobox |

Tiga subjek yang sangat berbeda lebih baik daripada semuanya sekaligus. Perbaikan yang berlaku umum bisa diterapkan ke sisanya setelah itu.
