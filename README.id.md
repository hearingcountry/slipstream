# Slipstream

[![Dashboard langsung](https://img.shields.io/badge/live-slipstream.dicky--suryananda.workers.dev-c5161c)](https://slipstream.dicky-suryananda.workers.dev/2026)
[![Deploy](https://img.shields.io/badge/deploy-Cloudflare%20Workers-f38020)](https://developers.cloudflare.com/workers/)
[![Lisensi: MIT](https://img.shields.io/badge/lisensi-MIT-3b82f6)](LICENSE)

**Bahasa:** [English](README.md) · Bahasa Indonesia

Slipstream adalah dashboard Formula 1 tidak resmi untuk musim **1950 sampai 2026**. Dashboard ini menampilkan klasemen, hasil balapan, telemetri lap, pit stop, dan sirkuit. Waktu lap, telemetri, radio, dan 3D mulai dari 2018.

**[Buka dashboard langsung](https://slipstream.dicky-suryananda.workers.dev/2026)**

<p align="center">
  <img src="docs/screenshots/season.png" alt="Halaman musim dengan banner juara pembalap" width="48%" />
  <img src="docs/screenshots/telemetry-story.png" alt="Mode Story di Telemetry Lab yang menjelaskan satu lap dengan bahasa sederhana" width="48%" />
</p>
<p align="center">
  <img src="docs/screenshots/race-weekend.png" alt="Halaman akhir pekan balapan dengan foto sirkuit dan grafik posisi" width="96%" />
</p>
<p align="center">
  <img src="docs/screenshots/mobile.png" alt="Musim, akhir pekan balapan, World Atlas dan Era Compare di ponsel" width="96%" />
</p>

---

## Yang bisa dilihat

| Halaman | Tautan | Isi |
| --- | --- | --- |
| Musim | `/2026` | Juara, balapan terakhir, klasemen, poin per putaran, hasil, kalender |
| Akhir Pekan Balapan | `/2026/race/1` | Hasil, pit stop, ban, overtake, radio, dan replay |
| Telemetry Lab | `/2026/race/1/telemetry` | Bandingkan dua lap. **Story** menjelaskannya dengan bahasa sederhana. **Pro** menampilkan grafiknya |
| Konstruktor | `/constructors` | Tim, klasemen, pembalap, kemenangan balapan, dan sejarah tim sejak 1950 |
| Arsip Radio | `/radio` | Cari radio tim dari balapan, kualifikasi, dan sprint menurut kata, pembalap, dan musim, lalu putar klipnya |
| Era Compare | `/compare` | Bandingkan pembalap dan tim lintas musim |
| World Atlas | `/atlas` | Sirkuit, kalender, dan waktu pole |
| Driver Dossier | `/drivers/<id>` | Karier pembalap, musim, rekan setim, dan hasil |
| Sirkuit 3D | `/2026/race/1/3d` | Lap kualifikasi di lintasan 3D. Lihat [docs/3D-CIRCUIT.md](docs/3D-CIRCUIT.md). Cara membuatnya ada di [panduan sirkuit 3D](docs/PANDUAN-SIRKUIT-3D.md) |

Tautan menyimpan posisi Anda. Musim, putaran, tab, dan sesi ada di URL, jadi tautan yang dibagikan akan membuka tampilan yang sama. Di ponsel, bilah bawah berisi halaman utama.

## Mulai cepat

Anda perlu **Node.js 24** dan **pnpm 10**.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm run sync --archive
pnpm dev
```

Buka <http://localhost:5173/2026>.

## Perintah

| Perintah | Fungsinya |
| --- | --- |
| `pnpm dev` | Menjalankan aplikasi secara lokal |
| `pnpm build` | Membangun aplikasi |
| `pnpm typecheck` | Mengecek tipe TypeScript |
| `pnpm check:boundaries` | Mengecek aturan antar modul |
| `pnpm check:story`, `check:standings`, `check:data`, `check:3d` | Menjalankan cek logika dan data |
| `pnpm check:historic` | Mencocokkan musim sebelum 2018 dengan F1DB |
| `pnpm audit:ui` | Mengecek tata letak dan error di halaman utama |
| `pnpm smoke` | Menjalankan tiga alur di browser |
| `pnpm run sync --archive` | Mengimpor semua musim, 1950 sampai 2026 |
| `pnpm run sync --season 2026` | Memperbarui satu musim |
| `pnpm db:migrate:local` | Menjalankan migrasi database secara lokal |
| `pnpm run deploy` | Membangun dan mengunggah ke Cloudflare |

## Cara kode disusun

Slipstream adalah **modular monolith**. Setiap fitur adalah satu modul, misalnya `season`, `race`, atau `telemetry`. Modul hanya berhubungan lewat pintu masuk publik yang kecil. API Worker juga dibagi dengan cara yang sama. Aturan dan peta folder ada di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```
src/client/modules/   halaman fitur dan bagiannya
src/client/           UI, lib, hook, dan akar aplikasi yang dipakai bersama
src/worker/modules/   rute API per area
src/worker/           layanan dan skema yang dipakai bersama
src/shared/           tipe yang dipakai client dan worker
scripts/              pengimpor data dan pengecekan
migrations/           migrasi database
```

## Data

Data musim berasal dari sumber publik dan disimpan di Cloudflare D1. Workflow GitHub memperbaruinya dua kali sehari. Musim sebelum 2018 hanya punya hasil balapan, kualifikasi, dan klasemen, ditambah pit stop mulai 1994. Beberapa data, seperti transkrip radio, tidak lengkap. Halaman akan memberi tahu jika datanya tidak ada. Langkah pembaruan dan daftar sumber lengkap ada di [docs/DATA.md](docs/DATA.md).

## Deploy ke Cloudflare

Buat database D1 Anda sendiri, lalu deploy.

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create slipstream-db
```

Masukkan ID database ke `d1_databases[0].database_id` di [wrangler.jsonc](wrangler.jsonc). Lalu jalankan:

```sh
pnpm db:migrate:remote
pnpm run sync --archive --remote
pnpm run deploy
```

Jika akun Cloudflare Anda lebih dari satu, atur `CLOUDFLARE_ACCOUNT_ID` lebih dulu.

Untuk mengecek build tanpa mengunggah:

```sh
pnpm typecheck
pnpm build
pnpm exec wrangler deploy --dry-run
```

Rute dokumentasi API (`/api/docs` dan `/api/openapi.json`) sengaja dimatikan. Rute itu mengembalikan `404`.

## Desain

Tampilannya gelap dengan aksen merah. Kontrasnya memenuhi WCAG AA dan menghormati pengaturan gerak berkurang. Token, gerak, aturan aksesibilitas, dan watermark ada di [docs/DESIGN.md](docs/DESIGN.md).

## Berkontribusi

Issue dan pull request sangat diterima. Baca [CONTRIBUTING.md](CONTRIBUTING.md) dulu. Laporkan masalah keamanan secara pribadi, seperti dijelaskan di [SECURITY.md](SECURITY.md).

## Kredit dan lisensi

Kode sumber berlisensi [MIT](LICENSE). Data dan aset memakai lisensinya sendiri. Daftar sumber lengkap ada di [docs/DATA.md](docs/DATA.md#sources-and-credits), dan ketentuan pihak ketiga ada di [NOTICE.md](NOTICE.md).

## Penafian

Slipstream adalah proyek tidak resmi. Proyek ini tidak dibuat, disetujui, atau terhubung dengan Formula 1, FIA, atau tim mana pun. Nama Formula 1, F1, tim, dan pembalap adalah merek dagang pemiliknya. Nama itu dipakai hanya untuk menampilkan data. Data bisa tidak lengkap atau terlambat, dan tanpa jaminan.
