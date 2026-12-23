# Kemajuan: halaman 3D circuit

Terakhir diperbarui: 22 Desember 2026. Cara kerja dan aturannya ada di [playbook-3d](../playbook-3d/README.md).

## Status

| | |
|---|---|
| Branch / PR | `feat/3d-realistic`, [PR #10](https://github.com/hearingcountry/slipstream/pull/10), belum di-merge |
| Versi live | `bea5c4c8`, sama dengan commit `6dd3ce7` |
| Kembali ke versi lama | `npx wrangler rollback 2169c12b-c0c3-44c5-ba7a-dcf16ed10e7d` |

## Belum selesai

Urut dari yang paling penting.

- [ ] **Merge PR #10.** Selama belum, deploy dari `main` akan mengembalikan versi lama.
- [ ] **Detail 20 sirkuit lain di musim 2026.** Sekarang memakai pemandangan umum. Satu berkas `nightflight-venue-<nama>.ts` per sirkuit, contohnya Spa, Monaco, dan Singapura. Kerjakan tiga sekaligus.
- [ ] **Raidillon di Spa** belum menonjol dari tampilan Circuit. Coba kamera awal yang lebih rendah dan menghadap tanjakan.
- [ ] **Penonton Monaco** masih sedikit di tribun. Yacht sudah terisi (dicek 23 Desember).
- [ ] **Dinding bunga Monaco** buram dari dekat.
- [ ] **Tepi trotoar Singapura** agak bergelombang dari atas. Topengnya 1,3 m per piksel.
- [ ] **Mobil** masih polos: belum ada nomor atau grafis buatan sendiri.

## Belum diuji

- [ ] Suara dengan telinga. Baru diukur: tidak ada pemotongan sinyal, dan hening saat mati atau jeda. V8 dan V10 diturunkan nadanya dan diberi bodi bass setelah dinilai melengking; belum didengar.
- [ ] HP fisik. Baru simulasi ukuran layar di Chrome.
- [ ] Layar penuh.
- [ ] Semua ronde musim 2022–2025. Baru enam ronde yang dibuka.

## Sudah selesai

- [x] Rute 3D aktif lagi, navlist kembali, combobox sirkuit, tata letak HP
- [x] Gerak mobil halus mengikuti kecepatan telemetri
- [x] Default 1 mobil, mode Battle dan Top 10 dengan mobil bayangan
- [x] Suara mesin V6, V8, V10 disintesis langsung (`03b55be`)
- [x] Spa, Monaco, Singapura versi detail (`e0743b0`, `f8fb93b`, `d3d56f9`)
- [x] Putaran perbaikan setelah kritik: trek, mobil, cahaya malam, kamera battle (`6dd3ce7` dan commit sebelumnya)
- [x] Deploy dan uji situs live
- [x] Malam Lusail dan Las Vegas: `moon` 0.14 di `nightflight-scenery.ts` (sebelumnya tidak diisi sehingga cahaya bulan penuh)

## Performa

Build produksi, satu putaran, 1440×810, GPU bawaan AMD Radeon, 22 Desember 2026.

| Sirkuit | FPS |
|---|---|
| Qatar | 120 |
| Singapura | 115 |
| Monaco | 96 |
| Austin | 96 |
| Austria | 85 |
| Kanada | 80 |
| Spa | 73 (95 diukur ulang 23 Desember, dev server) |
| Monza | 63 (91 diukur ulang 23 Desember, dev server) |

## Keputusan

- WebGL2, shader, dan AudioWorklet. WebGPU dan WASM tidak dipakai karena belum ada kebutuhan yang terukur.
- GP Bahrain 2026 memang digelar di Sepang, Malaysia. Datanya benar.
- Tanpa logo tim atau sponsor asli.
- Bangunan sekitar trek adalah gambaran gaya, bukan hasil survei.

## Menjaga mesin 2 vCPU tidak overload

- Perintah berat (typecheck, build, screenshot) dibungkus `scripts/heavy.sh`: satu job per slot, prioritas CPU rendah. Contoh: `scripts/heavy.sh pnpm typecheck`. Naikkan `HEAVY_SLOTS` hanya jika mesin sudah punya lebih banyak core.
- Satu Vite dev server di port 5173 cukup. Jangan menyalakan server tambahan per agen.
- Maksimal dua agen paralel. Screenshot dijalankan berurutan lewat `~/.cache/shot.lock`.
- Rekomendasi hardware: 8 vCPU dan 16 GB RAM untuk pola kerja ini.

## Yang masih terbuka

- Dicek ulang 23 Desember 2026 (tampilan Circuit dan Chase): Yas Marina, Melbourne, Mexico City, dan Spielberg sudah wajar. Baku dikeringkan (tanah beige, pohon 1100→450); bercak hijau dari atas masih ada.
- Deploy ke Cloudflare belum jalan: login OAuth dari browser ini ditolak ("unsupported browser").

## Tanda tanda tangan sirkuit: Las Vegas, Jeddah, Lusail, Baku, Madring (23 Desember 2026)

Branch `t3/enhance-circuit-signatures-3`. FPS diukur di dev server (bukan build produksi), 1440×810, GPU bawaan AMD Radeon, kamera Circuit: Las Vegas 94, Jeddah 70 (p95 33 ms), Lusail 86, Baku 66 (p95 33 ms), Madring 104. Screenshot dilihat untuk tiga kamera tiap sirkuit; klip bingkai berurutan hanya untuk Las Vegas (kamera Chase, ukuran berkas bingkai berubah mulus, tidak ada kedipan).

- [x] **Las Vegas**: kubah LED ala Sphere di dalam loop (dari tikungan 8; planet, mata, gelombang neon bergantian 12 dtk), piramida kaca dengan sinar ke langit, dua menara emas, menara jarum, bianglala, danau air mancur dengan semprotan beranimasi dan lampu warna, papan neon vertikal di fasad hotel. Tanah gurun, bukan rumput.
- [x] **Jeddah** (berkas baru, ronde 5 musim 2025; Jeddah tidak ada di kalender 2026): garis pantai mengikuti sisi barat lap, promenade Corniche dengan palem dan lampu, pancuran setinggi 300 m dan masjid paviliun di atas tiang di laut (dari tikungan 20 dan 16), garis langit menara dengan satu menara runcing, blok pit dan paddock di lintasan lurus start.
- [x] **Lusail**: tiang lampu tiap 80 m (dulu 260 m) dengan kolam cahaya di tanah, tribun utama bertutup dengan sisi bawah atap menyala, blok paddock di belakang garasi, stadion dan menara dipindah dari 3,3 km ke sekitar radius+900 supaya masuk kamera Circuit.
- [x] **Baku**: blok bangunan limestone sedang di sekitar tembok (dulu kosong), blok ala Government House dengan barisan tiang dan kubah dekat tikungan 1-2, alun-alun air mancur di dekat tikungan 5, tiang bendera di ujung lintasan lurus pantai, tanah kering tanpa bercak rumput.
- [x] **Madring**: gugusan empat menara dan dua menara miring di cakrawala, ditempatkan dari pusat dan radius lap. Aula IFEMA dan tikungan Monumental sudah ada sebelumnya.
- Belum diperiksa: build produksi, klip bingkai selain Las Vegas, tiang bendera dan blok Government House di Baku (kamera tidak mengarah ke sana), menara kembar Madring (hampir tak terlihat berkat kabut), suara, HP.
