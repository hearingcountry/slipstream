# Kemajuan: halaman 3D circuit

Terakhir diperbarui: 1 Januari 2027. Cara kerja dan aturannya ada di [playbook-3d](../playbook-3d/README.md).

## Status

| | |
|---|---|
| Branch / PR | `feat/3d-realistic`, [PR #10](https://github.com/hearingcountry/slipstream/pull/10), digabung ke `main` di `e37feb2`. Entri terbaru ada di bagian bawah |
| Versi live | Worker `5b00c78a-020c-4520-85e0-d3b25cec9802` (deploy 2026-12-27, memuat semuanya sampai PR #67; `main` di `05e67f9`) |
| Kembali ke versi lama | `npx wrangler rollback aaa14590-8baf-4b6a-b1c5-141141b56f7d` (deploy 2026-12-26, memuat sampai PR #53). Sebelumnya `68fc1966-cbe0-4164-9abf-5f11351b9961` (sampai PR #49) |

## Belum selesai

Urut dari yang paling penting.

- [x] **Merge PR #10.** Digabung di `e37feb2`.
- [ ] **Uji visual dan clearance tiap sirkuit.** Lingkungan khusus tersedia untuk [24 entri registry](#inventaris-detail-s06-28-desember-2026). Verifikasi per sirkuit masih berjalan.
- [x] **Raidillon di Spa**: tampilan Circuit kini mulai dari kamera rendah di belakang T2 menghadap tanjakan (`orbit` di tabel `nightflight-scenery.ts`, dicek 23 Desember, dev server). Biara La Source, perkemahan, halte Bus Stop, bendera di puncak, dan blok busa di Pouhon/Blanchimont ditambahkan tetapi belum dilihat dari dekat.
- [x] **Penonton Monaco**: tribun dipadatkan (satu figur tiap 8 px), penonton di balkon Casino, payung dan tiang bendera di quay Rascasse, yacht diberi tenda, bendera buritan, dan tender (dicek 23 Desember; balkon Casino belum terlihat dari dekat).
- [ ] **Dinding bunga Monaco**: daun dan bunga bulat kini tajam dari dekat (shader), tetapi belum dilihat dari kamera dekat.
- [ ] **Tepi trotoar Singapura** agak bergelombang dari atas. Topengnya 1,3 m per piksel. (Tidak disentuh.) Langit kota kini lebih berwarna: pita LED di puncak menara di atas 110 m, plus kolam renang tak berbatas di skypark hotel (kolam belum terlihat dari dekat).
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
- Silverstone (23 Desember, dev server, dicek dengan screenshot Circuit/Heli/Chase): Wing di sisi pit (dua bilah atap aerofoil), tribun pit straight, tribun Maggotts/Becketts/Chapel/Abbey/Club, empat hangar Hangar Straight, menara kontrol RAF, tiga lapangan tenda. FPS dan klip kedipan belum diukur.
- Spielberg (23 Desember, dev server, screenshot Circuit/Chase/Heli): patung banteng baja di lereng luar T3, gereja desa dengan kubah bawang di tepi mangkuk, rumah dan lumbung Styria beratap pelana, tribun merah-putih-oranye, rumput lebih hijau. Banteng hanya terlihat sebagian dari Chase (tertutup tribun T3); FPS dan klip belum diukur.
- Hungaroring (23 Desember, dev server, screenshot Circuit/Chase): mangkuk bukit lebih tinggi, rumput kering keemasan dengan hutan hanya berupa sabuk (sebelumnya hutan rapat), tribun utama 320 m, tribun tikungan 4/8/12, bendera tiga warna di sepanjang start, desa beratap genting dengan gereja, gulungan jerami. Desa, bendera dan jerami belum terlihat jelas di screenshot; FPS dan klip belum diukur.
- Catalunya (23 Desember, dev server, screenshot Circuit/Chase/Heli): tanah kering ochre dengan pinus berpetak (sebelumnya hutan rapat), punggung bukit Serralada, hall pit 430 m dengan pita teal dan atap menjorok, tribun utama dua tingkat, tribun T1/T10/T13/T14, gantri sponsor di garis start (nama rekaan). Gantri belum terlihat di screenshot mana pun; FPS dan klip belum diukur.
- Putaran perbaikan setelah kritik (23 Desember, dev server, 1280x720, AMD Radeon bawaan): Silverstone lebih rata dan hutan lebih jarang, hangar lebih gelap, Hungaroring bukit 30% lebih rendah, banteng Spielberg 3,8x dengan alas tinggi. FPS: Silverstone 111, Spielberg 105, Hungaroring 82, Catalunya 98 (satu pengukuran Silverstone sempat 63 saat GPU dipakai agen lain). Klip Silverstone lima bingkai berurutan tidak berkedip; klip tiga sirkuit lain belum dilihat. Belum didengar/diuji di build produksi.

## Tinggi lintasan dan trackside (23 Desember 2026, cabang improve-circuit-elevation-realism)

- Tinggi jalan memang dari GPS telemetri dan skalanya benar (Spa 102 m, Spielberg 63 m, Interlagos 43 m, Suzuka 40 m). Perbaikan: median 5 bingkai membuang lonjakan GPS, pengangkatan hanya untuk lintasan di bawah 30 m (maks 1,4x), mobil mengikuti jalan yang sudah dihaluskan.
- Kemiringan tikungan (`BANKED_CORNERS`): Zandvoort T3/T14 18 derajat, Mexico T17 sekitar 10, Monza T11 sekitar 4 (dua terakhir perkiraan).
- Kerb menonjol 5 cm, zona pengereman gelap dari kecepatan lap, pagar dan kerb ikut kemiringan.
- Zandvoort: bukit pasir bergaris sempit dengan dinding lebih tinggi di sisi laut, rumpun marram dan semak rendah.
- Suzuka, Interlagos, Austin, Montreal, Monza (branch `t3/enhance-circuit-signatures`, 23 Desember 2026, dicek di Circuit, Heli dan Chase pada bingkai tunggal): Suzuka dan Austin dulu memasang tribun/pit di "lurusan terpanjang" (lurusan belakang) bukan lurusan start; sekarang mengikuti lurusan yang memuat garis start, dan titik tengah zona yang melewati garis dihitung benar. Suzuka: kincir ria di belakang tribun utama, gedung pit berjeda. Interlagos: tanah naik 80–130 m di sekeliling sirkuit (efek mangkuk, tipis dari kamera Circuit). Austin: semak dan juniper lebih rapat dan besar. Montreal: Biosphere kubah geodesik (sebelumnya bola putih), papan "Bienvenue au Québec" menempel di tembok (sebelumnya mencuat ke atas trek). Monza: sisa banking beton di belakang Curva Grande dan Parabolica (halus dari atas). Belum terukur andal: FPS Suzuka 40–89 saat mesin dipakai banyak agen sekaligus, tanpa baseline sebelum perubahan. Kritik art director (sekali putaran) menyebut tekstur tanah Austin berpiksel, Monza tanpa penanda yang jelas dari atas, dan latar kota Melbourne/Interlagos masih tipis.

## Signature detail per sirkuit (cabang t3/enhance-circuit-signatures-2)

- Yas Marina (23 Des 2026): hotel dengan podium dan menara bertingkat, marina dengan dermaga dan kapal pesiar (`nightflight-boats.ts`), kincir ria, atap cangkang merah tiga cuping dengan menara peluncur dan loop roller coaster. Dicek: orbit, chase, 76 fps rata-rata (p95 24,9 ms) di 1440x810, dev server. Terowongan pit exit belum dibuat. Data pit lane kosong untuk musim ini, jadi atap dan paddock dipasang pada garis start/finish.
- Miami (23 Des 2026): stadion oval dengan tribun tiga warna, lapangan, menara lampu (sebelumnya tidak muncul karena tidak ada tempat yang cocok; sekarang dicari di sepanjang lintasan lurus terpanjang); marina palsu di dalam tikungan 8 dengan dermaga, kapal, dan paviliun; tribun di tikungan 11 dan 13. Dicek: orbit saja; chase dan FPS belum diukur.
- Mexico City (23 Des 2026): laguna di infield (dicari dari lintasan, dasar dikeruk di `shape`), tribun besar di tikungan 17 (Peralta), 16 dan 1, menara lampu stadion di sepanjang Foro Sol, hutan lebih jarang, lebih banyak rumah. Dicek: orbit dan chase satu posisi; Peralta tidak miring (builder lintasan bukan milik saya); tribun 17 belum terlihat dari dekat; FPS belum diukur.
- Shanghai (23 Des 2026): menara kontrol di atas gedung pit, tribun bergelombang dengan lentera merah mengelilingi bagian luar tikungan 1-2 (siput). Danau, jembatan, dan paviliun sudah ada sebelumnya. Dicek: orbit dan heli dekat lap 3 persen; tribun siput dilihat dari jauh saja, atap lengkungnya belum dinilai dari dekat; FPS belum diukur.
- Sepang (23 Des 2026): satu tribun panjang (220 m) di bawah kanopi kembar berbentuk kelopak dengan menara di tengah, deretan palem hias di sepanjang lintasan lurus. Dicek: orbit dan chase; dari bawah, kanopi tampak gelap; FPS diukur bersama Miami (lihat di bawah).
- Putaran penyempurnaan setelah kritik (23 Des 2026): hotel Yas lebih tinggi (64 dan 82 m) dan menara generik dikurangi (`city` 90 ke 28), hutan Mexico City dan Miami lebih jarang, gudang Shanghai 70 ke 32 dan garis tribun lebih lembut, daun palem Sepang lebih penuh. FPS dev server 1440x810: Miami 97, Sepang 63 (kanvas turun ke 953x648), Shanghai 69 (953x648), Mexico City 61, Yas 76; p95 sekitar 25 ms, belum dibandingkan dengan sebelum perubahan, dan build produksi belum diuji.

## Tanda tanda tangan sirkuit: Las Vegas, Jeddah, Lusail, Baku, Madring (23 Desember 2026)

Branch `t3/enhance-circuit-signatures-3`. FPS diukur di dev server (bukan build produksi), 1440×810, GPU bawaan AMD Radeon, kamera Circuit: Las Vegas 94, Jeddah 70 (p95 33 ms), Lusail 86, Baku 66 (p95 33 ms), Madring 104. Screenshot dilihat untuk tiga kamera tiap sirkuit; klip bingkai berurutan hanya untuk Las Vegas (kamera Chase, ukuran berkas bingkai berubah mulus, tidak ada kedipan).

- [x] **Las Vegas**: kubah LED ala Sphere di dalam loop (dari tikungan 8; planet, mata, gelombang neon bergantian 12 dtk), piramida kaca dengan sinar ke langit, dua menara emas, menara jarum, bianglala, danau air mancur dengan semprotan beranimasi dan lampu warna, papan neon vertikal di fasad hotel. Tanah gurun, bukan rumput.
- [x] **Jeddah** (berkas baru, ronde 5 musim 2025; Jeddah tidak ada di kalender 2026): garis pantai mengikuti sisi barat lap, promenade Corniche dengan palem dan lampu, pancuran setinggi 300 m dan masjid paviliun di atas tiang di laut (dari tikungan 20 dan 16), garis langit menara dengan satu menara runcing, blok pit dan paddock di lintasan lurus start.
- [x] **Lusail**: tiang lampu tiap 80 m (dulu 260 m) dengan kolam cahaya di tanah, tribun utama bertutup dengan sisi bawah atap menyala, blok paddock di belakang garasi, stadion dan menara dipindah dari 3,3 km ke sekitar radius+900 supaya masuk kamera Circuit.
- [x] **Baku**: blok bangunan limestone sedang di sekitar tembok (dulu kosong), blok ala Government House dengan barisan tiang dan kubah dekat tikungan 1-2, alun-alun air mancur di dekat tikungan 5, tiang bendera di ujung lintasan lurus pantai, tanah kering tanpa bercak rumput.
- [x] **Madring**: gugusan empat menara dan dua menara miring di cakrawala, ditempatkan dari pusat dan radius lap. Aula IFEMA dan tikungan Monumental sudah ada sebelumnya.
- Belum diperiksa: build produksi, klip bingkai selain Las Vegas, tiang bendera dan blok Government House di Baku (kamera tidak mengarah ke sana), menara kembar Madring (hampir tak terlihat berkat kabut), suara, HP.

## Suzuka dan Monza di bawah 60 fps (23 Desember 2026, build produksi, 1440x810, AMD Radeon bawaan)

Cabang `t3/d51fb1ed`. Belum selesai: Suzuka 55 dan Monza 51-54 fps, p99 33-42 ms (kanvas Monza kadang tetap turun ke 953x648). Yang terukur:
- Bukan jumlah objek: hanya 35-43 draw call dan 160-190 ribu segitiga di kedua sirkuit. Kincir Suzuka, sisa banking Monza dan hutan bersama bukan penyebab utama.
- Menyembunyikan mesh terrain (shader rumput/hutan di `nightflight-scenery.ts`) menaikkan Monza dari 45 ke 97 fps; bagian di luar `groundAlbedo` (blok rumput, lantai hutan, kolam) memakan sekitar 6 ms. Membatasi noise halus untuk jarak jauh, melewati fetch tekstur beach/paved dan fetch `near` di atas 260 m tidak mengubah fps (41 menjadi 42), jadi tidak disimpan.
- MSAA 4x pada target setengah-float memakan sekitar 7 ms di 1192x810 (4x: 50 fps, 2x: 59, tanpa: 68). Karena itu penurunan kualitas otomatis kini mulai dari 2x MSAA sebelum memperkecil kanvas.
- Pengukuran berfluktuasi ±6 fps antar putaran; agen lain memakai GPU yang sama sesekali.

## Suzuka dan Monza: rincian biaya GPU (23 Desember 2026, cabang di worktree t3-9e2997ef, build produksi, 1440x810, AMD Radeon 680M)

Diukur dengan `EXT_disjoint_timer_query_webgl2` di sekitar `composer.render` (hook debug lokal, tidak di-commit). Penting: layar menyegel ke 60 Hz, jadi fps rata-rata 53-55 berarti campuran bingkai 16,7 dan 33 ms; yang perlu dilihat adalah waktu GPU per bingkai.
- Monza, waktu GPU per bingkai: Circuit (orbit) 17-19 ms, Heli 10-12, Chase 12-14. Di Circuit, melewati batas 16,7 ms terus-menerus.
- Rincian di Circuit (Monza): pohon jauh (kartu impostor, 324 blok, sekitar 80 ribu instance per bingkai, ~213 draw call, bukan 43) sekitar 10 ms; terrain sekitar 5 ms (derau di shader, bukan fetch tekstur: mengganti semua fetch dengan konstanta tidak mengubah apa-apa); sisanya sekitar 3 ms. Di Chase pohon jauh sekitar 6,5 ms, dari itu sekitar 4 ms hanya karena melempar bayangan (kartu impostor 2048 px peta bayangan); terrain hanya 0,5 ms.
- Isi biaya pohon jauh di Circuit: pencahayaan PBR per piksel sekitar 4,8 ms (satu lookup IBL irradiance + satu lookup IBL radiance yang dikalikan nol), fetch atlas sekitar 1,2 ms, sisanya (~5 ms) adalah fill/ROP kartu beralpha-to-coverage di target MSAA 4x half-float, walau fragmen dibuat sepele. Tanpa MSAA, Chase turun dari 12,7 ke 4,8 ms.
- Peta bayangan seluruh sirkuit dirender ulang tiap 40 bingkai di Circuit dan menambah sekitar 6 ms pada satu bingkai itu, sehingga p99 selalu 33 ms. Sekarang tiap 120 bingkai dari jauh.
- Yang sudah masuk (hasil piksel sama): pohon melewati fetch atlas kedua ketika bobotnya nol dan lookup langit pantul yang dikalikan nol; terrain melewati derau bobot-nol; bayangan 120 bingkai. Selisih diukur A/B dalam satu halaman: sekitar 1,3 ms di Circuit Monza, 0,3 ms di Chase.
- Dicoba dan dibuang: target render `R11F_G11F_B10F` (setengah byte per sampel) menghasilkan layar hitam di build ini.
- Belum diselesaikan: target 60 fps dengan p99 di bawah 20 ms di Monza. Sisa ide: LOD kartu pohon di Circuit (lebih sedikit instance jauh), pencahayaan per vertex untuk kartu, bake derau terrain, pohon tanpa menerima bayangan (mengubah tampilan).

## Duel lintas musim, kamera heli, dan ancang-ancang kualifikasi (24 Desember 2026, cabang `feat/3d-duels`)

- [x] Tiga mode baru: Teammates, Seasons, Poles. Semua bisa dibagikan lewat URL (`?driver=VER&vs=2024-VER`).
- [x] Kamera awal heli di desktop dan HP, halaman terbuka dalam keadaan jeda dengan tombol "Play lap".
- [x] Lap kualifikasi mulai 10 detik sebelum garis, dari telemetri lap sebelumnya. Kalau tidak ada, mulai di garis seperti dulu.
- Penyelarasan diukur pada 1.252 pasang lap pole di 29 sirkuit (2018 sampai 2026): layout sama menyimpang paling jauh 25 m, layout yang berubah minimal 75 m, batasnya 50 m. Setelah digeser, median jarak ke tengah lintasan 0,1 sampai 0,4 m (2018 dan 2019: 1 sampai 3 m karena GPS lebih kasar).
- Waktu bingkai build produksi 1440x810: lama 6,6 sampai 7,5 ms, baru 6,4 sampai 7,1 ms.
- Ikut diperbaiki: jalan Melbourne T13 ke T14 yang tertimbun rumput, kolam cahaya Lusail yang terpotong lurus, dan tombol panah kanan yang macet di tikungan yang sama.
- Belum diperiksa: HP sungguhan (hanya emulasi 390x844 di Chrome desktop). Selisih langsung di antara garis sektor bergantung pada GPS, jadi bisa meleset beberapa perseratus detik.

## Kota asli: Monaco dari Astra, dan resepnya untuk sirkuit lain (25 Desember 2026, cabang `feat/3d-city-from-map`, S06 dan S07)

- [x] **Monaco**: kota karangan diganti kota dari game Astra (pembuatnya mengizinkan). Denah dan tinggi rumah, lereng, pelabuhan, pohon, dan tujuh tempat khas berasal dari sana. Terowongan, pit, tribun, gereja, dan kolam tetap buatan kita. Peta dipasang ke lap setiap musim.
- [x] **Kamera heli** menghitung jalurnya sendiri untuk satu lap (`nightflight-heli.ts`), jadi rumah tidak perlu dipendekkan.
- [x] **Sirkuit lain**: `node scripts/circuit-3d.mjs map <id>` mengunduh rumah, jalan, dan pohon dari OpenStreetMap, lalu Resep L memasangnya. **Baku** sudah memakainya. Imola dicoba sebagai uji resep, tidak ikut dikirim.
- [x] Sumber peta tertulis di bawah layar halaman 3D, di `NOTICE.md` dan `docs/DATA.md`.
- Diukur di dev server, 1440x810, AMD Radeon bawaan (60 titik per kamera): Monaco 2025 429 draw call, 2,26 juta segitiga, mobil tertutup 0 dari 60. Monaco 2026 439, 2,36 juta, 1 dari 60 (hanya setelah melompat ke detik 25,8; saat diputar penuh 0 dari 215). Baku 2025 339, 1,10 juta, 0 dari 60.
- Waktu bingkai build produksi, Heli, 30 detik: Monaco median 8,4 ms, p95 16,7 ms; Baku median 8,3 ms, p95 8,4 ms.
- Unduhan Monaco 4,7 MB (peta 1,7, foto udara 2,9, dua tekstur 0,1). Peta Baku 0,09 MB.
- Kekurangan: segitiga Monaco masih hampir dua kali target 1,2 juta. Ada sentakan sampai 0,56 detik di detik-detik pertama. 948 rumah di unduhan Baku tidak punya tinggi di OpenStreetMap, jadi ditebak. Semua kota memakai gaya rumah Riviera.
- Belum diperiksa: HP sungguhan dan Safari.

## Jeda 3D: bingkai hanya saat ada perubahan (25 Desember 2026, cabang `feat/3d-batch-3`, F06)

- [x] Saat jeda, GPU hanya menggambar bingkai jika ada seek, aset siap, prop berubah (lap, rival, layer, kamera, jeda), resize, rekaman aktif, atau pose kamera bergerak (toleransi 2e-4 pada posisi, rotasi, FOV, near, aspect). Loop rAF tetap jalan, tanpa pekerjaan GPU. Tab tersembunyi tidak menggambar.
- Diukur di dev server, viewport 1280x800, GPU bawaan AMD Radeon, Abu Dhabi 2026 (R23), kamera chase, mulai dalam keadaan jeda, dihitung bingkai yang benar-benar digambar (panggilan draw WebGL2 per tick rAF):
  - Sebelum: 149 bingkai dalam 10 detik.
  - Sesudah: 0 bingkai dalam 10 detik, setelah kamera mengendap (sekitar 10 detik). Tepat setelah jeda masih ada sekitar 33 bingkai dalam 4 detik karena kamera yang mengendap.
- Interaksi sesudah perubahan: drag 20 bingkai saat drag, 43 bingkai dalam 2,5 detik setelah dilepas; seek 1 bingkai; putar 50 bingkai dalam 3 detik; gambar jeda sudah dicek (mobil, lintasan, HUD).
- Dicek: `pnpm typecheck` dan `pnpm check:3d` lulus.
- Belum diverifikasi: tab tersembunyi (hanya lewat kode), HP, Safari, build produksi, dan rekaman saat jeda. Snapshot HUD tetap 24 Hz saat jeda (re-render React), belum diubah.

## Muat 3D: tahap berurutan dan coba lagi (25 Desember 2026, cabang `feat/3d-batch-3`, F08)

- [x] Tahap: memuat sirkuit, memuat mobil dan telemetri, menyiapkan lintasan, bingkai pertama, siap. Tahap "menyiapkan lintasan" datang setelah mobil dan telemetri karena lintasan digambar dari lap pole. Urutan yang diminta semula (lintasan sebelum mobil) tidak bisa, karena lintasan butuh data pole.
- [x] Kanvas melapor ke halaman: lintasan sudah dibangun, bingkai pertama sudah digambar, dan aset gagal dimuat. Tanda "siap" hanya setelah bingkai pertama.
- [x] Galat yang sebelumnya tidak tertangkap (pembangunan lintasan atau model mobil yang gagal) kini tampil sebagai panel galat dengan "Retry Load", juga saat kanvas sudah ada.
- Diukur di dev server, jaringan diperlambat 700 md sampai 900 md per permintaan `/api/` (dicoba pada 2026 R1 dan R22): sirkuit ±2,1 detik, mobil dan telemetri ±3,4 detik, lalu HUD. Tahap lintasan dan bingkai pertama selesai di bawah 150 md (tidak terpisah dalam sampel). Tangkapan layar tahap mobil ada di `.cache/shots/3d3`.
- [x] Gagal muat dan coba lagi: permintaan `/api/` ditolak, muncul panel "Unable to Load 3D Studio" dengan "Retry Load". Setelah jaringan dipulihkan, Retry memuat sampai HUD (2026 R4).
- Catatan: peta OSM (`loadScenery`) dan model mobil (`createRealF1CarVisual`) sengaja tidak menghentikan halaman (peta dilewati, mobil memakai cadangan prosedural). Uji gagal-muat memakai data API, bukan aset itu. Uji dengan URL palsu hanya dibuat sementara dan sudah dikembalikan; tidak di-commit.
- `pnpm typecheck` dan `pnpm check:3d` lulus.
- Belum diverifikasi: HP sungguhan, Safari, pemuatan dingin dengan cache browser kosong dari server (sampel memakai cache API dalam dokumen), dan tahap lintasan/bingkai pertama dalam sampel yang lebih rapat.

## Kehilangan konteks WebGL: pertahankan kanvas, coba lagi, kembali ke peta 2D (25 Desember 2026, cabang `feat/3d-batch-3`, F07)

- [x] Saat `webglcontextlost`, kanvas tetap di tempatnya dan halaman menampilkan "The 3D view stopped" dengan **Retry** dan **Back to 2D map** (tautan ke Telemetry lab, yang punya peta lintasan 2D). Posisi lap disimpan pada saat kehilangan.
- [x] Retry, atau pemulihan otomatis oleh browser (`webglcontextrestored`), memasang ulang kanvas dengan resource baru dan melanjutkan dari posisi lap yang disimpan. Kanvas lama yang sudah lepas tidak memicu pemasangan kedua.
- Diuji di dev server, Abu Dhabi 2026 R23, dengan ekstensi `WEBGL_lose_context` (tersedia di Chrome ini):
  - Seek ke 0:30.00, lalu `loseContext()`: overlay tampil, kanvas yang sama masih ada, tautan kembali menuju `/2026/race/23/telemetry`.
  - Retry: kanvas baru, HUD tetap 0:30.00, overlay hilang, putar 2,5 detik maju ke 0:30.61.
  - `loseContext()` lalu `restoreContext()`: pemasangan ulang otomatis, HUD tetap 0:30.00, overlay hilang.
- Catatan: kanvas *dipasang ulang* (elemen baru) saat Retry, bukan dipakai ulang. Konteks yang hilang tidak bisa dipakai oleh renderer baru di elemen yang sama, dan objek GL renderer lama sudah tidak sah.
- `pnpm typecheck` dan `pnpm check:3d` lulus.
- Belum diverifikasi: kehilangan konteks sungguhan (GPU reset, bukan simulasi), HP, Safari, dan Firefox, yang menangani restore dengan cara lain.

## Kualitas Hemat, Seimbang, Tinggi (25 Desember 2026, cabang `feat/3d-batch-3`, S01)

- [x] Pilihan kualitas ada di "Scene settings" (grup Kualitas) dan disimpan di `slipstream-preferences-v2` (`renderQuality`). Bawaan **Tinggi** = nilai sebelum ada preset (DPR 1,5, bayangan 2048, MSAA 4x), jadi tampilan bawaan tidak berubah.
- Nilai (`src/client/lib/nightflight-quality.ts`): Hemat DPR 1, bayangan 512, MSAA 2x. Seimbang DPR 1,25, bayangan 1024, MSAA 4x. Tinggi DPR 1,5, bayangan 2048, MSAA 4x. Target bingkai tetap HalfFloat di semua tingkat, karena R11F memberi layar hitam.
- Mengganti kualitas memasang ulang kanvas di lap yang sama (diuji: 0:30.00 tetap setelah ganti ke Hemat).
- Preferensi bertahan setelah muat ulang (diuji: Hemat tetap terpilih).
- Kecepatan bingkai belum bisa dibandingkan dengan andal di sesi ini. Bingkai yang benar-benar digambar dalam 5 detik saat main: Tinggi 2,7 dan 3 fps, Hemat 3 dan 4,2 fps. Build F07 (sebelum S01) 3 fps dalam kondisi yang sama, jadi perubahan ini tidak memperlambat. Waktu GPU lewat EXT_disjoint_timer_query tidak pernah muncul di Chrome ini. GPU: AMD Radeon (ANGLE D3D11), DPR 1, sehingga batas DPR tidak aktif di sini.
- Belum diverifikasi: S01.1 (FPS dan panas, perlu sesi tenang dan tampilan terlihat), S01.3 (penurunan otomatis dengan Hemat), DPR di atas 1, dan HP.
- `pnpm typecheck` dan `pnpm check:3d` lulus.

## Penurunan kualitas otomatis dan uji browser (25 Desember 2026, cabang `feat/quality-step-down`, S01.3)

- Sebelumnya tidak ada penurunan otomatis per preset. Yang ada hanya lapis dalam kanvas (blur, lalu MSAA 2x, lalu skala resolusi). Lapis itu tidak pernah naik lagi dan mengabaikan setiap bingkai di atas 250 ms, jadi di mesin yang sangat lambat ia tidak pernah jalan. Lapis itu belum diubah.
- Ditambahkan: penurunan satu preset (Tinggi → Seimbang → Hemat) bila rata-rata bingkai di atas 33 ms selama 3 detik. Naik satu preset bila rata-rata di bawah 20 ms selama 20 detik. Tiga bingkai pertama setelah kanvas dibuat dilewati (kompilasi shader). Bingkai di atas 10 detik diabaikan (laptop tidur, tab macet). Naik yang gagal (lambat lagi dalam 3 detik pertama) tidak diulang sampai muat ulang. Logika ada di `nightflight-quality.ts` (`pushFrameGap`, `afterStep`). Keputusan di [DEC-005](decisions/DEC-005-penurunan-kualitas-sesi.md).
- Pilihan tersimpan (`renderQuality`) tidak pernah ditulis oleh penurunan otomatis. Kanvas mendapat `data-render-quality` yang berisi preset efektif, dan catatan muncul sebagai toast ("Frames are slow: quality lowered to Seimbang. Your choice stays Tinggi.").
- Uji logika: `scripts/check-quality-step.ts` lulus. Versi yang dibalik (perbandingan lambat dibalik) gagal di assert, lalu dikembalikan.
- Uji browser (Chromium headless, GPU perangkat lunak SwiftShader, 1280x800, Monaco `/2026/race/6/3d`, build dari cabang ini, port preview 4203, tanpa beban bingkai tambahan):
  - Awal: canvas Tinggi, pilihan tersimpan `tinggi`. Tombol Play ditekan 41 detik setelah muat.
  - 68 detik: catatan muncul, canvas Seimbang. 107 detik: catatan muncul, canvas Hemat. Pilihan tersimpan tetap `tinggi`.
  - Di Hemat, rata-rata bingkai 5,6 detik (5 callback dalam 30 detik) dan 2,1 detik (14 callback dalam 30 detik) sekitar 40 detik kemudian. Pemulihan tidak terjadi, dan memang tidak mungkin di mesin ini: butuh di bawah 20 ms.
  - Percobaan pertama dengan batas gap 1 detik tidak pernah menurunkan kualitas, karena semua bingkai di atas 1 detik dibuang. Batas itu dinaikkan ke 10 detik.
- Mesin uji sedang dibebani (load rata-rata sekitar 15 di 16 inti, dengan sesi lain yang juga merender). Angka di atas bukan pengukuran FPS yang bersih dan tidak mewakili HP.
- Belum terlihat di browser: pemulihan (naik satu preset). Belum diukur: FPS dan suhu di perangkat nyata (S01.1), serta DPR di atas 1.
- `pnpm typecheck`, `check-boundaries`, `check-lap-motion`, `check-duel`, `check-engine-sound` dan `check-quality-step` lulus. Deploy: — (tidak digabung, tidak dideploy). Workflow CI tidak diubah.

## Brake Challenge (26 Desember 2026, cabang `feat/s04-brake-challenge`, S04)

- Di panel Corner tour (S02) ada tombol **Brake challenge**. Ketuk garis (apex di kanan, 300 m sebelum apex di kiri) untuk menebak titik rem. Hasil: selisih meter, "Too early/late" atau "On target" (dalam 20 m), titik rem lap, kecepatan di titik itu, label **Estimated**, lalu **Replay** dan **Try again**. Tombol panah dan Enter bekerja di garis.
- Data: lap pembalap yang sedang dipilih (`activeLap`). `findBrakingPoint` di `nightflight-brake.ts` mengambil sampel pertama berkanal rem menyala pada zona pengereman utama (kehilangan kecepatan terbesar, minimal 20 km/jam) dalam 300 m sebelum apex. Hasil null, bukan 0, bila: lap tanpa kanal rem (loader mengisi 0 untuk kanal hilang), tanpa zona rem yang cukup, zona mulai di luar jendela, atau sampel di titik awal berjarak lebih dari 30 m. Pesan lewati tampil di UI. Tebakan di dalam 20 m dihitung tepat sasaran.
- Replay mencari 3 detik sebelum titik rem dan memutar; dengan reduced motion berhenti di bingkai titik rem. Mencari waktu mengakhiri kamera tur (perilaku snap yang sudah ada), jadi kamera kembali ke ikhtisar agar mobil terlihat.
- Jarak berasal dari proyeksi GPS ke lintasan, karena itu diberi label Estimated. Titik rem sampai resolusi sampel (maks 30 m di titik awal).
- Tes: `pnpm check:brake` (asersi, dan versi dengan early/late dibalik gagal), `typecheck`, `check:boundaries`, `check:i18n`, `check:tour` lulus. Browser (Chromium headless, GPU perangkat lunak, Monaco 2026 `/2026/race/6/3d?driver=VER&mode=track`, /api dari produksi): lap VER 25, T1 89 m / 253 km/jam, T6 200 m / 221 km/jam, T10 82 m / 272 km/jam; 1440 dan 390 px; keyboard diuji.
- Belum: HP fisik, Safari, jalur lewati di browser, Replay dengan reduced motion terlihat memindahkan mobil, pembandingan titik rem dengan sumber lain. File venue tidak disentuh.

## Pemuatan bertahap: jalan dan mobil dahulu (26 Desember 2026, cabang `feat/s07-staged-loading`, S07)

- Sebelumnya efek kanvas menunggu `loadScenery` (unduhan peta kota), lalu membangun jalan dan lingkungan sekaligus. Bingkai pertama baru terlihat sesudah semuanya. Sekarang `NightFlightCanvas` membangun jalan dahulu, memasangnya, lalu halaman melapor "siap" pada bingkai pertama. Peta kota tetap mulai diunduh sejak awal. Lingkungan (`buildNightEnvironment`, termasuk tekstur kota yang dimuat saat itu) dibangun setelah tiga hal: peta selesai (atau gagal), bingkai pertama digambar, dan mobil selesai (berhasil atau gagal, paling lama 5 detik), lalu menunggu satu bingkai.
- Gagal di tahap kedua tidak menghentikan halaman: peta HTTP 500 jatuh ke pemandangan umum (perilaku lama), peta yang salah bentuk membuat pembangunan gagal, dicatat `console.warn("3D scenery: ...")` dan jalan serta mobil tetap ada, tanpa panel galat. Kegagalan membangun jalan atau memuat mobil tetap menjadi panel galat.
- Tanda waktu `performance.mark`: `s07-track`, `s07-first-frame`, `s07-car`, `s07-env-start`, `s07-env`.
- Ukur: `node scripts/measure-switch.mjs 2026/race/6 2026/race/15 ...` (BASE, CHANNEL, NO_CACHE). Satu halaman, pindah sirkuit lewat riwayat peramban (seperti pemilih ronde), tiap kunjungan dicatat. Pindah ronde melepas kanvas dan renderer lalu membuat yang baru, jadi `renderer.info` tiap kunjungan mulai dari nol. Karena itu skrip juga menghitung kanvas WebGL yang masih ada di dokumen, konteks yatim (kanvas sudah dilepas, konteks belum hilang), isi adegan (mesh dan geometri unik lewat `traverse`) dan heap JS sesudah `gc()`. Kunjungan ulang sirkuit yang sama harus punya isi adegan yang sama (selisih 2 geometri) dan tekstur yang sama, kalau tidak skrip keluar 1.
- Hasil, build produksi (`vite build` + `vite preview`, port 5182), Chromium dengan GPU perangkat lunak, 1280x720, `/api` dari produksi, mesin dengan beban lain. Waktu dalam ms sejak pindah, **relatif, bukan absolut**. Sebelum = `origin/main` ditambah tanda waktu saja, sesudah = cabang ini. Enam kunjungan:

  | Kunjungan | Bingkai pertama sebelum → sesudah | Pemandangan selesai sebelum → sesudah |
  |---|---|---|
  | Monaco (dingin) | 20.015 → 2.538 | 16.699 → 18.601 |
  | Baku | 11.320 → 1.615 | 10.441 → 12.305 |
  | Silverstone | 3.881 → 1.437 | 3.343 → 7.929 |
  | Monaco (ulang) | 13.708 → 787 | 12.656 → 17.162 |
  | Baku (ulang) | 6.389 → 1.045 | 5.654 → 10.118 |
  | Yas Marina | 2.846 → 1.549 | 2.165 → 7.279 |

  Mobil: sesudah, mobil tiba bersama bingkai pertama pada kunjungan berikutnya (cache), dan 7.004 ms pada kunjungan dingin Monaco (model 518 KB, bingkai pertama 2.538). Sebelumnya mobil pertama Monaco tiba 30 detik.
- Pemandangan selesai lebih lambat di GPU perangkat lunak karena satu bingkai di mesin ini makan 1 sampai 4 detik, dan pembangunan menunggu bingkai itu. Penyebab itu belum diverifikasi di GPU nyata. Pembangunan lingkungan Monaco sendiri sekitar 11 detik di mesin ini.
- Transfer (byte jaringan Chrome, termasuk header), tiap baris satu kunjungan. Total sebelum/sesudah dalam KB: Monaco 8.407/8.604, Baku 1.048/1.245, Silverstone 1.053/1.340, Monaco ulang 3.230/3.427, Baku ulang 429/626, Yas 1.181/1.378. Selisih sekitar 197 KB per kunjungan ada di kelompok tekstur dan belum dijelaskan. Rincian Monaco dingin (sesudah): kota 4.461 (`monaco-town.webp` 2.311, `monaco.bin` 1.660, `monaco-hills.webp` 490), kode 2.477, mobil 518, API 490, tekstur 626. Baku: kota 92 (jadi 0,09 MB, bukan dua kali seperti di dev server yang memakai StrictMode), API 527. Kunjungan ulang Monaco mengunduh lagi 2.801 KB foto udara karena `vite preview` mengirim `max-age=0` tanpa 304. Perilaku di Cloudflare produksi belum dicek.
- Memori (sesudah): `renderer.info.memory` Monaco 229 geometri dan 42 tekstur, kunjungan ulang 228 dan 42. Baku 208 dan 32 pada kedua kunjungan. Isi adegan: Monaco 533 mesh, 471 geometri dan Baku 350 mesh, 330 geometri, sama sebelum dan sesudah serta pada kunjungan ulang. Selisih "geometri `renderer.info`" antara sebelum dan sesudah (Monaco 243 vs 229, Baku 185 vs 208) adalah hitungan benda yang sudah digambar, bukan isi adegan. Kanvas hidup selalu 1, konteks yatim 0 (enam kanvas dibuat). Heap JS Monaco 353 → 357 MB pada kunjungan ulang dan Baku 163,5 → 165,6 MB (kenaikan 2 sampai 4 MB belum dijelaskan). Tidak ada tanda kebocoran, tetapi enam kunjungan pendek tidak membuktikan tidak ada.
- Uji gagal (build produksi, Baku): peta HTTP 500 → halaman sampai bingkai pertama, lingkungan umum tetap dibangun, `3D scenery: Error: map of baku: HTTP 500` di konsol, tanpa panel galat. Peta `{credit: []}` (salah bentuk) → bingkai pertama, mobil, jalan ada, lingkungan tidak ada (`s07-env` tidak muncul), peringatan di konsol, tanpa panel galat. Uji dengan skrip sementara yang tidak di-commit.
- Tidak dilakukan: tekstur bertingkat menurut kualitas (Hemat tetap mengunduh foto udara 2,8 MB), `renderer.dispose()` tetap tidak memaksa `loseContext`, file venue tidak disentuh.
- `pnpm typecheck`, `check:boundaries`, `check:i18n` (626 kunci) dan `check:3d` lulus. Tidak ada teks UI baru.
- Belum diverifikasi: GPU nyata (waktu bingkai asli, apakah pemandangan datang lebih lambat), memori GPU fisik, HP, Safari, Cloudflare produksi, tab tersembunyi (lingkungan baru dibangun saat bingkai pertama digambar).

## Asal selisih di Ghost Battle (26 Desember 2026, cabang `feat/s03-origin-labels`, S03)

- Sebelumnya semua selisih di panel Battle berlabel Estimated, termasuk yang di garis finis dan ujung sektor, yang sebenarnya selisih waktu resmi. Sekarang dipisah. Selisih di **ujung sektor 1, ujung sektor 2 dan garis finis** berasal dari waktu sektor dan waktu lap kedua pembalap (`timedGaps` di `nightflight-duel.ts`). Semua selisih lain (angka live, garis meter, keluar tikungan, kurva di antara titik) dibaca dari jejak GPS dan tetap Estimated.
- Label: kosakata asal data (`DataOriginBadge`) tidak punya "Measured". Selisih dua waktu resmi adalah hitungan Slipstream dari catatan resmi, jadi dipakai **Calculated** ("Dihitung"). "Official" tidak dipakai karena angkanya bukan nilai yang dipublikasikan. Tidak ada kata baru dan tidak ada angka baru.
- Titik sektor dihitung hanya bila kedua lap punya waktu sektor dan jejak kedua lap di titik itu sama dengan selisih waktu dalam 0,05 dtk. Itu berlaku untuk lap yang sudah dipaku ke garis sektor (`pinToSectors`). Bila tidak (sektor kosong, pemakuan ditolak karena selisih lebih dari 120 m), titik itu tidak muncul dan tidak ada angka ganda. Garis finis selalu ada.
- Tampilan: titik putih di grafik selisih (HTML di atas svg, supaya tidak melar), kurva putus-putus, badge Calculated, penjelasan satu kalimat dan baris "End of sector 1 / End of sector 2 / At the line: VER is 0.30 s ahead". `aria-label` grafik menyebut jumlah titik dan bahwa kurva diperkirakan. Teks baru di i18n en dan id (`duel.timed.*`, `duel.chart.aria`), angka mengikuti locale. Badge Estimated pada selisih live dan keluar tikungan tidak diubah. Bagian ini disembunyikan di layar pendek (`short`) bersama grafik. Tidak ada dependensi baru, file venue tidak disentuh.
- Tes: `check-duel.ts` (bagian `timedGaps`): lap terpaku memberi s1, s2 dan garis dengan selisih kumulatif resmi (0,4, 0,7, 1,0), jejak sama dengan waktu di titik itu, lap tanpa pemakuan hanya garis, tanpa waktu S2 hanya s1 dan garis, tanpa waktu sektor hanya garis, tukar lap membalik tanda. Toleransi dilonggarkan menjadi 5 dtk membuat asersi "tanpa pemakuan" gagal, lalu dikembalikan. `typecheck`, `check:boundaries`, `check:i18n` (717 kunci) dan `check:3d` lulus.
- Browser (Chromium headless, GPU perangkat lunak, dev server port 5183, `/api` dari produksi, Monaco 2026 `/2026/race/6/3d?driver=VER&vs=2026-NOR&mode=track`): 1440 dan 390 px, en dan id. Tiga titik, "VER is 0.30 / 0.41 / 0.67 s ahead" (id: "VER unggul 0,30 / 0,41 / 0,67 dtk"), cocok dengan selisih sektor 0,297 + 0,113 + 0,261 di baris Sector 1 sampai 3 (0,297 + 0,113 = 0,410 dan + 0,261 = 0,671, jadi sama). Tidak ada gulir horizontal di 390 px.
- Belum: keadaan sedang bermain (GPU perangkat lunak membuat satu bingkai beberapa detik, pemutaran tidak keluar dari run-up dalam 40 detik, jadi badge live dan keterangan keluar tikungan tidak difoto ulang), HP fisik, Safari, tampilan layar pendek, pembaca layar sungguhan. Lap cross-season belum dicoba di browser, hanya lewat `check-duel`.


## Tekstur bertingkat: foto udara menurut kualitas (26 Desember 2026, cabang `feat/s07-1-texture-tiers`, S07.1)

- Sebelumnya Hemat mengunduh foto udara Monaco 2,8 MB (`monaco-town.webp` 4096 px 2,3 MB dan `monaco-hills.webp` 2048 px 0,5 MB) sama seperti Tinggi. Ini satu-satunya sirkuit dengan foto (`photos` di `monaco.bin`); Baku dan lainnya tidak punya.
- Sekarang tiap preset punya `photo` di `nightflight-quality.ts`: Hemat `-low` (seperempat sisi: 1024 dan 512 px), Seimbang `-mid` (setengah sisi: 2048 dan 1024 px), Tinggi file asli. `photoFile(file, quality)` memberi nama file; `buildMapTown` memakainya lewat `kit.quality`, yang diisi `NightFlightCanvas` dari `props.quality` (preset efektif). Penurunan otomatis (S01.3) memasang ulang kanvas, jadi tingkatnya ikut berganti tanpa kode tambahan.
- Salinan kecil dibuat oleh `scripts/make-photo-tiers.mjs` dari foto asli di repo (ImageMagick `convert` dengan WebP, Lanczos, kualitas 80, tanpa paket npm baru, tanpa unduhan). Ukuran: town 2.310 → 834 (mid) → 225 KB (low), hills 490 → 125 → 33 KB. NOTICE.md menyebut salinan itu.
- Gagal: jika salinan kecil tidak ada (404), tekstur memuat file asli. Jika keduanya gagal, tanah Monaco gelap tanpa foto, tanpa galat dan tanpa panel galat (diuji dengan memblokir permintaan).
- Byte jaringan, build produksi (`vite build` + `vite preview`, port 5182), Chromium dengan GPU perangkat lunak, `NO_CACHE=1`, `scripts/measure-switch.mjs` dengan env baru `QUALITY=hemat|seimbang|tinggi`, Monaco `2026/race/6` lalu Baku `2026/race/15` dalam satu halaman. KB, termasuk header. "Sebelum" = Tinggi (memuat file asli, sama dengan `origin/main`):

  | | Monaco kota | Monaco total | Baku kota | Baku total |
  |---|---|---|---|---|
  | Sebelum (semua preset) | 4.461 | 8.612 | 92 | 1.245 |
  | Hemat | 1.918 | 6.069 | 92 | 1.245 |
  | Seimbang | 2.620 | 6.771 | 92 | 1.245 |
  | Tinggi | 4.461 | 8.612 | 92 | 1.245 |

  "Kota" = `monaco.bin` (1.660) + foto. Foto udara saja: 2.801 (Tinggi) → 960 (Seimbang) → 258 KB (Hemat). Kelompok tekstur (`/textures/`, 626 KB) tidak berubah: sky, aspal, kerikil, rumput, batu, pantulan. Isi adegan sama di semua preset (533 mesh, 471 geometri, 42 tekstur Monaco).
- Browser: Monaco `/2026/race/6/3d`, tiap preset memuat tepat dua foto yang benar (Hemat `-low`, Seimbang `-mid`, Tinggi asli), tanpa galat halaman. Penurunan otomatis dari Tinggi (tombol Play, sekitar 150 dan 240 detik di mesin ini): permintaan baru `monaco-*-mid.webp` setelah turun ke Seimbang, lalu `monaco-*-low.webp` di Hemat; pilihan tersimpan tetap `tinggi`. Pemblokiran `-low`/`-mid`: file asli diunduh, tampilan penuh. Pemblokiran semua foto: halaman tetap jalan.
- Tampilan (tangkapan layar di luar repo, 1280x720, kamera Circuit): bangunan, jalan, air dan kapal sama. Hemat jelas lebih lembut pada tanah antara bangunan dan lereng bukit di kanan depan dan atas (foto udara seperempat sisi). Di kamera dekat (Heli di garis start) beda hampir tak terlihat karena tanah di bawah mobil tertutup jalan dan bangunan. Penilaian mata saya, bukan ukuran.
- Belum: GPU nyata dan memori GPU (foto 1024 px lebih kecil di GPU, belum diukur), HP, Safari, Cloudflare produksi. Tekstur kecil lain tidak dibuat bertingkat (sekitar 0,6 MB, penghematannya kecil). Venue baru dengan `photos` perlu menjalankan skrip salinan.
- `pnpm typecheck`, `check:boundaries`, `check:i18n`, `check:3d` dan `check-quality-step` (dengan assert `photoFile`) lulus. Tidak ada teks UI baru. File venue, jalan, kerb, pagar dan kamera tidak disentuh. Deploy: —.

## Verifikasi ulang F06, F07, F08 di build produksi (26 Desember 2026, cabang `docs/qa-sweep-2026-12-26`)

- Tanpa perubahan kode 3D. Angka dan langkah ada di [bukti/qa-sweep-2026-12-26.md](roadmap/bukti/qa-sweep-2026-12-26.md): F06 0 bingkai diam (15 dtk), seek, main, seret dan `document.hidden` ditiru 0 bingkai; F07 `loseContext`, Retry, `restoreContext` dan Back to 2D map; F08 cache dingin dengan jaringan diperlambat dan Retry Load.
- Belum diverifikasi: tab tersembunyi sungguhan, kehilangan konteks GPU sungguhan, HP, Safari.

## Sirkuit S06 batch pertama (26 Desember 2026, PR #39 sampai PR #44, S06)

Enam sirkuit dipoles ke standar ketat kartu 3D: fitur khas dengan sumber dan sudut (header berkas venue), papan atau pohon di belakang pagar tiap 500 m (kartu 7), `check-3d-clearance`, `measure` dan foto kamera Circuit, Chase dan Heli (kartu 8). Jalan, kerb, pagar, kamera, `SCENERY` dan `RACE_LIGHT` tidak diubah; tiap PR hanya menyentuh satu atau dua berkas venue. Digabung ke `main` dan ikut deploy 2026-12-26 `aaa14590`.

| Sirkuit (PR, merge) | Fitur yang dibangun | draw call (batas 450) / segitiga / mobil tertutup (batas 3 dari 60) | Belum terpenuhi |
|---|---|---|---|
| Lusail (#39, `88d34fd`), malam | Tiang lampu, menara kaca, stadion (sudah ada, kini tercatat dengan tikungan dan sumber); BARU 11 papan 500 m dan genangan cahaya jalan tiap 20 m | tidak selesai diukur (116 menit, dihentikan) | Rumput buatan di tepi pasir tidak dibangun; tribun utama dan paddock tanpa sumber; kamera Heli tampak seperti Chase; ukuran resmi tidak ada; clearance hanya sebelum papan dan lampu malam |
| Jeddah (#39), malam | Air mancur King Fahd, masjid Al-Rahma, Corniche (sudah ada, kini tercatat); BARU 13 papan dan genangan cahaya jalan | tidak dijalankan sampai selesai (dua percobaan kena batas waktu) | Sisi darat 1500 sampai 3000 m hanya papan; menara darat dan spire tanpa sumber; ukuran resmi tidak ada. Jeddah tidak ada di kalender 2026, dipakai 2025 ronde 5 |
| Austin (#40, `c57120d`) | Tanjakan T1 dan tribun, tribun utama, Esses T3-T6 (44 pohon), pohon back straight T11-T12, tribun T16 dan Observation Tower, papan tiap 250 m (2 per jendela 500 m, 11 dari 11) | ≤ 250 / 0,54 juta / 0 dari 60 | Tulisan papan tidak terbaca di foto, tampak sebagai panel gelap; 1500 sampai 2500 m hanya semak; bentuk tribun dan menara bergaya; 2025 ronde 19 tidak dilihat |
| Melbourne (#41, `951921e`) | Danau Albert Park dengan dermaga, dua perahu dan rumah perahu, lima tribun, 36 menara kota sebagai latar, pohon dan papan per jendela 500 m (16 sampai 37 objek) | 355 / 0,59 juta / 1 dari 60 (45,1 detik, ditutup `CircuitArchitectureProps`, bukan benda sendiri) | Tepi danau ≥ 40 m dari jalan, bukan di pagar seperti aslinya; dermaga, rumah perahu dan menara tidak terlihat di foto Heli; strip kosong di keluar T3-T4; arah dan jarak latar kota asumsi |
| Monza (#42, `3646b32`) | Tribun lurus utama dengan penonton resep A, tanggul oval lama di belakang keluar T11, hutan ek Lesmo (T6-T7), pohon Ascari dan tribun (T8-T10), sabuk pohon 475 batang antara semua pasangan tikungan | 361 / 0,89 juta / 2 dari 60 (8,9 dan 49,8 detik, props putih gedung) | Tanggul adalah geometri sendiri, bukan tempelan resep; penonton hanya 160 m di sekitar garis; tribun lama T3, T11 luar, T4-T5 tanpa sumber dan tidak diubah; kamera Circuit hanya memperlihatkan 1 dari 4 fitur; tanggul T3 dibuang karena tanpa sumber |
| Zandvoort (#43, `d5a133a`) | Tribun Tarzan, tribun T14 (BARU), tribun lurus utama, lima sabuk pinus resep G, bukit pasir dan laut, papan di T12 | 245 / 0,47 juta / 0 dari 60 | Tribun Hugenholtz (T3) dibuang, tidak ada ruang; pasir terbuka luas di dalam T12 dan di sisi laut T14; orang di tribun baru terisi setelah sekitar 90 detik; garis dasar biaya cabang lama tidak diukur |

Catatan umum:

- Semua angka `measure` datang dari salinan skrip dengan `view.seek` (lihat di bawah), GPU perangkat lunak, jadi hanya draw call, segitiga dan uji sinar yang berarti, bukan waktu. Belum ada GPU nyata, HP atau Safari. Foto hanya satu saat per titik dan tidak masuk repo.
- Sebagian sumber fakta hanya ringkasan hasil pencarian, bukan dibaca penuh (Austin, Lusail, Jeddah). Posisi tempat khas terhadap lokasi nyata tidak diverifikasi; yang tidak punya sumber ditandai milik sendiri di header venue.
- **`measure` di `scripts/circuit-3d.mjs` tidak selesai di `main` sebelum PR #44.** Dua sebab. (1) Database D1 lokal kosong, jadi `/api` menjawab 500 dan `data` serta `measure` berhenti di "no 3D view" untuk semua sirkuit; diperbaiki dengan merutekan `/api/**` ke Worker live (`LIVE_API` menimpa), commit `6e43d1e`. (2) Sejak jeda 3D (F06) kanvas hanya menggambar saat ada perubahan, jadi pada halaman diam `onAfterRender` tidak pernah jalan: `while (!info) await frame()` berputar tanpa batas (agen menunggu 25 sampai 116 menit tanpa keluaran), dan sesudah `info.reset()` tidak ada render sehingga angka terbaca 0 draw call dan 0 segitiga. Perbaikan: `view.seek(...)` sebelum menunggu dan sebelum tiap `await frame()` dalam satu sampel, commit `dc985a4`. Keduanya masuk lewat PR #44 (`8a59918`); isi PR #44 hanya menyebut rute API. Cabang S06 batch pertama dibuat sebelum perbaikan seek masuk, jadi angkanya memakai salinan yang setara dan belum diulang dengan skrip `main`.

## Sirkuit S06 batch kedua (26 Desember 2026, PR #60 sampai PR #67, S06)

Enam sirkuit lagi, standar dan batasan sama dengan batch pertama (satu berkas venue per PR, jalan, kerb, pagar dan kamera tidak diubah). Digabung ke `main` pada 26 Desember malam dan ikut deploy 2026-12-27 `5b00c78a`. Angka dari isi PR masing-masing; di semua PR, foto hanya dilihat penulisnya dan tidak masuk repo.

| Sirkuit (PR, merge, ronde yang dipakai) | Fitur yang dibangun | draw call (batas 450) / segitiga / mobil tertutup (batas 3 dari 60) | Belum terpenuhi |
|---|---|---|---|
| Interlagos (#60, `cef41e9`, 2026 R20) | Arquibancadas T15, tribun tanjakan Tribunas T15 ke T1 dengan concourse dan aula pit, tribun baja S do Senna, danau Descida do Lago dengan cincin pohon dan rumah danau, palem dan papan Reta Oposta | 261 / 0,57 juta / 0 dari 60 | Papan kecil di Circuit dan Chase (jelas hanya di Heli); Chase tidak pernah memperlihatkan danau dan tribun T4, T7, T12 (di balik kerikil lebar); tribun T4, T7, T12, Senna, bangunan T10 dan T13, aula pit dan rumah sendiri, tanpa sumber; penonton baru terisi sekitar 90 detik |
| Hungaroring (#62, `ee234d0`, 2026 R11) | Tribun utama tertutup dan tiang tiga warna di lurus start, tribun T1, lima tanggul rumput dengan tenda di T2, T5, T10, T11, T13, dua tribun di keluar T14, sabuk pohon dan papan | 274 / 0,50 juta / 0 dari 60 (lari sebelumnya 154 / 0,33 juta, jadi angka berubah antar-lari) | Tenda dan tanggul T2, T5, T10, T11 hanya terlihat sebagai bintik; rumput kosong besar di dalam T4 sampai T8 dan T12 sampai T13; desa Mogyoród tidak muncul di foto manapun; ukuran, atap dan teks papan sendiri |
| Yas Marina (#64, `04fdb37`, 2026 R23) | Hotel tempat lap lewat di bawahnya (dua sayap, dek baja, kanopi rusuk baja, kulit LED menyala saat senja), marina dengan dermaga, kapal dan bianglala, tiang lampu tiap 110 m dan genangan cahaya tiap 20 m, lima tribun T5, palem dan papan di lurus belakang | ≤ 282 / ≤ 0,47 juta / 0 dari 60 | Terowongan keluar pit di bawah T1 tidak dibangun (data lap tidak memuatnya, jalan tidak boleh diubah); tikungan hotel, bianglala dan paviliun sendiri; hanya senja yang dilihat, tidak ada peta cahaya tingkat 2 seperti Marina Bay; marina dan bianglala tidak ada di foto Heli; bagian foto tidak dilihat |
| Spielberg (#65, `397d257`, 2026 R8) | Tribun dan concourse T1 (Niki Lauda), tribun T3 dengan banteng baja di atas plinth dan chalet, deretan cemara di tanjakan dan turunan, tribun T4 dan T9, chalet T5, T7 dan T10, cekungan gunung dengan gereja dan rumah tani | 301 / 0,50 juta / 0 dari 60 | Chalet T7 dan tribun T4 hanya terlihat di Circuit, tidak di Chase atau Heli; Rindt Turn tidak dibangun (sumber berbeda, T8 atau T9); panjang lap 4,326 km (formula1.com) lawan 4.291 m (telemetri) tidak direkonsiliasi; satu pose Circuit saja |
| Madring (#66, `b450e48`) | Dari pesan commit: ditempatkan dari geometri telemetri, cincin La Monumental, lurus start tertutup, tribun di lurus panjang, dek jalan tol, blok bangunan dalam tikungan sebagai menara, aula pameran polos, header bersumber | laporan agent (2026 R14, dijalankan sebelum perubahan kecil terakhir, belum diulang): paling banyak 264 draw call, 0,44 juta segitiga, mobil tersembunyi 0 dari 60 momen; isi PR hanya berisi "work in progress" | Isi PR tidak memuat angka `measure`, clearance maupun jawaban foto, jadi hasil pengecekan dan foto tidak bisa dipastikan dari PR |
| Sepang (#67, `7bb186c`, 2026 R16, di data tertulis GP Bahrain) | Tribun utama berdepan dua (220 m, kanopi daun palem dan menara, concourse), lurus belakang dan hairpin T15 dengan palem dan tribun, tribun T1 dan T2, kebun sawit berbaris dan hutan sekunder, papan tiap 250 m, bangunan servis kecil | `measure` laporan agent (2026 R16, commit akhir): paling banyak 296 draw call, 2,00 juta segitiga (di atas target 1,2 juta; kepadatan pohon palem perkebunan dan kanopi kedua adalah dugaan penyebab), mobil tersembunyi 0 dari 60 momen; isi PR masih berisi tempat kosong (`MEASURE_PLACEHOLDER`) | Foto dan bagian "unmet" PR juga masih tempat kosong; `check-3d-clearance` lulus (0 titik di jalan, tanpa baris `no room`); data 2026 tidak punya daftar tikungan Sepang, jadi tikungan dan lurus dicari dari geometri jalan; "Tulip" dan "lotus" tidak ada di sumber manapun, tidak diklaim |

Perbaikan lama yang ikut: Interlagos gagal `check-3d-clearance` di `main` (314 titik di dekat jalan pada sekitar 2225 m; plot aula pit di lurus pit berjarak 33 m dari jalan dalam, kini plot dalam 42 m dari jalan lain dilewati). Yas Marina gagal di `main` (12 titik; sayap hotel di bahu jalan, kini 8 m di belakang pagar) dan kanopi tertutup menyembunyikan mobil dari helikopter (kini rusuk). Hungaroring dan Spielberg memakai lurus terpanjang untuk tribun utama, padahal lurus terpanjang bukan lurus start (di Hungaroring lurus start melewati garis, jadi titik tengahnya salah; di Spielberg lurus terpanjang adalah tanjakan T2-T3); kini memakai lurus yang memuat garis start.

Pelajaran dari foto:

- **Bingkai Heli sekitar 35 m**: fitur yang berdiri jauh dari jalan (marina dan bianglala Yas Marina, tanggul dan tenda Hungaroring) tidak masuk bingkai Heli. Letakkan fitur khas dalam jangkauan Heli atau Chase, atau catat bahwa hanya terlihat di Circuit.
- **Kamera Circuit terlalu jauh** untuk menilai benda kecil (tribun, papan, tenda): Spielberg (chalet T7, tribun T4), Hungaroring (tanggul, tenda) dan Monza (1 dari 4 fitur) hanya terlihat sebagai bintik atau tidak terlihat di Circuit. Foto yang menjadi bukti fitur harus dari Chase atau Heli yang dekat.
- Penonton dan tekstur ramai baru terisi sekitar 60 sampai 90 detik setelah muat di GPU perangkat lunak; foto sebelum itu tampak kosong. Tunggu sebelum menilai.
- Satu lari `measure` bisa berbeda dari lari lain pada kode yang sama (Hungaroring 154 lawan 274 draw call), jadi catat angka dari lari terakhir dan sebut variasinya.
- Isi PR S06 harus lengkap sebelum digabung: Madring dan Sepang masuk `main` tanpa angka `measure` dan foto di isi PR.
- Batch kedua belum menyentuh: shanghai, baku (hanya kota asli dari peta), catalunya, montreal, suzuka, silverstone, miami, mexico-city. Sirkuit dengan entri lama di log ini (Spa, Monaco, Marina Bay, Las Vegas) belum dicocokkan ulang ke standar ketat. Kriteria S06.1 sampai S06.3 tetap tidak tercentang.

## Ukur draw call dan segitiga sebelum LOD atau BatchedMesh (27 Desember 2026, cabang `feat/s08-tyre-marks`)

- Tujuan: menentukan apakah LOD (`THREE.LOD`) atau BatchedMesh perlu sebelum diimplementasikan. Tanpa perubahan kode 3D; hanya pengukuran pada cabang yang sudah berisi S08 (pegas rem, asap, bekas ban). Ketiganya tidak menambah geometri statis.
- Cara: `scripts/circuit-3d.mjs measure <season/race/round>` dengan `pnpm exec vite --port 5210` dan `CHANNEL=chromium`, 60 momen per kamera Heli dan Chase. Angka dari GPU perangkat lunak (headless), jadi hanya draw call dan segitiga yang berarti, bukan waktu.

| Sirkuit | Draw call (batas 450) | Segitiga (target 1,2 juta) | Mobil tertutup dari Heli |
|---|---|---|---|
| Monaco 2026 R6 | 221 | 1,18 juta | 1 dari 60 (25,8 detik, Hairpin, batu kapur) |
| Sepang 2026 R16 | 169 | 1,33 juta | 0 dari 60 |

- Catatan: sebelumnya Sepang tercatat 296 draw call dan 2,00 juta segitiga (lihat batch kedua). Penyebab selisih belum diketahui. Belum diperiksa apakah dari kode yang berbeda atau dari variasi antar-lari (Hungaroring pernah 154 lawan 274 pada kode yang sama).
- Kesimpulan: draw call tidak menjadi batas (jauh di bawah 450), jadi BatchedMesh tidak memberi manfaat terukur sekarang. Segitiga di Sepang sedikit di atas target 1,2 juta; LOD untuk tribun dan pohon jauh adalah satu-satunya yang bisa menurunkannya. Belum diukur berapa penurunannya.
- LOD menyentuh `nightflight-scenery.ts` dan `nightflight-vegetation.ts`, yang dipakai semua sirkuit, bukan file venue. Perlu persetujuan pemilik.
- Belum: GPU nyata, HP, Safari. Dampak frame time belum diketahui. Keputusan LOD ditunda sampai ada angka dari perangkat nyata.

## Sirkuit S06 batch ketiga: aspal dan detail per sirkuit (28 Desember 2026, PR #96 sampai #104, S06)

- Aspal (PR #96, `5ba6d1f`): butir batu dan pasir halus di 30 m dari kamera. Simpangan kecerahan jalan Baku 2,87 → 3,32. Kecil, perlu dinilai di layar lebih besar.
- Digabung ke `main` dengan CI lulus: #97 Suzuka dan Silverstone (`dcc5589`), #98 Catalunya dan Montreal (`da17935`), #99 Shanghai dan Baku (`734b85d`), #100 Miami dan Mexico City (`8284ddf`), #101 Zandvoort dan Hungaroring (`70262e5`), #102 Austin dan Interlagos (merge setelah `c8a634e`), #103 Spielberg dan Monza (merge setelah `54252fb`), #104 Spa dan Las Vegas (`a239b97`).
- Ditambah dan diperbaiki: stand Suzuka di tikungan 7, 15, 18; stand Silverstone di tikungan 18; trotoar dan deretan pohon di belakang pagar Silverstone; stand dan jembatan Catalunya dan Montreal; Miami memakai kota OSM; Hungaroring memakai kota OSM Mogyoród menggantikan desa buatan; papan Spielberg dan Zandvoort tidak lagi memakai TELEMETRY LAB; stand Austin di tikungan 12.
- Dihapus karena tidak bersumber: grandstand K Shanghai (PR #99), blok Turn 11 Austin (PR #102).
- Kegagalan bersama di luar file venue, sudah ada di `main` dan tidak diperbaiki: verge track-group di Shanghai 918 m dan Spa 6711 m; `riviera/world/city.js` melempar error di Mexico City dan Zandvoort, sehingga kota OSM belum bisa dipakai di sana.
- Teks ERA COMPARE, WORLD ATLAS, TELEMETRY LAB, RACE RADIO di papan pagar bersama (`nightflight-barriers.ts`, `nightflight-scenery.ts`) masih tampil di semua sirkuit. Melanggar aturan papan panduan. Belum diubah karena kode bersama.
- Belum terverifikasi: penempatan Mogyoród dan Miami (tinggi rumah ditebak skrip), landmark Baku, filler Las Vegas (belum terlihat di foto versi akhir), banteng dan stand T3 Spielberg (tidak terlihat di Chase atau Heli), `measure` untuk Spa dan Las Vegas (hang di sandbox). Monaco tidak diubah karena menjadi acuan.
- Belum ada deploy untuk batch ini.

## Inventaris detail S06 (28 Desember 2026)

Audit pada `b65c66f` memakai 24 kunci `VENUES` di [registry](../src/client/lib/nightflight-venues.ts). Setiap kunci menunjuk pembangun lingkungan di berkas `nightflight-venue-*.ts`. Untuk Monaco dan Marina Bay, lihat juga studi [siang](3d-guide/en/08-monaco.md) dan [malam](3d-guide/en/09-marina-bay.md). Kelas ini menyatakan isi yang dibuat oleh kode. Akurasi lokasi, keterlihatan dari kamera dan kelulusan tes dinilai terpisah.

- **Essential** untuk lintasan tanpa entri di registry. Lingkungan mengikuti pembangun umum. Tidak ada di antara 24 entri.
- **Enhanced** untuk lingkungan yang menyesuaikan lanskap, tribun, vegetasi atau permukiman dengan lokasi.
- **Signature** jika selain penyesuaian tersebut ada bangunan atau struktur khas yang dimodelkan khusus dan bisa disebutkan sebagai penanda lokasi. Papan, tribun biasa dan deretan rumah dari peta saja belum cukup.

| Kunci | Kelas | Bukti di pembangun lingkungan |
|---|---|---|
| austin | Signature | Menara observasi di dekat carousel dan tribun T12 |
| baku | Signature | Dinding kota tua, menara batu dan promenade |
| catalunya | Enhanced | Tribun dua tingkat, tanggul T9 dan pinus |
| hungaroring | Enhanced | Amfiteater alami, bukit tikungan terakhir dan Mogyoród dari peta |
| interlagos | Enhanced | Tribun tanjakan, danau dan palem di Reta Oposta |
| jeddah | Signature | Masjid di atas tiang dan air mancur di lepas pantai |
| las-vegas | Signature | Kubah LED dan plaza air mancur di Strip |
| lusail | Signature | Stadion bercincin dan deretan tiang lampu |
| madring | Signature | Tribun melingkar La Monumental dan dek jalan layang |
| marina-bay | Signature | Bianglala, jembatan dan peta cahaya malam |
| melbourne | Enhanced | Danau, dermaga, rumah perahu dan pepohonan taman |
| mexico-city | Signature | Stadion Foro Sol yang mengapit lintasan dan menara lampu |
| miami | Signature | Stadion oval beratap cincin, kanal dan marina |
| monaco | Signature | Kompleks kasino, pelabuhan dan kota dari peta |
| montreal | Signature | Kubah geodesik Biosphere dan jembatan sebelum T8 |
| monza | Signature | Tikungan beton miring lintasan lama di balik Parabolica dan taman |
| sepang | Signature | Tribun dua muka berkanopi kembar dan kebun sawit |
| shanghai | Signature | Paviliun di atas danau dan tribun beratap gelombang |
| silverstone | Signature | Atap Wing, hanggar dan perkemahan |
| spa-francorchamps | Signature | Bangunan biara La Source dan perkemahan Raidillon |
| spielberg | Signature | Patung banteng di T3 dan lereng berhutan |
| suzuka | Signature | Bianglala dan jembatan di persilangan lintasan |
| yas-marina | Signature | Dua sayap hotel dengan kanopi di atas lintasan dan marina |
| zandvoort | Enhanced | Bukit pasir, pinus dan tribun Tarzan |

Prioritas pengujian berikutnya berdasarkan celah yang tercatat di batch sebelumnya:

1. Shanghai dan Spa untuk memisahkan masalah bahu jalan bersama dari objek venue. Perbaikan lintasan perlu cakupan di luar kartu lingkungan.
2. Las Vegas dan Spielberg untuk memeriksa bangunan pengisi serta patung T3 dari jarak dekat. Objek yang ada di kode bisa tetap luput dari kamera.
3. Catalunya dan Hungaroring untuk meninjau ruang kosong di belakang pagar per 500 m serta keterlihatan desa. Di Zandvoort, periksa jalur pemuatan kota sebelum menambah aset.

## Vegetasi Sepang (28 Desember 2026, S06)

Di `perf/s06-sepang-trees`, commit `0c898aa`, tiap pelepah memakai empat segitiga dengan ujung runcing dan punggung melengkung. Batang di kebun dan hutan memakai empat sisi tanpa tutup. Tajuk hutan memakai ikosahedron dengan normal radial agar pencahayaannya halus. Palem tepi jalan, posisi pohon dan tribun tidak diubah.

- Sepang 2026 R16, Chromium 1440×810 dengan GPU perangkat lunak, `node scripts/circuit-3d.mjs measure 2026/race/16`. Puncak pada `b65c66f` 1,33 juta segitiga per frame, sesudah perubahan 0,60 juta. Kedua versi mencapai 168 draw call dan mobil tertutup 0 dari 60 sampel Heli. Pengukuran sesudah perubahan diulang setelah perbaikan normal dengan hasil sama. Angka PR #67 berasal dari sesi berbeda.
- Hitungan terpisah untuk semua instans vegetasi latar sebelum pemangkasan bidang pandang, 14.912 sawit dan 3.670 pohon hutan pada kedua versi. Total segitiga batang dan tajuk turun dari 2.350.064 ke 758.888.
- Clearance Sepang 420 frame, nol titik tertutup di jalan maupun bahu. Typecheck, `check:3d`, `check:boundaries` dan build lulus. Build memperingatkan ukuran beberapa bundel.
- Foto lokal Heli dan Chase pada detik 10, 30, 50 dan 70 diperiksa. Barisan sawit tampak dari Chase pada detik 70. Siluet tajuk hutan masih agak bersudut pada detik 30. Ada hamparan rumput di kanan lintasan pada Heli detik 30. Simulasi 360×800 pada detik 30 tanpa gulir horizontal di kedua kamera. Belum mengukur FPS GPU fisik, HP asli atau Safari.

## Las Vegas (28 Desember 2026, S06)

Di `fix/s06-vegas-spacing`, Las Vegas 2026 R21 memiliki lintasan 6.136 m dan 1.260 sampel setelah pemadatan. Langkah 80 sampel sebelumnya setara rata-rata 390 m. Sekarang 26 posisi calon dibagi merata sepanjang putaran (236 m), lalu posisi di Strip dan lahan yang tidak aman dilewati. Radius pemeriksaan dan reservasi lahan mengikuti setengah diagonal gedung. Jumlah atap bangunan pengisi dengan warna `#8a8478` pada geometri akhir naik dari 24 ke 33.

- `node scripts/circuit-3d.mjs measure 2026/race/21` di Chromium 1440×810 dengan GPU perangkat lunak menghasilkan puncak 138 draw call dan 0,26 juta segitiga. Mobil terhalang 0 dari 60 sampel Heli. Clearance 420 frame tanpa titik tertutup di jalan atau bahu. Typecheck, check:3d, check:boundaries dan build lulus dengan peringatan ukuran bundel.
- Foto Heli dan Chase detik 10, 30, 50 dan 70 diperiksa. Bangunan berjendela terang terlihat di kedua sisi pada Heli detik 30 dan di kanan Chase. Pada Heli detik 50, sisi lintasan masih tampak kosong. Aspal malam tampak gelap, terutama di Strip. Belum diuji pada GPU fisik, HP atau Safari.

## Spielberg T3 (28 Desember 2026, S06)

Pada `fix/s06-spielberg-t3`, pengambilan ulang Chase 2026 R8 detik 18 memperlihatkan tribun dan patung bahkan sebelum perubahan. Ini mengoreksi catatan batch ketiga. Posisi di luar T3 tetap interpretasi artistik. Patung dan alas diputar bersama 60° agar profil terlihat saat mobil menanjak. Tanduk mengarah ke luar dan kaki menyambung ke badan serta menyentuh alas. Batas bawah geometri patung berubah dari 71,396 m ke 70,826 m, sama dengan puncak alas.

- Foto akhir Heli dan Chase pada detik 10, 17, 18, 19, 30, 50 dan 60 diperiksa. Profil patung dan tribun terlihat bersama di Chase detik 18. Heli detik 19 menampilkan tribun dan alas dengan bagian atas patung terpotong.
- Chromium 1440×810, GPU perangkat lunak, `node scripts/circuit-3d.mjs measure 2026/race/8`. Puncak 245 draw call dan 0,41 juta segitiga. Mobil terhalang 0 dari 60 sampel Heli. Clearance Spielberg 420 frame tanpa titik tertutup di jalan atau bahu. Typecheck, check:3d, check:boundaries dan build lulus dengan peringatan ukuran bundel. Belum diuji pada HP, Safari atau GPU fisik.

## Spa dua musim (28 Desember 2026, S06)

Verifikasi di `720f39c`, cabang `docs/s06-spa-verification`. Kode Spa, pembangun lintasan dan pemeriksa clearance sama dengan `main` di `b65c66f`. Tidak ada perubahan pada aplikasi.

| Putaran | Titik di aspal | Titik di luar aspal | Hasil clearance lengkap |
|---|---:|---:|---|
| 2025 R13, 6.930 m | 0 | 1 | Gagal di 6.732 m. Pagar (`Barriers`) 10,5 m di kanan garis tengah, hingga 1,19 m di atas permukaan sampel. |
| 2026 R10, 6.929 m | 0 | 2 | Gagal di 6.711 m, antara T18 dan T19. Bahu kiri (`SlipstreamTrackGroup verge`) 18,75 dan 19,50 m dari garis tengah, masing-masing 0,41 dan 0,48 m di atas permukaan sampel. |

Untuk mengulang, jalankan `pnpm dev` lalu `CHANNEL=chromium node scripts/circuit-3d.mjs data 2026/race/10` dan `pnpm exec tsx --tsconfig tsconfig.app.json scripts/check-3d-clearance.ts .cache/spa-francorchamps.json`. Ulangi dengan `2025/race/13`. Periksa tiap musim sebelum mengambil data berikutnya karena nama berkas sama.

Salinan diagnostik lokal pemeriksa menguji `root.add(track.group)` dan `root.add(env.group)` secara terpisah dengan ambang yang sama. Lintasan sendiri menghasilkan seluruh temuan di tabel. Lingkungan sendiri menghasilkan nol temuan pada kedua musim (420 frame per putaran). Pada 2026, atribut `aArcMeters` titik sudut segitiga bahu yang bertumpang tindih dengan sampel 6.711,11 m berkisar 6.718,47–6.723,36 m. Periksa pembentukan bahu di tikungan sempit dan jarak pagar pada 2025 dalam pekerjaan lintasan bersama.

- `CHANNEL=chromium node scripts/circuit-3d.mjs measure 2026/race/10` selesai dalam sekitar 13 menit di Chromium 1440×810 dengan GPU perangkat lunak. Puncak 193 draw call dan 0,44 juta segitiga. Mobil terhalang 0 dari 60 sampel Heli.
- Foto lokal Heli dan Chase 2026 diperiksa pada detik 10, 30, 50, 70 dan empat waktu berjarak satu detik mulai 97,361 sampai 100,361. Mobil terlihat saat melewati Bus Stop. Foto tidak membuktikan bahwa seluruh bahu bebas. Belum ada pengukuran performa atau foto 2025, uji HP, GPU fisik atau Safari.
- Typecheck, check:3d, check:boundaries dan build lulus dengan peringatan ukuran bundel. Data bawaan check:3d hanya mencakup Monaco, Marina Bay dan Zandvoort untuk clearance. Kedua kegagalan khusus Spa tetap terbuka.

## Shanghai dua musim (28 Desember 2026, S06)

Cabang `docs/s06-shanghai-verification`, pengujian pada `8d2ce20`. Kode Shanghai, pembangun lintasan dan pemeriksa clearance sama dengan `main` di `b65c66f`. Tidak ada perubahan aplikasi. Ulangi langkah Spa di atas dengan `2025/race/2` dan `2026/race/2`, masing-masing memakai `.cache/shanghai.json` sebelum mengambil musim berikutnya.

- R2 2025 (5.352 m) lulus clearance. R2 2026 (5.412 m) gagal di empat sampel bahu kiri dekat T3. Tidak ada temuan di aspal. Pada 420 frame per musim, pemeriksaan lintasan sendiri memberi hasil yang sama dengan pemeriksaan lengkap. Lingkungan sendiri lulus untuk kedua musim.
- Ringkasan pemeriksa hanya menampilkan lokasi terburuk tiap objek. Salinan diagnostik lokal mencatat setiap entri `hit` dan tinggi hasil interpolasi segitiga tepat di koordinat sampel. Keempat temuan berasal dari pemeriksaan permukaan curam dalam radius horizontal 0,5 m pada mesh `SlipstreamTrackGroup verge`. Ambang 0,30 m tetap berlaku.

| Jarak putaran 2026 | Ke kiri dari tengah | Tinggi terdeteksi | Maksimum tepat di sampel |
|---|---|---|---|
| 881,44 m | 24,75 m | 31,08 cm | 13,81 cm |
| 881,44 m | 24,00 m | 30,73 cm | 13,23 cm |
| 881,44 m | 23,25 m | 30,01 cm | 12,66 cm |
| 918,43 m | 20,25 m | 32,30 cm | 5,77 cm |

Segitiga pemicu berasal dari rentang `aArcMeters` 877,33–879,39 m dan 910,41–912,45 m. Periksa lipatan bahu di dua rentang tersebut sebelum menilai apakah peringatan perlu ditangani di geometri atau pemeriksa.

- `CHANNEL=chromium node scripts/circuit-3d.mjs measure 2026/race/2` pada Chromium 1440×810 dengan GPU perangkat lunak mencatat puncak 119 draw call dan 0,25 juta segitiga. Mobil terhalang 2 dari 60 sampel Heli (batas 3). Foto pada detik 0,7672 dan 3,836 mengonfirmasi jembatan putih di lurus start (`#dfe3e6`) menutupi mobil.
- Pada 24 foto lain dari Heli dan Chase di detik 10, 14 sampai 21 setiap detik, 30, 50 dan 70, mobil terlihat. Belum mengukur atau memotret musim 2025, menguji GPU fisik, HP atau Safari.
- Typecheck, check:3d, check:boundaries dan build lulus dengan peringatan ukuran bundel. Shanghai tidak termasuk data clearance bawaan check:3d.

## Efek mobil saat rem: pegas pitch dan bodi (27 Desember 2026, cabang `feat/s08-brake-pitch-bounce`, S08)

- Sudah ada sebelumnya: hidung turun saat rem dari `longitudinalG` (`-lonG * 0,0085`, dibatasi -0,028 sampai 0,042 rad), tetapi memakai redaman orde pertama (`damp`, λ 14), jadi tidak pernah memantul. Glow rem hanya lampu.
- Sekarang: dua pegas teredam (`stepSpring`, ω 8,5 rad/s, ζ 0,25) untuk pitch dan ketinggian pivot bodi (turun hingga 0,0035 m per 1 g rem, dibatasi 5 g). Saat rem dilepas bodi naik melewati posisi netral lalu tenang. Reset kecepatan pegas saat lompat (`jumped`).
- Tidak mengubah geometri, jumlah draw call, aset, jalan, kamera, atau data lap. Tidak diukur dengan `measure` karena tidak ada objek baru. Pemeriksaan: `check:car-spring` (overshoot sekitar 44 %, dering dua kali, pantulan di bawah netral setelah lepas rem, stabil pada 0,05 s). Ditambahkan ke `check:3d`.
- Belum: dilihat di browser (gerak mobil tidak ditangkap), GPU nyata, HP, Safari. Efek mengikuti kualitas tidak diperlukan karena biayanya hanya dua pembaruan transform per bingkai.
- Yang belum dikerjakan dari daftar optimasi: asap volumetrik, bekas ban dinamis, LOD, dan BatchedMesh.

## Asap ban di belakang mobil (27 Desember 2026, cabang `feat/s08-tyre-smoke`, S08.3)

- Sebelumnya tidak ada asap di belakang mobil. Kata "Smoke" di `nightflight-car.ts` hanya untuk kaca.
- Pilihan: billboard lembut (bukan raymarching volumetrik, yang mahal bersama MSAA, bloom dan bayangan). 36 puff di satu mesh dengan shader sederhana, satu draw call. Puff keluar dari dua roda belakang saat rem 55 % ke atas atau slide di atas 2,4 g (di atas 50 km/h), memudar dalam 1,4 sampai 2,2 detik, dan membesar dari 0,9 m ke 3,3 m.
- Mesh ditambahkan ke `carsRoot` di `NightFlightCanvas.tsx` (dua baris), dan ikut `setVisible`. Puff dibersihkan saat lompat dan saat `resetTrail`.
- Tidak mengubah geometri jalan, kerb, pagar, kamera, atau file venue. Pemeriksaan: `check:car-smoke` (gerbang, kurva opasitas, ukuran), ditambahkan ke `check:3d`.
- Belum: dilihat di browser, GPU nyata, HP, Safari. Tidak diukur dengan `measure`, karena hanya satu mesh tambahan dan tanpa objek baru. Belum ada pengurangan jumlah puff di tier Hemat.

## Bekas ban dinamis di belakang mobil (27 Desember 2026, cabang `feat/s08-tyre-marks`, S08.4)

- Sebelumnya bekas ban hanya statis di aspal (dicat saat pembuatan jalan), tanpa bekas ban dari mobil yang sedang berjalan.
- Dua roda belakang meninggalkan pita gelap (0,34 m lebar) saat slide di atas 1,6 g atau rem di atas 70 %, dengan kecepatan minimal 60 km/h. Sampel tiap 1/30 detik per sisi, sehingga ada 30 segmen per detik per sisi. Ring buffer 180 segmen per sisi, memudar dalam 6 detik.
- Satu mesh, satu draw call. Memakai alpha dari atribut warna 4 komponen (three.js r187 mendukungnya). Polygon offset mencegah z-fighting dengan aspal.
- Mesh ditambahkan ke `carsRoot` di `NightFlightCanvas.tsx` (dua baris), dan ikut `setVisible`. Bekas ban dibersihkan saat lompat dan saat `resetTrail`.
- Roda depan belum ikut. Bekas ban dari roda depan mungkin perlu jika ingin lebih terlihat saat understeer.
- Tidak mengubah jalan, kerb, pagar, kamera, atau file venue. Pemeriksaan: `check:tyre-marks`, ditambahkan ke `check:3d`.
- Belum: dilihat di browser, GPU nyata, HP, Safari. Tidak diukur dengan `measure`.

## Silverstone: kota dari OpenStreetMap (28 Desember 2026, S06.4)

Cabang `feat/s06-silverstone-osm-town` dari `origin/main` di `770a577`. Resep L dipakai seperti Baku, Miami dan Hungaroring. `public/3d/silverstone.bin` dibuat dengan `node scripts/circuit-3d.mjs map silverstone` pada percobaan pertama: 28 KB, 211 rumah dekat jalan, 89 lebih jauh, 36 jalan, 1.388 pohon. Tinggi 654 rumah ditebak dari jenis dan ukurannya, tidak dari data. Tidak ada landmark yang ditambahkan (S06.5 belum).

- File venue hanya berubah di impor, `load: () => loadMap("silverstone")`, blok kota di akhir `buildSilverstone` (`buildMapTown`, `buildPeople`), dan `update` serta `planHeli` pada nilai balik. Jalan, kerb, pagar dan kamera tidak diubah.
- Draw call 348 menjadi 435 (batas 450, jarak tipis). Segitiga 0,49 juta menjadi 0,57 juta (target 1,2 juta). Mobil terhalang 0 dari 60 sampel Heli sebelum dan sesudah.
- `pnpm typecheck`, `pnpm check:3d` dan `pnpm check:boundaries` lulus. Clearance Silverstone 2026 R9 (`.cache/silverstone.json`): `3D clearance: ok`, 420 frame, 0 titik di aspal, 0 di tepi, tanpa baris "no room".
- Browser Chromium di 1440×810 dan 390×844, 8 bidikan per ukuran (Heli dan Chase pada 10, 30, 50 dan 70 detik). Chase 1440 pada 50 detik dan Chase 390 pada 30 detik memperlihatkan rumah putih-krem dengan balkon di luar pagar sisi kiri, yang tidak ada di foto sebelum perubahan. Heli pada 30, 50 dan 70 detik tidak memperlihatkan rumah. Frame lain belum dilihat satu per satu. Tidak ada error halaman atau konsol.
- Kredit © OpenStreetMap contributors tampil di bawah tengah layar (tooltip memuat ODbL 1.0 dan lisensi lintasan MIT), sama dengan Baku dan Miami. Kredit datang dari berkas peta, tidak perlu kode tambahan.
- Belum: GPU fisik, HP asli, Safari. Belum dinilai dari kamera Heli di lebih banyak waktu. Dekat batas draw call; tambahan di Silverstone perlu diukur ulang.

## Monza: kota asli dari OpenStreetMap (28 Desember 2026, cabang `feat/s06-monza-osm-town`, S06.4)

- Resep L di `nightflight-venue-monza.ts`: `loadMap("monza")` dan `buildMapTown(kit, { id: "monza" })`, ditempatkan setelah hutan dan pohon sehingga kota mengisi tanah yang tersisa. Ditambah `buildPeople` untuk penonton di balkon. Tidak ada rumah yang digambar tangan.
- `public/3d/monza.bin` dari `circuit-3d.mjs map monza` (93 KB): 270 rumah dekat lintasan, 2.172 lebih jauh, 165 jalan, 1.500 pohon. Tinggi 3.662 rumah ditebak skrip (dicetak oleh skrip).
- `skip` menjadi `["stands", "city"]` saat kota ada. Pohon taman tidak dilewatkan. Jalan, kerb, pagar, kamera tidak diubah.
- Kredit OpenStreetMap tampil otomatis dari berkas peta (`NightFlightCanvas`): "© OpenStreetMap contributors" di bawah layar, sama seperti Baku dan Miami.
- Pemeriksaan: `pnpm typecheck` lulus; `check:3d` mencetak `3D clearance: ok`; `check:boundaries` ok; pemeriksa clearance Monza (`.cache/monza.json`, 420 bingkai): 0 titik di jalan, 0 di sampingnya.
- `measure 2026/race/13`: 404 draw call (batas 450), 0,75 juta segitiga (target 1,2 juta), mobil tertutup di 2 dari 60 momen (8,9 dan 49,8 detik, sama seperti sebelumnya, oleh mesh gedung putih yang sudah ada).
- Browser, 1440 dan 390 px, Circuit, Heli dan Chase pada 10, 30, 50, 70 detik: tidak ada error halaman. Jalan tidak terhalang; mobil terlihat. Kota hanya tampak sebagai kelompok rumah di tepi taman; hutan menutupi sisanya, sesuai panduan untuk sirkuit dalam taman.
- Belum: landmark (S06.5 belum ada sumber yang bisa diperiksa, jadi tidak ditambahkan); tinggi rumah masih tebakan; dilihat hanya di Chromium dengan GPU perangkat lunak, belum di GPU nyata, HP atau Safari. Papan pagar bersama masih memuat nama aplikasi lain (kode bersama, di luar file ini).

## Marina Bay: kota dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-marinabay-osm-town`, S06.4)

- Resep L di `nightflight-venue-marina-bay.ts`: `load: () => loadMap("marina-bay")`, dan `buildMapTown(kit, { id: "marina-bay" })` di `build()` setelah lampu malam dan sebelum pembuatan tanah. Penonton di balkon lewat `buildPeople`; `setNight` masuk ke `onNight`; `update` mengikuti kota (hanya untuk LOD kota). `planHeli` sengaja tidak dipakai: di `src/client/components/nightflight/NightFlightCanvas.tsx` (`rt.env?.heli`) ia mengganti jalur kamera Heli, dan kamera tidak boleh diubah di venue ini. `skip` tidak berubah (`city` dan `trees` sudah dilewati). Jalan, kerb, pagar, kamera dan landmark (menara, bianglala, jembatan) tidak diubah; kota hanya mengisi yang tersisa.
- `public/3d/marina-bay.bin` dari `circuit-3d.mjs map marina-bay` pada percobaan pertama (98 KB): 67 rumah dalam 150 m dan 391 dalam 500 m dari jalan, 1.524 blok sederhana lebih jauh, 823 jalan, 706 pohon. Tinggi 932 rumah ditebak. Tidak "hampir tanpa bangunan", jadi kota dibuat.
- Tidak ada crash di `city.js`, jadi tidak ada workaround dan tidak ada shortcut.
- Pemeriksaan: `pnpm typecheck` lulus; `check:3d` mencetak `3D clearance: ok`, tanpa baris "no room"; `check:boundaries` ok.
- `measure 2026/race/17` (Singapura 2026 adalah R17; R18 di aplikasi ini adalah GP AS): 273 draw call (batas 450), 0,99 juta segitiga (target 1,2), mobil tertutup di 2 dari 60 momen (54 dan 83 detik, keduanya objek arsitektur Marina Bay, bukan rumah kota; batas 3). `measure 2025/race/18` tidak selesai di sini karena render perangkat lunak terlalu lambat.
- Browser, 1440 dan 390 px, 2026 R17, Heli dan Chase pada 10, 30, 50 detik: tidak ada error halaman atau konsol. Jalan tidak terhalang; mobil terlihat. Kredit "© OpenStreetMap contributors" terlihat di bawah layar.
- Kota ada di scene (`MapTown`: 127 mesh, sekitar 0,1 juta segitiga, terlihat). Tetapi di empat bingkai Heli/Chase dan satu bingkai Circuit, rumah hampir tertutup tribun, pohon dan skyline Marina Bay sendiri; hanya beberapa rumah putih di tepi yang terbaca. Belum dinilai bagus oleh pemilik; mungkin perlu pengaturan lain.
- Belum: landmark tambahan (S06.5); tinggi rumah tebakan; GPU nyata, HP dan Safari belum dicoba; kamera Circuit belum benar-benar tampil (tombol Circuit tidak terpilih di bingkai ini).

## Suzuka: kota dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-suzuka-osm-town`, S06.4)

- Resep L di `nightflight-venue-suzuka.ts`: `load: () => loadMap("suzuka")`, `buildMapTown(kit, { id: "suzuka" })` di akhir `buildSuzuka` (setelah pagar dan hutan), dan `buildPeople` untuk penonton di balkon. `skip` menambah `"city"` hanya bila kota ada; `update` dan `planHeli` mengikuti kota. Jalan, kerb, pagar dan kamera tidak diubah.
- `public/3d/suzuka.bin` dari `circuit-3d.mjs map suzuka` pada percobaan pertama (26 KB): 158 rumah dekat jalan, 103 lebih jauh, 32 jalan, 913 pohon. Dihitung ulang dari berkas: 83 rumah dalam 150 m dan 192 dalam 500 m dari garis lintasan. Itu tidak "hampir tanpa bangunan", jadi kota dibuat. Tinggi rumah ditebak dari jenis dan ukurannya, tidak dari data.
- Tidak ada crash di `city.js` (`triangulateShape`), jadi tidak perlu workaround dan tidak ada shortcut.
- Pemeriksaan: `pnpm typecheck` lulus; `check:3d` mencetak `3D clearance: ok` (tanpa baris "no room"); `check:boundaries` ok; pemeriksa clearance Suzuka 2026 R3 (`.cache/suzuka.json`, 420 bingkai): 0 titik di jalan, 0 di sampingnya.
- `measure 2026/race/3`: 204 draw call (batas 450), 0,44 juta segitiga (target 1,2 juta), mobil tertutup di 0 dari 60 momen.
- Browser, 1440 dan 390 px, Heli dan Chase pada 10, 30, 50, 70 detik: tidak ada error halaman atau konsol. Jalan tidak terhalang. Kredit "© OpenStreetMap contributors" terlihat di bawah layar.
- Belum terkonfirmasi: rumah belum jelas terlihat di bingkai yang sudah dilihat. Hutan menutupi sebagian besar pandangan. Di Chase 390 px pada 30 detik ada bangunan putih di luar pagar; belum dipastikan itu rumah kota atau bangunan yang sudah ada.
- Belum: landmark (S06.5); tinggi rumah masih tebakan; GPU nyata, HP dan Safari belum dicoba.

## Kota asli Spielberg dari OpenStreetMap (28 Desember 2026, cabang `feat/s06-spielberg-osm-town`, S06.4)

- Resep L untuk Spielberg. `circuit-3d.mjs map spielberg` mengunduh 56 rumah dekat jalan, 361 lebih jauh, 30 jalan dan 1.500 pohon, ditulis ke `public/3d/spielberg.bin` (28 KB). Skrip menebak tinggi 574 rumah.
- `nightflight-venue-spielberg.ts`: `load` untuk peta, `buildMapTown` setelah chalet T3/T5/T7/T10 dan sebelum penggabungan mesh, `buildPeople` untuk tamu di balkon, serta `planHeli` dan `update` dari kota. Bila kota ada, `city` ikut dilewati (tidak berpengaruh di Spielberg, yang tidak punya kota umum). Jalan, kerb, pagar, kamera, banteng, stand T3, pit, tribun dan pohon cemara tidak diubah.
- Kredit "© OpenStreetMap contributors" tampil di layar lewat `mapOf` seperti Baku dan Miami. Tidak perlu tambahan.
- Clearance: `check:3d` ok, tetapi daftarnya tidak memuat Spielberg. Lap 2026 R8 dari `.cache/spielberg.json` lulus: 420 bingkai, 0 titik di aspal atau bahu, tanpa baris `no room`.
- `measure 2026/race/8`: 179 draw call dan 0,29 juta segitiga, mobil terhalang 0 dari 60. Venue tanpa kota (`main`) mengukur 296 draw call dan 0,48 juta segitiga. Angka 296 bukan penurunan karena kota: itu frame dua pass (scene digambar dua kali dalam satu frame). Kota menambah sekitar 15 draw call, bukan mengurangi. Pemeriksaan ulang pada momen yang sama, hanya frame satu pass, 12 momen per kamera, jeda 3 detik setelah ganti kamera: chase 140 tanpa kota dan 154 dengan kota, heli 110 dan 126, Cockpit 134 dan 152. Dengan kota, 179 adalah maksimum satu pass (chase). Kota berisi 81 mesh; 7 sampai 42 ada di frustum per sampel, dan 3 sampai 15 disembunyikan LOD jarak dari vendor (grup yang jauh dari kamera), bukan hilang. Gambar overview dengan semua mesh kota dipaksa tampil sama dengan yang biasa. Bukti: `/tmp/claude-1000/-home-dickysurya-projects-pribadi-slipstream/4019dc09-49c8-47c7-8769-6590e3f1100a/scratchpad/town-count/` (`with-passes.json`, `without-passes.json`, `with-full-overview.png`). Kedua angka di bawah batas.
- Browser, Chromium bawaan Playwright, GPU perangkat lunak, 1440×810 dan 390×844: tanpa error halaman. Di Chase detik 18 banteng dan stand T3 terlihat di kedua ukuran. Di Heli detik 10 terlihat satu blok rumah berjendela dan berbalkon dekat tikungan 2. Foto kota secara menyeluruh belum diperiksa.
- Belum: landmark (S06.5), HP fisik, Safari, GPU nyata.

## Kota asli Austin dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-austin-osm-town`, S06.4)

- `circuit-3d.mjs map austin` pada percobaan pertama: `public/3d/austin.bin` 20 KB, 66 rumah dekat jalan, 238 lebih jauh, 11 jalan, 30 pohon. Tinggi 386 rumah ditebak skrip, tidak dari data. Jumlah itu cukup, jadi kota dibuat; tidak ada rumah yang digambar tangan. Tidak ada landmark ditambahkan (S06.5 belum).
- `nightflight-venue-austin.ts`: `load: () => loadMap("austin")`, `buildMapTown` setelah hutan Esses dan back straight dan sebelum semak (semak menjauh dari rumah), `buildPeople` untuk penonton di balkon, serta `update` dan `planHeli` pada nilai balik. `skip` tidak berubah (Austin tidak punya kota umum). Jalan, kerb, pagar dan kamera tidak diubah.
- `check:3d` mencetak `3D clearance: ok`. Lap Austin 2026 R18 (`.cache/austin.json`, 420 bingkai): 0 titik di aspal, 0 di sampingnya, tanpa baris `no room`. `check:boundaries` ok, `typecheck` lulus.
- `measure 2026/race/18`: paling banyak 294 draw call (batas 450), 0,57 juta segitiga (target 1,2 juta), mobil tertutup di 0 dari 60 momen Heli. Probe sementara 30 momen per kamera (tidak masuk repo): sebagian besar bingkai satu pass perspektif dengan 250 sampai 314 draw call. Beberapa bingkai punya dua pass (Heli 2 dari 30, Chase 1 dari 30), jumlahnya sampai 526. `planHeli` hanya mengubah posisi heli, bukan jumlah pass. Belum dicek apakah bingkai dua pass sudah ada sebelum perubahan ini.
- Browser, Chromium Playwright, GPU perangkat lunak, 1440×810 dan 390×844, Circuit/Heli/Chase pada 10, 30, 50, 70 detik: tanpa error halaman atau konsol. Kota terlihat di Chase 1440 pada 50 detik (rumah putih berjendela dan deretan rumah di cakrawala) dan di Heli 1440 pada 70 detik (deretan bangunan di balik pagar, tepi atas bingkai). Heli 1440 pada 30 detik dan Heli 390 pada 50 detik menampilkan lintasan tanpa rumah. Lima dari 16 bidikan dilihat; sisanya belum.
- Kredit `© OpenStreetMap contributors` tampil di bawah tengah layar pada 1440 px, sama seperti Silverstone.
- Belum: landmark (S06.5), tinggi rumah masih tebakan, GPU nyata, HP fisik, Safari.

## Catalunya: kota dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-catalunya-osm-town`, S06.4)

Resep L dipakai seperti Silverstone dan Monza. `public/3d/catalunya.bin` dibuat dengan `node scripts/circuit-3d.mjs map catalunya` pada percobaan pertama: 27 KB, 138 rumah dekat jalan, 226 lebih jauh, 155 jalan, 271 pohon. Tinggi 503 rumah ditebak dari jenis dan ukurannya, tidak dari data. Data cukup banyak, jadi kota dibuat. Tidak ada landmark yang ditambahkan (S06.5 belum).

- File venue hanya berubah di impor, `load: () => loadMap("catalunya")`, blok kota di akhir `buildCatalunya` (`buildMapTown`, `buildPeople`), dan nilai balik (`update`, `planHeli`, `city` di `skip` saat kota ada). Jalan, kerb, pagar, kamera dan pinus tidak diubah; `trees` tidak di-skip, karena hutan pinus adalah bagian dari sirkuit taman.
- Draw call 388 (batas 450), segitiga 0,57 juta (target 1,2 juta). Mobil terhalang 0 dari 60 sampel Heli.
- `pnpm typecheck`, `pnpm check:3d` dan `pnpm check:boundaries` lulus. Hasil: `3D clearance: ok`, tanpa baris "no room".
- Browser Chromium di 1440×810 dan 390×844: tidak ada error halaman atau konsol. Heli pada 60 detik (1440) memperlihatkan rumah bertingkat dengan balkon di balik pagar; lintasan dan mobil tetap terlihat. Circuit pada 40 detik memperlihatkan lintasan dan pinus tanpa rumah, sesuai sirkuit taman yang hanya menampilkan kota di cakrawala dan dekat pintu masuk. Frame lain belum dinilai satu per satu.
- Kredit © OpenStreetMap contributors tampil di bawah tengah layar pada kedua ukuran.
- Belum: GPU fisik, HP asli, Safari; FPS dan klip belum diukur. Pertanyaan terbuka (pohon Aleppo, punggung Serralada, gantri) tidak diubah dan belum diverifikasi.

## Kota asli Interlagos dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-interlagos-osm-town`, S06.4)

- Resep L di `nightflight-venue-interlagos.ts`: `load` memuat peta (`loadMap("interlagos")`), `buildMapTown` ditempatkan setelah tribun, rumah danau, pohon dan resep J (sebelum `return`), `buildPeople` untuk penonton di balkon, serta `update` dan `planHeli` dari kota. `skip` tetap `["pit", "stands", "city"]`. Jalan, kerb, pagar dan kamera tidak diubah.
- `public/3d/interlagos.bin` dari `circuit-3d.mjs map interlagos` pada percobaan pertama (429 KB): 2.242 rumah dekat jalan, 6.406 lebih jauh, 396 jalan, 744 pohon. Skrip menebak tinggi 519 rumah.
- Galat bersama di `city.js` (bukan di venue): `THREE.ShapeUtils.triangulateShape` menghapus titik penutup dari array yang juga dipakai `cap`. Satu kontur rumah yang menutup dirinya sendiri membuat `city.js:292` melempar `Cannot read properties of undefined (reading 'x')`, sehingga pemeriksa clearance tidak bisa jalan. Perbaikan di venue: `load` membuka kontur semacam itu (ditandai `shortcut:` di kode). Perbaikan permanen: `city.js` menyalin titik sebelum triangulasi, lalu baris itu bisa dihapus. Belum dikerjakan karena `city.js` di luar daftar berkas yang boleh diubah panduan. Mexico City dan Zandvoort mengalami galat `city.js` yang tercatat di atas; penyebabnya belum diperiksa, mungkin sama.
- `pnpm typecheck`, `pnpm check:3d` (`3D clearance: ok`, tanpa baris "no room") dan `pnpm check:boundaries` lulus. Pemeriksa clearance pada `.cache/interlagos.json` (2026 R20): 420 bingkai, 0 titik di aspal, 0 di sampingnya.
- `measure 2026/race/20`: 315 draw call (batas 450), 0,92 juta segitiga (target 1,2), mobil tertutup 0 dari 60 momen. Angka lama di PR #60 adalah 261 dan 0,57 juta, tetapi belum diukur ulang pada commit yang sama tanpa kota.
- Browser Chromium bawaan Playwright, GPU perangkat lunak, 1440×810 dan 390×844, Circuit, Heli dan Chase pada 10 sampai 70 detik. Tidak ada error halaman. Jalan dan mobil tidak terhalang. Kredit "© OpenStreetMap contributors" tampil di bawah layar pada kedua ukuran. Kota baru tampak sebagai atap rumah di atas hutan milik venue, di tepi tampilan Circuit dan di sebagian bingkai Heli. Hutan itu masih menutupi sebagian besar kota. Empat dari sepuluh bingkai dilihat.
- Belum: landmark (S06.5, tidak ditambahkan), tinggi rumah masih tebakan, GPU nyata, HP, Safari, dan pengukuran ulang tanpa kota sebagai pembanding.

## Sepang: kota dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-sepang-osm-town`, S06.4)

- Cabang dari `origin/main` di `cf4e23a`. Resep L seperti Silverstone, Monza dan Interlagos. `public/3d/sepang.bin` dari `circuit-3d.mjs map sepang` pada percobaan pertama: 22 KB, 119 rumah dekat jalan, 35 lebih jauh, 38 jalan, 1.500 pohon. Tinggi rumah ditebak dari jenisnya, tidak dari data. Tidak ada landmark (S06.5 belum).
- Hitungan dari berkas peta, jarak ke garis tengah jalan: dalam 150 m ada 56 rumah; dalam 500 m ada 136 (119 rumah dan 17 rumah sederhana). Ini cukup banyak, jadi kota dibangun dan tidak dianggap "tidak perlu".
- Berkas venue: impor, `load: () => loadMap("sepang")`, blok kota sebelum blok hutan dan kebun sawit (kebun memakai `claim` kota, jadi pohon menjauh dari rumah), `update` dan `planHeli` pada nilai balik. Jalan, kerb, pagar, kamera dan vegetasi PR #106 tidak diubah. Skip tetap `trees`, `city`, `stands`, `masts`, `bridges`, `pit`.
- Percobaan pertama gagal di `check-3d-clearance` untuk Sepang: satu dinding "Monégasque facades" (mesh kota dari city.js) berdiri di tanah terbuka 26 m dari garis tengah, pada 2.510 m. Perbaikan: rumah tidak boleh berada dalam 6 m dari pagar (`taken: kit.taken || !clear(x, z, 6)`). Setelah itu 0 titik di jalan, 0 di sampingnya.
- Tidak ada crash `triangulateShape`, jadi tidak ada workaround di `load`.
- Pemeriksaan: `pnpm typecheck` lulus; `check:3d` mencetak `3D clearance: ok` (catatan: `check:3d` tidak memuat Sepang; pemeriksaan Sepang dijalankan langsung pada `.cache/sepang.json`, `3D clearance: ok`, tanpa baris "no room"); `check:boundaries` ok.
- `measure 2026/race/16`: 369 draw call (batas 450), segitiga paling banyak 0,97 juta (target 1,2 juta), mobil tertutup di 0 dari 60 momen. Catatan sebelumnya 169 draw call (sesi lain, sebelum kota) sehingga kota menambah sekitar 200 draw call. Angka ini lebih dekat ke batas 450 daripada venue lain; perlu diukur ulang bila ada tambahan.
- Browser Chromium, 1440×810 dan 390×844, Heli dan Chase pada 10, 30, 50 dan 70 detik. Tidak ada error halaman atau konsol. Rumah putih tampak di sela kebun dekat jalan pada bidikan Heli dan Chase; jalan dan mobil tidak terhalang. Kredit "© OpenStreetMap contributors" terlihat di bawah layar pada kedua ukuran.
- Belum: landmark (S06.5); tinggi rumah masih tebakan; GPU fisik, HP dan Safari belum diuji; tidak semua bidikan dinilai satu per satu.

## Melbourne: kota asli dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-melbourne-osm-town`, S06.4)

- Cek sebelum membuat kota: dalam 150 m dari jalan ada 116 rumah, dalam 500 m ada 2.899 (dihitung dari `public/3d/melbourne.bin`: 1.748 rumah dekat dan 5.296 lebih jauh, dengan jarak blok dihitung ulang dari kontur). Jumlah itu cukup untuk kota, jadi resep L dipakai, tidak ditolak sebagai "no town needed".
- `node scripts/circuit-3d.mjs map melbourne` berhasil pada percobaan pertama: 235 KB, 844 jalan, 1.500 pohon. Tinggi 4.547 rumah ditebak skrip. Tidak ada landmark (S06.5 belum).
- File venue: `load: () => loadMap("melbourne")`, lalu `buildMapTown(kit, { id: "melbourne" })` dan `buildPeople` di akhir `build`, sebelum `towers.flush`. Tambahan: `nightJobs.push(town.setNight)`, serta `update` dan `planHeli` di nilai balik. `skip` tetap `["city"]`. Jalan, kerb, pagar dan kamera tidak diubah. Tidak ada workaround `triangulateShape`, karena data tidak membuat crash.
- Pemeriksaan: `pnpm typecheck` lulus; `check:3d` mencetak `3D clearance: ok`; `check:boundaries` ok. Pemeriksa clearance Melbourne 2026 R1 (`.cache/melbourne.json`, 420 bingkai): 0 titik di jalan, 0 di sampingnya, tanpa baris "no room".
- `measure 2026/race/1`: 322 draw call (batas 450), 0,56 juta segitiga (target 1,2), mobil tertutup 0 dari 60 momen. Pengukuran ini tidak dibandingkan dengan `main` tanpa kota. Angka lama di catatan Melbourne di atas (355 dan 0,59 juta) berasal dari commit lain.
- Browser Chromium, GPU perangkat lunak, 1440×810 dan 390×844, Heli dan Chase pada 10, 30, 50 dan 70 detik. Tidak ada error halaman. Jalan tidak terhalang dan mobil terlihat. Kredit "© OpenStreetMap contributors" terlihat di bawah layar pada kedua ukuran. Di Chase 1440 pada 50 detik, rumah putih-krem dan menara modern tampak di balik deretan pohon taman. Di Heli, kota hanya tampak di tepi, karena taman dan danau menutupi sebagian besar bingkai. Dilihat satu per satu hanya tiga bidikan (1440 Heli 30 s, 1440 Chase 50 s, 390 Heli 50 s); bidikan lain belum dilihat.
- Belum: landmark (S06.5), tinggi rumah masih tebakan, GPU nyata, HP asli, Safari, dan pembanding tanpa kota.

## Lusail: kota asli dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-lusail-osm-town`, S06.4)

- Cek sebelum membuat kota: dalam 150 m dari jalan ada 91 rumah; dalam 380 m ada 140 (semuanya dalam 500 m). Ada 57 blok lagi antara 380 dan 900 m, tetapi jaraknya tidak disimpan di berkas, jadi tidak dihitung ke 500 m. Jumlah itu cukup untuk kota, jadi resep L dipakai, tidak ditolak sebagai "no town needed".
- `node scripts/circuit-3d.mjs map lusail` berhasil pada percobaan pertama: 28 KB, 122 jalan, 1.500 pohon. Tinggi 259 rumah ditebak skrip, dari seluruh unduhan (termasuk yang di luar 900 m). Data kawasan baru Lusail tipis: kawasan stadion sekitar 1 km dari lintasan berada di luar radius 900 m, jadi tidak ada di kota. Tidak ada landmark (S06.5 belum).
- Lusail 2026 adalah R22 (`2026/race/22`). Clearance dan `measure` memakai ronde ini.
- Berkas venue: `load: () => loadMap("lusail")`, blok kota di akhir `buildLusail` dengan `buildPeople` untuk penonton, `update` dan `planHeli` pada nilai balik, serta `town?.setNight(night)` di `applyAtmosphere`. `skip` tetap `["masts", "bridges", "city"]`. Menara kota dan stadion sudah memakai `claim`, dan kota menghindari area itu. Tidak ada workaround `triangulateShape`. Jalan, kerb, pagar dan kamera tidak diubah.
- Pemeriksaan: `pnpm typecheck` lulus; `check:3d` mencetak `3D clearance: ok` (catatan: `check:3d` tidak memuat Lusail; pemeriksaan Lusail dijalankan langsung pada `.cache/lusail.json`, 420 bingkai, 0 titik di jalan, 0 di sampingnya, tanpa baris "no room"); `check:boundaries` ok.
- `measure 2026/race/22`: 179 draw call (batas 450), 0,29 juta segitiga (target 1,2), mobil tertutup 0 dari 60 momen. Tidak ada pembanding tanpa kota, jadi tambahan kota tidak diukur terpisah.
- Browser Chromium, GPU perangkat lunak, 1440×810 dan 390×844, Heli dan Chase pada 10, 30, 50 dan 70 detik. Tidak ada error halaman atau konsol. Kredit "© OpenStreetMap contributors" terlihat di bawah layar pada kedua ukuran. Di Chase 1440 pada 50 detik dan Chase 390 pada 30 detik, rumah berlampu malam tampak di cakrawala di balik pagar; jalan tidak terhalang dan mobil terlihat. Heli pada 30 dan 70 detik di 1440 tidak memperlihatkan rumah. Bidikan lain belum dilihat satu per satu.
- Belum: landmark (S06.5), tinggi rumah masih tebakan, GPU nyata, HP asli, Safari, dan pembanding tanpa kota.

## Las Vegas: kota asli dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-lasvegas-osm-town`, S06.4)

- Cek sebelum membuat kota: dari `public/3d/las-vegas.bin`, 168 rumah dalam 150 m dan 518 dalam 500 m dari garis lintasan. Itu cukup untuk kota, jadi resep L dipakai dan tidak ditolak sebagai "no town needed".
- `node scripts/circuit-3d.mjs map las-vegas` berhasil pada percobaan pertama: 88 KB, 709 jalan, 439 pohon, 420 rumah dekat jalan dan 547 lebih jauh. Tinggi 1.114 rumah ditebak skrip. Tidak ada landmark (S06.5 belum).
- Filler dari PR #107 (33 bangunan) dibiarkan. Kota dibangun setelah hotel dan sebelum filler, dan filler memakai `clear`, sehingga filler yang jatuh di atas klaim kota dilewati. Tidak ada yang terlewati: 33 filler dengan kota dan 33 tanpa kota. Jadi kota tidak menimpa filler dan tidak ada gedung ganda. Pilihan ini paling sederhana; tidak ada filler yang dihapus.
- File venue: `load: () => loadMap("las-vegas")`, `buildMapTown(kit, { id: "las-vegas" })` dan `buildPeople` sebelum filler, `town.setNight` di `applyAtmosphere`, serta `update` dan `planHeli` di nilai balik. `skip` tidak berubah, karena `city` dan `trees` sudah dimatikan. Jalan, kerb, pagar dan kamera tidak diubah. Tidak ada workaround `triangulateShape`, karena data tidak membuat crash.
- Pemeriksaan: `pnpm typecheck` lulus; `check:3d` mencetak `3D clearance: ok` tanpa baris "no room"; `check:boundaries` ok. Pemeriksa clearance Las Vegas 2026 R21 (`.cache/las-vegas.json`, 420 bingkai): 0 titik di jalan, 0 di sampingnya.
- `measure 2026/race/21`: 276 draw call (batas 450), 0,56 juta segitiga (target 1,2 juta), mobil tertutup di 0 dari 60 momen.
- Browser Chromium, GPU perangkat lunak, 1440×810 dan 390×844, Heli dan Chase pada 10, 30, 50 dan 70 detik: tidak ada error halaman atau konsol. Jalan tidak terhalang. Kredit "© OpenStreetMap contributors" terlihat di bawah layar pada 1440 dan 390 px. Tiga bidikan sudah dilihat (1440 Heli 30 s, 1440 Chase 50 s, 390 Heli 50 s). Di Chase 1440 pada 50 detik, deretan rumah berjendela tampak di kanan; belum dipastikan mana yang kota dan mana hotel generik. Heli sebagian besar gelap, dan kota hanya tampak sedikit di pojok kanan atas.
- Belum: landmark (S06.5), tinggi rumah masih tebakan, posisi filler masih tidak terverifikasi, bingkai lain belum dilihat satu per satu, GPU nyata, HP asli dan Safari belum dicoba.

## Kota asli Jeddah dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-jeddah-osm-town`, S06.4)

- Cek sebelum membuat kota (dihitung dari `public/3d/jeddah.bin`, jarak titik sudut bangunan ke garis lintasan): dalam 150 m ada 12 bangunan, dalam 500 m ada 75 (38 rumah dekat dan 37 blok lebih jauh). Jumlah dalam 150 m paling sedikit dari venue yang sudah ada. Kota tetap dibangun karena 75 dalam 500 m bukan "hampir tanpa bangunan". Jika pemilik memilih "no town needed", cukup hapus bagian kota di venue.
- `node scripts/circuit-3d.mjs map jeddah` pada percobaan pertama (22 KB): 38 rumah dekat, 169 lebih jauh, 95 jalan, 149 pohon. Tinggi 269 rumah ditebak skrip.
- Berkas venue: `load: () => loadMap("jeddah")`, `buildMapTown(kit, { id: "jeddah", taken: ... })` sebelum `towers.flush`, `buildPeople` untuk penonton, `setNight` di `applyAtmosphere`, dan `update` serta `planHeli` di nilai balik. `skip` tetap `city`. Jalan, kerb, pagar dan kamera tidak diubah.
- Percobaan pertama gagal clearance: fasad "Monégasque facades" dan "Loggias, awnings & cornices" (keduanya dari `city.js`, milik kota sendiri, bukan garis bersama di luar kota) menempel di jalan: 22 titik di jalan, 6 di sampingnya, paling parah di 630 m, 6 m dari tengah. Perbaikan: rumah tidak boleh dalam 6 m dari jalan atau pagar, aturan yang sama dengan Sepang. Setelah itu 0 titik di jalan, 0 di samping.
- Tidak ada crash `triangulateShape`, jadi tidak ada workaround di `load`.
- Pemeriksaan: `pnpm typecheck` lulus; `check:3d` mencetak `3D clearance: ok` tanpa baris "no room"; `check:boundaries` ok. `check:3d` tidak memuat Jeddah, jadi pemeriksa clearance dijalankan langsung pada `.cache/jeddah.json` (2025 R5, 420 bingkai): 0 titik di jalan, 0 di sampingnya, `3D clearance: ok`.
- Jeddah tidak ada di kalender 2026; halaman yang dipakai `2025/race/5`.
- `measure 2025/race/5`: 314 draw call (batas 450), 0,56 juta segitiga (target 1,2), mobil tertutup 0 dari 60 momen. Pengukuran resmi hanya menunggu 4 detik setelah halaman siap, dan kota muncul lebih lambat. Percobaan pertama itu memberi 186 draw call tanpa kota. Angka 314 diukur dengan salinan sementara yang menunggu kredit OpenStreetMap (tidak di-commit).
- Browser Chromium, GPU perangkat lunak, 1440×810 dan 390×844, Heli dan Chase pada 10, 30, 50 dan 70 detik. Tidak ada error halaman. Jalan tidak terhalang dan mobil terlihat. Kredit "© OpenStreetMap contributors" terlihat di bawah layar pada kedua ukuran. Yang dilihat: 1440 Heli 30 dan 70 s, 1440 Chase 10 dan 50 s, 390 Heli 50 s, 390 Chase 30 s. Di Chase 1440 10 s ada gedung-gedung terang di kejauhan, tetapi belum dipisahkan mana rumah OSM dan mana menara milik venue.
- Belum: landmark (S06.5, tidak ditambahkan); tinggi rumah masih tebakan; 38 dari 69 mesh kota terlihat saat diperiksa lewat skrip (belum diselidiki); GPU nyata, HP, dan Safari belum diuji.

## Yas Marina: kota dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-yasmarina-osm-town`, S06.4)

- Peta tidak kosong, jadi kota dibuat (tidak ada "no town needed"). `node scripts/circuit-3d.mjs map yas-marina` pada percobaan pertama: `public/3d/yas-marina.bin` 42 KB, 188 rumah dekat jalan, 161 lebih jauh, 193 jalan, 1.221 pohon. Tinggi 583 rumah ditebak dari jenis dan ukurannya, tidak dari data. Tidak ada landmark yang ditambahkan (S06.5 belum).
- File venue: impor `loadMap` dan `buildMapTown`, `buildPeople` untuk penonton di balkon, blok kota di akhir `build` dengan `taken` yang menjaga 6 m dari jalan dan pagar (seperti Jeddah dan Sepang), `update` dan `setNight` ikut, `skip` menjadi `["masts", "city"]` saat kota ada, dan `load: () => loadMap("yas-marina")`. Hotel, marina, palem dan papan tidak diubah. Jalan, kerb, pagar dan kamera tidak diubah.
- `planHeli` sengaja tidak dipakai (aturan panduan; kamera Heli tetap). Mobil tidak terhalang 0 dari 60 momen.
- Pemeriksaan: `pnpm typecheck` lulus; `pnpm check:3d` mencetak `3D clearance: ok`; `check:boundaries` ok. Pemeriksa clearance Yas 2026 R23 (`.cache/yas-marina.json`, 420 bingkai): 0 titik di jalan, 0 di sampingnya, tanpa baris "no room".
- `measure 2026/race/23`: 339 draw call (batas 450; sebelumnya sekitar 282), 0,55 juta segitiga (target 1,2 juta; sebelumnya sekitar 0,47), mobil tertutup di 0 dari 60 momen.
- Browser, 1440×810 dan 390×844, 2026 R23, Heli dan Chase pada 10, 30, 50, 70 detik: tidak ada error halaman. Di Chase terlihat rumah krem bertingkat dengan balkon di luar pagar kanan, dan jalan tidak terhalang. Heli dari dekat hampir hanya memperlihatkan aspal dan mobil; kota tidak terlihat jelas dari sana. Kredit "© OpenStreetMap contributors" tampil di bawah tengah layar pada kedua ukuran.
- Belum: landmark (S06.5), tinggi rumah masih tebakan, GPU fisik, HP asli, Safari. Tidak ada workaround `triangulateShape` yang dibutuhkan; tidak ada fault clearance bersama.

## Kota asli Madring dari OpenStreetMap (29 Desember 2026, cabang `feat/s06-madring-osm-town`, S06.4)

- Cek sebelum membuat kota (jarak titik sudut bangunan ke garis lintasan dari data OSM mentah): dalam 150 m ada 67 bangunan, dalam 500 m ada 278. Tidak "hampir tanpa bangunan", jadi kota dibangun. Tidak ada tanda belum terverifikasi di log untuk lokasi atau tata letak Madring (header venue menyebut tiap tempat dari geometri telemetri dan sumbernya).
- `node scripts/circuit-3d.mjs map madring` berhasil pada percobaan pertama: 220 rumah dekat, 532 lebih jauh, 387 jalan, 1500 pohon (batas skrip). Tinggi 1224 rumah ditebak skrip.
- Berkas venue: `load: () => loadMap("madring")`, `buildMapTown(kit, { id: "madring", taken: ... })` dengan rumah minimal 6 m dari jalan dan pagar (aturan Sepang dan Jeddah), satu `buildPeople` untuk penonton venue dan kota, `update` di nilai balik. `planHeli` tidak dipakai. Jalan, kerb, pagar dan kamera tidak diubah. `setNight` tidak dipasang karena balapan siang.
- Tidak ada crash `triangulateShape`, jadi tidak ada workaround di `load`.
- `check:3d` mencetak `3D clearance: ok` tanpa baris "no room". Madring tidak ada di daftar `check:3d`, jadi pemeriksa clearance juga dijalankan langsung pada `.cache/madring.json` (2026 R14, 420 bingkai): 0 titik di jalan, 0 di sampingnya, `3D clearance: ok`.
- `measure 2026/race/14`: 299 draw call (batas 450), 0,51 juta segitiga (target 1,2), mobil tertutup 0 dari 60 momen.
- Browser Chromium, GPU perangkat lunak, 1440×810 dan 390×844, Heli dan Chase pada 10, 30, 50, 70 s: tidak ada error halaman. Kredit "© OpenStreetMap contributors" terlihat di bawah layar pada 1440 px (diperiksa lewat DOM) dan pada 390 px (dilihat di bidikan Heli 50 s). Tampilan Circuit 30 s: kota terlihat sebagai kelompok atap dan jalan di sisi kiri atas gambar, jalan tidak terhalang. Di bidikan Heli dan Chase rumah jarang terlihat, belum dipisahkan dengan jelas dari bangunan venue.
- Belum: landmark (S06.5, tidak ditambahkan); tinggi rumah masih tebakan; `measure` hanya sekali; GPU nyata, HP, dan Safari belum diuji.

## Gaya kota modern dan malam, culling 800 m, dan Mexico City dari OSM (31 Desember 2026, cabang `feat/3d-city-styles-culling-osm`, PR #145, commit `824290c`, S06)

- Kota OSM kini punya opsi `townStyle` (`"riviera"`, `"modern"` atau `"night"`) di `TownOptions` (`nightflight-town.ts`). Gaya ini mengatur arsitektur bangunan dan atap.
- `city.js` (vendor riviera) memotong geometri kota per blok 800 m dan hanya menggambar blok di sekitar kamera. Dengan begitu kota besar tidak membebani satu draw call penuh. Tidak ada perubahan pada jalan, kerb, pagar atau kamera venue.
- Mexico City: `public/3d/mexico-city.bin` (107.614 byte) dari OSM, dan `nightflight-venue-mexico-city.ts` diubah (64 baris). `nightflight-venue-zandvoort.ts` diubah 15 baris. Venue lain (Baku, Jeddah, Las Vegas, Lusail, Madring, Marina Bay, Miami, Yas Marina) masing-masing berubah 2 baris.
- Pemeriksaan di cabang `main` setelah merge (1 Januari 2027): `pnpm typecheck` lulus (tsc app dan worker, tanpa error); `pnpm check:3d` keluar dengan kode 0. Di dalamnya `check-3d-clearance` untuk Zandvoort 2026: 420 bingkai, 0 titik di jalan, 0 di sampingnya, `3D clearance: ok`. Pemeriksa lain (engine sound, lap motion, duel, car spring, car smoke, tyre marks) juga ok.
- Belum dicek di log ini: pemeriksa clearance khusus Mexico City, `measure` (draw call dan segitiga), tampilan browser di gaya modern dan malam, GPU nyata, HP, dan Safari. Jumlah draw call setelah culling belum diukur ulang.

## Jarak bahu jalan, garis balap gas dan rem, momen kunci Ghost, dan DDocs (31 Desember 2026, cabang `feat/3d-learn-clearance-ddocs`, PR #146, commit `cbdf962`, S03 dan S08)

- Perbaikan jarak bahu jalan bersama ada di `nightflight-scene-builders.ts` (31 baris), jadi berlaku untuk semua venue yang memakainya dan tidak perlu perbaikan per venue.
- Garis balap 3D kini berwarna menurut gas dan rem (`nightflight-car.ts`, 47 baris). Ada tombol "Momen Penentu" di Ghost Battle untuk momen kunci perbandingan (`nightflight-duel.ts`, 75 baris; `NightFlightHud.tsx`, 47 baris). Sumber data gas dan rem belum dibaca ulang untuk log ini.
- Integrasi TracingInsights dan DDocs di `RaceControlPanel.tsx` (215 baris). Data baru: `src/shared/types.ts` (+27), `src/client/lib/api.ts` (+8), rute atlas (+27) dan `external-datasets.ts` (+212) di worker.
- Pemeriksaan: `pnpm typecheck` lulus; `pnpm check:3d` keluar dengan kode 0 (termasuk `check-duel` ok, `check-car-smoke` ok, `check-3d-clearance` ok). Tidak ada tes browser baru di log ini.
- Belum dicek di log ini: tampilan garis gas dan rem di layar sungguhan, tombol Momen Penentu di HP, panel DDocs dan TracingInsights dengan data nyata, dan `measure`. Belum ada uji di GPU nyata atau HP fisik.

## Verifikasi S08 di browser (1 Januari 2027, cabang `docs/s08-brake-effects-verify`, S08)

- Tujuan: menutup kata "dilihat di browser" pada S08.1 sampai S08.4. Tidak ada perubahan kode. Kriteria tidak dicentang karena belum semua terlihat.
- Build produksi (`vite build` dan `vite preview`), `/api` diarahkan ke produksi. Chromium headless via playwright-core, GPU perangkat lunak (SwiftShader), DPR 1. Sumber bukti tidak masuk repo.
- Sirkuit: 2026 R23 Abu Dhabi, lap pole VER (lap 14, 84,164 dtk). Zona rem tikungan 6 sekitar 36,0 dtk. Pemutaran 1,5×. Aplikasi menurunkan kualitas ke "hemat" dalam beberapa detik.
- Hasil per kriteria:
  - S08.1 (hidung turun): tidak terlihat pada kamera heli (37,00 dtk) dan T-cam (37,93 dtk). Skala terlalu kecil untuk dinilai.
  - S08.2 (bodi turun): tidak terlihat pada tangkapan yang sama.
  - S08.3 (asap ban): terlihat di kamera heli, rem 100 %, 1440 px (37,00 dtk, 166 km/h; 37,85 dtk, 101 km/h) dan 390 px sentuh (37,02 dtk, 164 km/h, satu gumpalan; 37,57 dtk, 115 km/h, dua gumpalan). Di kamera Chase dan T-cam 1440 px tidak terlihat. Belum dipastikan asap keluar dari roda belakang.
  - S08.4 (bekas ban): tidak terbedakan dari aspal pada 41,10 dtk (sekitar 2,4 dtk setelah lepas rem) dan 43,73 dtk, kamera heli 1440 px.
- Pemeriksaan: `check:car-spring` ok, `check:car-smoke` ok, `check:tyre-marks` ok. Typecheck tidak menampilkan error; kode keluar tidak tercatat, jadi perlu diulang sebelum merge.
- Batas: GPU nyata, HP fisik, Safari tidak diuji. Sentuh dengan emulasi. Belum diuji: slide di atas 50 km/h tanpa rem. Bahasa EN dan ID serta ukuran 360 px belum diuji. Sekitar 1 bingkai per detik di SwiftShader, jadi simulasi berjalan 1,5× dengan batas dt aplikasi 0,05 dtk.
- Risiko: asap mungkin tetap ada tetapi tertutup badan mobil di kamera Chase dan T-cam. Pitch mungkin ada tetapi terlalu kecil pada skala kamera ini.
- Langkah berikutnya: kamera dekat pada S08.1 dan S08.2, serta uji slide di atas 60 km/h untuk S08.4. Setelah itu baru centang kriteria yang terbukti.

## S08.1 dan S08.2 dari kamera kokpit (1 Januari 2027, cabang `docs/s08-brake-effects-verify`, S08)

- Kamera kokpit terpasang pada akar mobil, bukan pivot sasis (`NightFlightCanvas.tsx`, sekitar baris 467 sampai 470). Karena itu hidung bergerak di bingkai saat mobil pitch.
- Rem dimulai 36,01 dtk (telemetri). Bingkai diambil pada 36,05, 36,25, 36,35, 36,45 dtk, lalu 39,5 dtk setelah lepas rem, pada 0,5×, 1440 px. Sumber bingkai ada di scratchpad (`s08-close/`), tidak di repo.
- S08.1: kolom piksel tepi hidung menunjukkan 458 px (36,05), 483 px (36,25), 469 px (36,45), 450 px (39,5). Turun sekitar 20 px setelah rem, lalu naik di atas garis awal setelah lepas rem. Pada dua bingkai yang dilihat ulang, perubahan terlihat halus. Bukan bukti kuat. Belum ada pengukuran nilai pegas di browser.
- S08.2: tidak bisa dipisahkan dari gerak hidung di kamera ini. Gerak heave sekitar 1,4 cm pada 4 g, dan bergerak bersama dengan pitch pada dasbor dan hidung.
- Kriteria tidak dicentang. S08.1 belum dianggap terlihat jelas; S08.2 belum terpisah.
- Batas: SwiftShader sekitar 1 bingkai per detik, kualitas turun ke "hemat", tidak diuji di GPU nyata, HP atau Safari.

## S08.1 dan S08.2: percobaan lanjutan, terhenti (1 Januari 2027, cabang `docs/s08-brake-effects-verify`, S08)

- A. Nilai pegas di browser: tidak terbaca tanpa hook debug. `pitchSpring.x` dan `heaveSpring.x` ditulis ke `chassisPivot` tiap bingkai (`nightflight-car.ts`, sekitar baris 871 sampai 875), tetapi tidak disimpan di objek yang diekspos halaman (`window.__scene3d` dan `window.__slipstreamHyperframe` hanya punya seek, getDuration, setCamera). Hook debug tidak ditambahkan ke kode produksi. Keputusan menunggu pemilik.
- B. Pisah heave dari pitch: tidak terukur. Kamera chase hanya berputar lewat seret pointer. Pada sampel di atas 30 titik pada tampilan 3D, `elementFromPoint` tidak pernah mengembalikan canvas; seret mouse sungguhan mengenai DIV layar penuh. Ini mungkin artefak headless, atau seret untuk melihat sekeliling gagal di build ini. Belum diverifikasi di browser sungguhan. Kamera chase tetap di belakang mobil, dan ban depan tertutup bodi. Kokpit hanya menampilkan ban depan. Heli terlalu jauh.
- Batas: playback 0,25× tidak tersedia di UI (tersedia 0,5×, 1×, 1,5×). Waktu bingkai ±0,15 dtk. SwiftShader sekitar 1 bingkai per detik.
- Status S08.1 dan S08.2 tetap belum dicentang. Tidak ada perubahan kode.
