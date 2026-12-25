# 07. Material, tekstur, dan shader

[Daftar isi](../README.md) · [← 06-recipes](06-recipes.md) · [08-monaco →](08-monaco.md)

## Pilih material

| Butuh | Pakai |
| --- | --- |
| Benda biasa | `MeshStandardMaterial` |
| Sumber cahaya: lampu, layar, neon | `MeshBasicMaterial` dengan `fog: false`, warna dikali 2 sampai 4 saat malam |
| Tanah, trotoar, beton dengan noda | `surfaceMaterial(...)` |
| Gedung | `createTowers()` |
| Atap di atas jalan | `cutaway(...)` |

Buat material **sekali** di atas, lalu pakai berkali-kali. Material di dalam loop membuat FPS turun.

## Warna

- Warna asli lebih pucat dari dugaan. Dinding krem `#e6d2ae`, beton `#a9a9a6`, baja `#8b9299`.
- Hindari putih `#ffffff` dan hitam `#000000` untuk benda siang. Pakai `#f0ede4` dan `#17181b`.
- `roughness`: beton 0,9, cat 0,75, baja 0,5, kaca 0,1.
- `metalness` hanya untuk logam telanjang. Baja bercat tetap 0.

## Tekstur dari canvas

```ts
const tex = keep(makeCanvasTex(512, 256, (ctx) => {
  ctx.fillStyle = "#1f5fae"; ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#ffffff"; ctx.font = "800 90px sans-serif"; ctx.fillText("PIT WALL", 40, 160);
}));
```

`makeCanvasTex` mengembalikan `null` di luar browser. Itu normal dan `keep` menerimanya.

## Shader dengan `surfaceMaterial`

```ts
surfaceMaterial(kunci, uniforms, atribut, glsl, uniformAngka?, parameterMaterial?)
```

Di dalam `glsl` kamu **mengisi**:

- `col`: warna, `vec3`
- `rough`: kekasaran 0..1
- `bump`: tonjolan kecil dalam meter

Yang **sudah tersedia**: `dist` (jarak ke kamera), `vWPos` (posisi dunia), `hash21`, `vnoise`, `fbm2`, `groundAlbedo`, dan konstanta `ROAD` (warna aspal).

Aturan yang tidak boleh dilanggar:

1. **`kunci` harus unik untuk setiap isi shader.** Kalau dua material memakai kunci yang sama, Three.js memakai shader pertama untuk keduanya. Pakai nama sirkuit di depan: `imola-paving`.
2. **Semua garis tipis harus memudar.** Hitung lebar piksel dengan `fwidth(...)`, lalu pudarkan garis sebelum lebih kecil dari satu piksel. Kalau tidak, garisnya berkilau saat mobil bergerak.
3. **Jangan membagi dengan nol** dan jangan mengambil akar angka negatif. Satu piksel rusak bisa membuat seluruh layar hitam di malam hari karena efek bloom.
4. Hemat `fbm2` untuk permukaan yang memenuhi layar.

## Permukaan yang berdekatan

Dua permukaan butuh jarak nyata minimal 2 cm kalau dekat, dan lebih banyak kalau dilihat dari jauh. Yang aman:

- Lukis langsung di material bawahnya. Ini pilihan terbaik.
- Lapisan cahaya: `transparent: true`, `depthWrite: false`, sedikit di atas permukaan.
- `polygonOffset` hanya untuk bidang kecil.
