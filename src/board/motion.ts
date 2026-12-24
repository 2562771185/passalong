import type { Point } from "../core/geometry";
export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const quarter = Math.PI / 2;
export type Pose = Point & { s: number; r: number; z: number; a: number };
export type Flight = { cx: number; cy: number; h: number; spin: number };
export type TurnArc = {
  angle: number;
  pivot?: Point;
  offset: Point;
  z: number;
};
export type Tween = {
  from: Pose;
  start: number;
  ms: number;
  burst?: Flight;
  turn?: TurnArc;
  fade?: boolean;
  nudge?: Point;
  snap?: boolean;
  arc?: number;
};
export function turnPose(target: Pose, turn: TurnArc, k: number, pivot: Point = target): Pose {
  const a = turn.angle * k,
    c = Math.cos(a),
    n = Math.sin(a),
    dx = target.x - pivot.x,
    dy = target.y - pivot.y;
  return {
    ...target,
    x: pivot.x + dx * c - dy * n + turn.offset.x * k,
    y: pivot.y + dx * n + dy * c + turn.offset.y * k,
    r: target.r + a,
    z: lerp(target.z, turn.z, k),
  };
}
export function interpolate(
  target: Pose,
  tween: Tween,
  now: number,
  q: number,
  pivot?: Point,
): Pose {
  const { from, start, ms, burst, nudge } = tween;
  const u = clamp((now - start) / ms);
  if (reduced()) return { ...target, a: tween.fade ? u : 1 };
  if (tween.turn) return turnPose(target, tween.turn, 1 - easeOut(u), pivot);
  if (nudge) {
    const t = easeOut(clamp(u * 2)),
      weight = Math.sin(Math.PI * clamp(u * 1.15)) * (1 - u * 0.4);
    return {
      ...target,
      x: lerp(from.x, target.x, t) + nudge.x * weight,
      y: lerp(from.y, target.y, t) + nudge.y * weight,
      z: lerp(from.z, target.z, t),
    };
  }
  if (burst) {
    // Fast release, a brief hang, then a smooth landing on a quadratic arc.
    const land = (u - 0.5) * 2;
    const t =
      u < 0.16
        ? 0.4 * easeOut(u / 0.16)
        : u < 0.5
          ? 0.4 + (0.13 * (u - 0.16)) / 0.34
          : 0.53 + 0.47 * land * land * (3 - 2 * land);
    const v = 1 - t,
      z = 4 * burst.h * t * v;
    return {
      x: v * v * from.x + 2 * t * v * burst.cx + t * t * target.x,
      y: v * v * from.y + 2 * t * v * burst.cy + t * t * target.y,
      s: lerp(from.s, target.s, t) * (1 + z * 0.8),
      r: target.r + burst.spin * 4 * t * v - (q === 3 ? -1 : q) * quarter * v,
      z,
      a: 1,
    };
  }
  const t = tween.snap ? 1 - (1 - u) ** 2 : tween.arc ? easeInOut(u) : easeOut(u);
  const arc = (tween.arc ?? 0) * 4 * u * (1 - u);
  const tau = Math.PI * 2;
  const startR = from.r - tau * Math.round((from.r - target.r) / tau);
  return {
    x: lerp(from.x, target.x, t),
    y: lerp(from.y, target.y, t),
    s: lerp(from.s, target.s, t) * (1 + arc * 0.5),
    r: lerp(startR, target.r, t),
    z: lerp(from.z, target.z, t) + arc,
    a: lerp(from.a, 1, t),
  };
}
export class Spring {
  value = { x: 0, y: 0, r: 0, k: 1 };
  private velocity = { x: 0, y: 0, r: 0, k: 0 };
  private target = { ...this.value };
  private damping = 0.86;
  private frequency = (2 * Math.PI) / 0.42;
  set(target: Partial<Spring["value"]>, seconds = 0, damping = 0.86) {
    this.target = { x: 0, y: 0, r: 0, k: 1, ...target };
    if (!seconds || reduced()) {
      this.value = { ...this.target };
      this.velocity = { x: 0, y: 0, r: 0, k: 0 };
      return;
    }
    this.frequency = (Math.PI * 2) / seconds;
    this.damping = damping;
  }
  step(dt: number) {
    let live = false;
    const w = this.frequency;
    for (const key of ["x", "y", "r", "k"] as const) {
      for (let i = 0; i < 2; i++) {
        const force =
          -w * w * (this.value[key] - this.target[key]) - 2 * this.damping * w * this.velocity[key];
        this.velocity[key] += (force * dt) / 2;
        this.value[key] += (this.velocity[key] * dt) / 2;
      }
      const scale = key === "x" || key === "y" ? 1 : 400;
      if (
        Math.abs(this.value[key] - this.target[key]) * scale > 0.15 ||
        Math.abs(this.velocity[key]) * scale > 2
      )
        live = true;
      else {
        this.value[key] = this.target[key];
        this.velocity[key] = 0;
      }
    }
    return live;
  }
}

export class Fades {
  values = { tray: 1, ghost: 0, rim: 0, seam: 0, print: 0, develop: 1, last: 0, opacity: 1 };
  private active = new Map<
    keyof Fades["values"],
    { from: number; to: number; start: number; ms: number }
  >();
  to(key: keyof Fades["values"], to: number, ms: number) {
    this.active.set(key, {
      from: this.values[key],
      to,
      start: performance.now(),
      ms: reduced() ? Math.min(160, ms) : ms,
    });
  }
  step(now: number) {
    for (const [key, t] of this.active) {
      const u = clamp((now - t.start) / t.ms);
      this.values[key] = lerp(t.from, t.to, easeInOut(u));
      if (u >= 1) this.active.delete(key);
    }
    return this.active.size > 0;
  }
}
