import { type Point, rng } from "../core/geometry";
import type { Sound } from "../core/sound";
import { FEEL } from "../game/feel";
import { clamp, Fades, reduced } from "./motion";
import type { Scene } from "./scene";
import type { Sprites } from "./sprites";

// Cut while the cracks propagate. The flying pieces come closer to the eye,
// so pre-render them above the resting resolution before the first frame.
export function burst(
  scene: Scene,
  sprites: Sprites,
  sound: Sound,
  point: Point | undefined,
  complete: () => void,
) {
  const { layout, tiles, cut } = scene;
  const origin = point ? layout.world(point) : { x: cut.w * 0.52, y: cut.h * 0.5 };
  const crack = {
    x: clamp(origin.x, 0, cut.w),
    y: clamp(origin.y, 0, cut.h),
    start: performance.now(),
  };
  const quiet = reduced();
  sprites.stop();
  scene.fades = new Fades();
  scene.fades.values.tray = 0;
  scene.fades.values.print = 1;
  if (!quiet) {
    sound.crack();
    scene.crack = crack;
    layout.spring.set({ k: 0.985 }, 0.16, 1);
  }
  const scale = sprites.resolution(layout.fitTo("play").s * 1.4);
  const queue = tiles.slice();
  function prepare(budget: number) {
    const start = performance.now();
    while (queue.length && performance.now() - start < budget) {
      const tile = queue.pop();
      if (tile) {
        tile.sprite = sprites.bake(tile, scale, 0);
        sprites.shadows([tile]);
      }
    }
  }
  let end = 0;
  return (now: number) => {
    if (end) {
      if (now < end) return true;
      complete();
      return false;
    }
    if (!quiet && now < crack.start + 560) {
      if (now >= crack.start + 30) prepare(9);
      return true;
    }
    const from = tiles.map((p) => ({
      ...p.home,
      s: layout.camera.s * layout.spring.value.k,
      r: 0,
      z: 0,
      a: 1,
    }));
    const center = layout.screen(crack.x, crack.y);
    scene.crack = undefined;
    scene.fades.values.print = 0;
    layout.spring.set({});
    layout.frame("play", scene.puzzle);
    layout.layoutRail(scene.puzzle);
    scene.fades.to("tray", 1, 900);
    sound.burst();
    if (quiet) {
      scene.fades.values.opacity = 0;
      scene.fades.to("opacity", 1, 160);
      end = now + 160;
      return true;
    }
    prepare(Infinity);
    const random = rng(scene.puzzle.seed ^ 3),
      far = Math.hypot(layout.width, layout.height);
    tiles.forEach((p, i) => {
      const start = from[i],
        dx = start.x - center.x,
        dy = start.y - center.y;
      const near = 1 - clamp(((Math.hypot(dx, dy) || 1) / far) * 2);
      const power = far * (0.22 + 0.42 * random()) * (0.55 + near);
      const angle = Math.atan2(dy, dx) + (random() - 0.5) * 0.7;
      const ms = FEEL.burstMs + random() * 340;
      end = Math.max(end, now + ms + 40);
      p.tween = {
        from: start,
        start: now,
        ms,
        burst: {
          cx: start.x + Math.cos(angle) * power,
          cy: start.y + Math.sin(angle) * power - far * 0.06,
          h: 0.45 + 0.85 * near * random() + random() * 0.35,
          spin: (random() - 0.5) * 2.6,
        },
      };
    });
    return true;
  };
}
