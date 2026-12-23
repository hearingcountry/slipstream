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

## Tinggi lintasan dan trackside (23 Desember 2026, cabang improve-circuit-elevation-realism)

- Tinggi jalan memang dari GPS telemetri dan skalanya benar (Spa 102 m, Spielberg 63 m, Interlagos 43 m, Suzuka 40 m). Perbaikan: median 5 bingkai membuang lonjakan GPS, pengangkatan hanya untuk lintasan di bawah 30 m (maks 1,4x), mobil mengikuti jalan yang sudah dihaluskan.
- Kemiringan tikungan (`BANKED_CORNERS`): Zandvoort T3/T14 18 derajat, Mexico T17 sekitar 10, Monza T11 sekitar 4 (dua terakhir perkiraan).
- Kerb menonjol 5 cm, zona pengereman gelap dari kecepatan lap, pagar dan kerb ikut kemiringan.
- Zandvoort: bukit pasir bergaris sempit dengan dinding lebih tinggi di sisi laut, rumpun marram dan semak rendah.
