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

- Melbourne (branch `t3/enhance-circuit-signatures`, 23 Desember 2026): danau mengisi tengah lap, dibentuk dari lintasan nyata (garis telemetri lama memotong trek), dengan pohon di tepi, jalan setapak tepi danau, dermaga dan gudang perahu. Dicek di Circuit, Top, Heli dan Chase; 94 fps di 1440x810 (dev server, AMD Radeon). Belum dicek: dermaga dari dekat, bingkai berurutan, kritik art director. Sirkuit lain pada daftar prioritas belum dikerjakan.
- Dicek ulang 23 Desember 2026 (tampilan Circuit dan Chase): Yas Marina, Melbourne, Mexico City, dan Spielberg sudah wajar. Baku dikeringkan (tanah beige, pohon 1100→450); bercak hijau dari atas masih ada.
- Deploy ke Cloudflare belum jalan: login OAuth dari browser ini ditolak ("unsupported browser").
- Suzuka, Interlagos, Austin, Montreal, Monza (branch `t3/enhance-circuit-signatures`, 23 Desember 2026, dicek di Circuit, Heli dan Chase pada bingkai tunggal): Suzuka dan Austin dulu memasang tribun/pit di "lurusan terpanjang" (lurusan belakang) bukan lurusan start; sekarang mengikuti lurusan yang memuat garis start, dan titik tengah zona yang melewati garis dihitung benar. Suzuka: kincir ria di belakang tribun utama, gedung pit berjeda. Interlagos: tanah naik 80–130 m di sekeliling sirkuit (efek mangkuk, tipis dari kamera Circuit). Austin: semak dan juniper lebih rapat dan besar. Montreal: Biosphere kubah geodesik (sebelumnya bola putih), papan "Bienvenue au Québec" menempel di tembok (sebelumnya mencuat ke atas trek). Monza: sisa banking beton di belakang Curva Grande dan Parabolica (halus dari atas). Belum terukur andal: FPS Suzuka 40–89 saat mesin dipakai banyak agen sekaligus, tanpa baseline sebelum perubahan. Kritik art director (sekali putaran) menyebut tekstur tanah Austin berpiksel, Monza tanpa penanda yang jelas dari atas, dan latar kota Melbourne/Interlagos masih tipis.
