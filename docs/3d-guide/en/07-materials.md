# 07. Materials, textures and shaders

[Contents](../README.md) · [← 06-recipes](06-recipes.md) · [08-monaco →](08-monaco.md)

## Choose a material

| You need | Use |
| --- | --- |
| An ordinary object | `MeshStandardMaterial` |
| A light source: lamp, screen, neon | `MeshBasicMaterial` with `fog: false`, colour times 2 to 4 at night |
| Ground, pavement, stained concrete | `surfaceMaterial(...)` |
| Buildings | `createTowers()` |
| A roof over the road | `cutaway(...)` |

Create a material **once** at the top and use it many times. A material inside a loop lowers the frame rate.

## Colour

- Real colours are paler than you think. Cream wall `#e6d2ae`, concrete `#a9a9a6`, steel `#8b9299`.
- Avoid white `#ffffff` and black `#000000` for things by day. Use `#f0ede4` and `#17181b`.
- `roughness`: concrete 0.9, paint 0.75, steel 0.5, glass 0.1.
- `metalness` is only for bare metal. Painted steel stays 0.

## Textures from a canvas

```ts
const tex = keep(makeCanvasTex(512, 256, (ctx) => {
  ctx.fillStyle = "#1f5fae"; ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#ffffff"; ctx.font = "800 90px sans-serif"; ctx.fillText("PIT WALL", 40, 160);
}));
```

`makeCanvasTex` returns `null` outside the browser. That is normal, and `keep` accepts it.

## Shaders with `surfaceMaterial`

```ts
surfaceMaterial(key, uniforms, attributes, glsl, numberUniforms?, materialParameters?)
```

Inside `glsl` you **fill in**:

- `col`: the colour, `vec3`
- `rough`: roughness 0..1
- `bump`: small relief in metres

**Already there** for you: `dist` (distance to the camera), `vWPos` (world position), `hash21`, `vnoise`, `fbm2`, `groundAlbedo`, and the constant `ROAD` (asphalt colour).

Rules you may not break:

1. **`key` must be unique for each shader text.** If two materials share a key, Three.js uses the first shader for both. Put the circuit name in front: `imola-paving`.
2. **Every thin line must fade out.** Work out the pixel width with `fwidth(...)` and fade the line before it gets smaller than a pixel. Otherwise it sparkles while the car moves.
3. **Do not divide by zero** and do not take the root of a negative number. One broken pixel can turn the whole screen black at night, because of the bloom.
4. Use `fbm2` sparingly on surfaces that fill the screen.

## Surfaces close together

Two surfaces need a real gap of at least 2 cm nearby, and more when seen from far away. What is safe:

- Paint directly in the lower material. This is the best choice.
- A sheet of light: `transparent: true`, `depthWrite: false`, slightly above the surface.
- `polygonOffset` only for small areas.
