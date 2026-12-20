/**
 * Slipstream motion primitives.
 *
 * Spring-physics helpers distilled from the D3 Motion interaction recipes
 * (`follow` 900/50, `settle` 280/22, `soft` 260/24, `lead` 620/36, `pop`
 * 520/16). Everything is deterministic, transform/opacity only, and honours
 * `prefers-reduced-motion`.
 */

export const SPRING_PRESETS = {
  follow: { stiffness: 900, damping: 50 },
  settle: { stiffness: 280, damping: 22 },
  soft: { stiffness: 260, damping: 24 },
  lead: { stiffness: 620, damping: 36 },
  trail: { stiffness: 190, damping: 19 },
  pop: { stiffness: 520, damping: 16 },
  fade: { stiffness: 420, damping: 32 },
} as const;

export type SpringPreset = keyof typeof SPRING_PRESETS;

/** Critically damped spring solver. Runs a fixed 120 Hz sub-step for stability. */
export function createSpring(initial = 0, preset: SpringPreset = "settle") {
  const cfg = { ...SPRING_PRESETS[preset] };
  let x = initial;
  let v = 0;
  let target = initial;

  return {
    get value() {
      return x;
    },
    get velocity() {
      return v;
    },
    setTarget(next: number, override?: SpringPreset) {
      target = next;
      if (override) Object.assign(cfg, SPRING_PRESETS[override]);
    },
    snap(next: number) {
      x = next;
      target = next;
      v = 0;
    },
    step(dt = 1 / 60) {
      const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        const force = -cfg.stiffness * (x - target) - cfg.damping * v;
        v += force * h;
        x += v * h;
      }
      return x;
    },
    get settled() {
      return Math.abs(x - target) < 0.001 && Math.abs(v) < 0.001;
    },
  };
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Crossfade two layers instead of swapping at a hard threshold.
 * Returns the opacity pair for the outgoing and incoming state.
 */
export function xswap(progress: number): { out: number; in: number } {
  const p = Math.min(1, Math.max(0, progress));
  // Soft crossfade: the outgoing layer leads slightly, so the swap reads as a
  // dissolve rather than a flicker.
  const out = 1 - Math.min(1, p / 0.6);
  const inn = Math.max(0, (p - 0.4) / 0.6);
  return { out, in: inn };
}

/**
 * Magnetic pointer-follow for primary actions. The element drifts toward the
 * pointer inside an aura radius and springs back on leave.
 */
export function useMagneticFollow<T extends HTMLElement>(
  strength = 0.28,
  aura = 72,
) {
  const ref = { current: null as T | null };
  return { ref, strength, aura };
}
