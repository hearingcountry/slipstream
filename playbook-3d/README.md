# Playbook 3D

Cara kerja untuk membuat atau memoles halaman 3D di web sampai terlihat meyakinkan, tidak glitch, dan tetap lancar. Isinya dari pengerjaan halaman 3D Slipstream, tetapi folder ini tidak bergantung ke projek itu.

## Isi

| File | Untuk apa |
|---|---|
| [PROMPT.md](PROMPT.md) | Prompt utama. Isi bagian `{{...}}`, lalu tempel ke agen. |
| [RULES.md](RULES.md) | Aturan kualitas: tidak glitch, performa, suara, aset, cara mengetes. |
| [BRIEFS.md](BRIEFS.md) | Prompt untuk subagen pembuat dan subagen pengkritik. |
| [PROGRESS.template.md](PROGRESS.template.md) | Templat catatan kemajuan. |
| [tools/shot.mjs](tools/shot.mjs) | Screenshot, FPS, cek overflow, dan bingkai berurutan. Tanpa dependensi. |

## Memakai di projek lain

1. Salin folder `playbook-3d/` ke projek baru.
2. Salin `PROGRESS.template.md` menjadi `docs/PROGRESS.md` di projek itu.
3. Isi semua `{{...}}` di `PROMPT.md`. Yang paling berpengaruh: **referensi**, **yang masih lemah**, dan **yang tidak boleh rusak**.
4. Tambahkan baris ini ke `CLAUDE.md` atau `AGENTS.md` projek itu, supaya aturannya selalu terbaca:

   ```
   Untuk pekerjaan 3D, baca playbook-3d/RULES.md sebelum mengubah kode dan catat kemajuan di docs/PROGRESS.md.
   ```

5. Pasang pengait tes di halaman 3D (lihat di bawah), lalu tempel isi `PROMPT.md` ke agen.

## Pengait tes di halaman

Agar bisa diuji otomatis, halaman menyediakan satu objek global:

```js
window.__scene3d = {
  seek(detik) {},        // lompat ke waktu tertentu, lalu gambar
  getDuration() {},      // panjang adegan dalam detik
  setCamera(nama) {},    // pindah kamera tanpa animasi
};
```

Nama lain boleh, isi lewat variabel `HOOK`.

## Memakai alat tes

Butuh Node 22 ke atas dan Google Chrome. Jalankan servernya dulu.

```bash
# GPU yang dipakai, screenshot dari dua kamera, lalu FPS sepanjang adegan
node playbook-3d/tools/shot.mjs http://localhost:5173/scene out 1440x810 \
  gpu "belakang=scene.seek(12);scene.setCamera('chase')" "atas=scene.setCamera('orbit')" fps

# 60 bingkai berurutan mulai detik ke-9, 30 per detik, untuk mencari kedipan
node playbook-3d/tools/shot.mjs http://localhost:5173/scene out 1440x810 clip:9:60

# Ukuran HP
node playbook-3d/tools/shot.mjs http://localhost:5173/scene out 390x844 "hp=await sleep(500)"
```

Kode keluarnya 1 bila halaman melempar error, mencatat `console.error`, langkahnya gagal, atau ada overflow mendatar. Di Git Bash (Windows), tulis URL lengkap agar path tidak diubah.

Merangkai bingkai menjadi klip:

```bash
ffmpeg -framerate 30 -i out/clip-%04d.jpg -c:v libx264 -pix_fmt yuv420p klip.mp4
```
