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

## Signature detail per sirkuit (cabang t3/enhance-circuit-signatures-2)

- Yas Marina (23 Des 2026): hotel dengan podium dan menara bertingkat, marina dengan dermaga dan kapal pesiar (`nightflight-boats.ts`), kincir ria, atap cangkang merah tiga cuping dengan menara peluncur dan loop roller coaster. Dicek: orbit, chase, 76 fps rata-rata (p95 24,9 ms) di 1440x810, dev server. Terowongan pit exit belum dibuat. Data pit lane kosong untuk musim ini, jadi atap dan paddock dipasang pada garis start/finish.
- Miami (23 Des 2026): stadion oval dengan tribun tiga warna, lapangan, menara lampu (sebelumnya tidak muncul karena tidak ada tempat yang cocok; sekarang dicari di sepanjang lintasan lurus terpanjang); marina palsu di dalam tikungan 8 dengan dermaga, kapal, dan paviliun; tribun di tikungan 11 dan 13. Dicek: orbit saja; chase dan FPS belum diukur.
- Mexico City (23 Des 2026): laguna di infield (dicari dari lintasan, dasar dikeruk di `shape`), tribun besar di tikungan 17 (Peralta), 16 dan 1, menara lampu stadion di sepanjang Foro Sol, hutan lebih jarang, lebih banyak rumah. Dicek: orbit dan chase satu posisi; Peralta tidak miring (builder lintasan bukan milik saya); tribun 17 belum terlihat dari dekat; FPS belum diukur.
- Shanghai (23 Des 2026): menara kontrol di atas gedung pit, tribun bergelombang dengan lentera merah mengelilingi bagian luar tikungan 1-2 (siput). Danau, jembatan, dan paviliun sudah ada sebelumnya. Dicek: orbit dan heli dekat lap 3 persen; tribun siput dilihat dari jauh saja, atap lengkungnya belum dinilai dari dekat; FPS belum diukur.
- Sepang (23 Des 2026): satu tribun panjang (220 m) di bawah kanopi kembar berbentuk kelopak dengan menara di tengah, deretan palem hias di sepanjang lintasan lurus. Dicek: orbit dan chase; dari bawah, kanopi tampak gelap; FPS diukur bersama Miami (lihat di bawah).
- Putaran penyempurnaan setelah kritik (23 Des 2026): hotel Yas lebih tinggi (64 dan 82 m) dan menara generik dikurangi (`city` 90 ke 28), hutan Mexico City dan Miami lebih jarang, gudang Shanghai 70 ke 32 dan garis tribun lebih lembut, daun palem Sepang lebih penuh. FPS dev server 1440x810: Miami 97, Sepang 63 (kanvas turun ke 953x648), Shanghai 69 (953x648), Mexico City 61, Yas 76; p95 sekitar 25 ms, belum dibandingkan dengan sebelum perubahan, dan build produksi belum diuji.
