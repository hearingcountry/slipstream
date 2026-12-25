# DEC-005 · Penurunan kualitas otomatis hanya membatasi sesi

- Status: Diterima (Accepted)
- Tanggal: 2026-12-25
- Terkait: [S01](../roadmap/03-sirkuit.md) (kriteria S01.3), [riwayat 3D § S01](../PROGRESS-3D.md)
- Keputusan: Saat bingkai terlalu lambat (rata-rata di atas sekitar 33 ms selama 3 detik), kanvas turun satu preset di bawah pilihan pengguna dan menampilkan catatan. Setelah 20 detik bingkai rata-rata di bawah sekitar 20 ms, kanvas naik satu preset. Batas ini hanya berlaku untuk sesi halaman. Pilihan yang tersimpan tidak diubah. Jika naik gagal (lambat lagi dalam 3 detik pertama), kanvas tidak naik lagi sampai halaman dimuat ulang atau pengguna memilih sendiri.
- Alasan: Pengguna sudah memilih kualitas, jadi pilihan itu tidak boleh berubah diam-diam. Pengurangan yang terlihat dan bisa dibatalkan lebih jujur daripada menurunkan kualitas tanpa kabar. Naik turun yang cepat membuat kanvas dipasang ulang terus, dan itu terasa lebih buruk daripada satu preset lebih rendah.
- Konsekuensi: Ada dua lapis penurunan. Lapis dalam kanvas (blur, MSAA 2x, skala resolusi) sudah ada sebelumnya dan tidak naik lagi. Lapis preset ini memasang ulang kanvas di lap yang sedang tampil. Ambang 30 fps dan 50 fps adalah perkiraan, belum diukur di HP. Pemulihan belum terlihat di browser pada mesin uji, karena bingkai di sana jauh lebih lambat dari 20 ms.
- Menggantikan: Tidak ada
