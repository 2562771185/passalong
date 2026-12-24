import { cut, type Point, rng, shuffle } from "../core/geometry";
import { outline, pyramid, type Shadows, type Sprite } from "../core/render";
import { FEEL } from "../game/feel";
import { members, type Puzzle } from "../game/model";
import type { Preferences } from "../store/db";
import { Layout } from "./layout";
import { palette } from "./material";
import {
  clamp,
  easeOut,
  Fades,
  interpolate,
  lerp,
  type Pose,
  quarter,
  reduced,
  type Tween,
} from "./motion";
import type { Reveal } from "./reveal";

export type Pointer = Point & { touch: boolean };
export type Drag = {
  ids: number[];
  lead: number;
  ptr: Pointer;
  origin: Pointer;
  anchor: Point;
  start: number;
  pressed: number;
  scale: number;
  angle: number;
  fromRail: boolean;
  far: number;
  turned: boolean;
  turn?: { angle: number; start: number };
  rise: number;
  speed: number;
  trail: (Point & { time: number })[];
};
export function heldTurn(drag: Drag, now: number) {
  if (!drag.turn || reduced()) return 0;
  return drag.turn.angle * (1 - easeOut(clamp((now - drag.turn.start) / FEEL.turnMs)));
}
export type Seam = { sides: [number, number][]; start: number };

export class Tile {
  readonly outline;
  readonly path = new Path2D();
  readonly sides: Path2D[];
  heap = { x: 0, y: 0, r: 0 };
  tween?: Tween;
  sprite?: Sprite;
  shadow?: Shadows;
  constructor(
    private scene: Scene,
    readonly i: number,
  ) {
    this.outline = outline(scene.cut.pieces[i]);
    const matrix = new DOMMatrix([1, 0, 0, 1, -this.hx, -this.hy]);
    this.path.addPath(this.outline.path, matrix);
    this.sides = this.outline.sidePaths.map((edge) => {
      const side = new Path2D();
      side.addPath(edge, matrix);
      return side;
    });
  }
  get hx() {
    return this.outline.cx;
  }
  get hy() {
    return this.outline.cy;
  }
  get state() {
    return this.scene.puzzle.pieces[this.i];
  }
  get held() {
    return this.scene.drag?.ids.includes(this.i);
  }
  get railed() {
    return this.scene.layout.railOn && this.state.onRail && !this.state.seated;
  }
  get members() {
    return members(this.scene.puzzle.pieces, this.i);
  }
  get home() {
    return this.scene.layout.screen(this.hx, this.hy);
  }
  mask(full = false) {
    let bits = 0;
    this.outline.nb.forEach((j, k) => {
      if (j < 0) return;
      const other = this.scene.tiles[j];
      const together =
        this.tween?.start === other.tween?.start && this.tween?.ms === other.tween?.ms;
      const joined = this.state.seated
        ? other.state.seated
        : this.scene.layout.phase !== "still" &&
          !other.state.seated &&
          this.state.group === other.state.group &&
          !this.railed &&
          !other.railed;
      if (full || (together && joined)) bits |= 1 << k;
    });
    return bits;
  }
  target(): Pose {
    const { layout } = this.scene,
      { camera, spring } = layout;
    const { x, y, tilt, q, seated } = this.state;
    const s = camera.s * spring.value.k,
      r = spring.value.r + q * quarter;
    if (layout.phase === "still" && !seated) {
      return { ...layout.screen(this.heap.x, this.heap.y), s, r: r + this.heap.r, z: 0.05, a: 1 };
    }
    if (this.railed) return { ...layout.railPose(this.i), r: q * quarter, z: 0, a: 1 };
    return {
      ...layout.screen(this.hx + x, this.hy + y),
      s,
      r: r + (seated ? 0 : tilt),
      z: 0,
      a: 1,
    };
  }
  pose(now: number): Pose {
    const { drag, layout } = this.scene;
    if (drag && this.held) {
      const t = reduced() ? 1 : easeOut(clamp((now - drag.start) / FEEL.liftMs));
      const s = layout.camera.s * layout.spring.value.k * lerp(drag.scale, 1, t);
      const r =
        layout.spring.value.r + drag.angle * (1 - t) + this.state.q * quarter + heldTurn(drag, now);
      const x = (this.hx - drag.anchor.x) * s,
        y = (this.hy - drag.anchor.y) * s;
      return {
        x: drag.ptr.x + x * Math.cos(r) - y * Math.sin(r),
        y: drag.ptr.y - drag.rise + x * Math.sin(r) + y * Math.cos(r),
        s,
        r,
        z: 0.33 * t,
        a: 1,
      };
    }
    const target = this.target();
    if (!this.tween) return target;
    if (now >= this.tween.start + this.tween.ms) {
      this.tween = undefined;
      return target;
    }
    const pivot = this.tween.turn?.pivot
      ? layout.screen(this.tween.turn.pivot.x, this.tween.turn.pivot.y)
      : undefined;
    return interpolate(target, this.tween, now, this.state.q, pivot);
  }
}

export class Scene {
  readonly cut;
  readonly photo;
  readonly tiles;
  readonly hue;
  readonly layout;
  order: number[];
  fades = new Fades();
  drag?: Drag;
  seams: Seam[] = [];
  crack?: Point & { start: number };
  reveal?: Reveal;
  reading = false;
  constructor(
    public puzzle: Puzzle,
    readonly image: ImageBitmap | HTMLCanvasElement,
    readonly prefs: Preferences,
  ) {
    const ratio = image.width / image.height;
    const { cols, rows, seed } = puzzle;
    this.cut = cut({
      w: ratio >= 1 ? 1000 : 1000 * ratio,
      h: ratio >= 1 ? 1000 / ratio : 1000,
      cols,
      rows,
      seed,
    });
    this.layout = new Layout(this.cut, seed);
    this.photo = pyramid(image, image.width, image.height);
    this.tiles = this.cut.pieces.map((p) => new Tile(this, p.i));
    this.order = this.tiles.map((p) => p.i);
    this.hue = palette(image);
    this.fades.values.rim = puzzle.log.length;
    this.heap();
  }
  get feel() {
    return this.prefs.easy ? FEEL.easy : FEEL.real;
  }
  get loose() {
    return this.tiles.filter((p) => !p.state.seated);
  }
  get you() {
    return this.prefs.lang === "zh" ? "你" : "You";
  }
  person(id: string) {
    return this.puzzle.people.find((person) => person.id === id) ?? this.puzzle.people[0];
  }
  tone(delta: number) {
    return `oklch(${0.4 + delta} ${this.hue.c} ${this.hue.h})`;
  }
  heap() {
    const { cw, ch, w, h } = this.cut,
      random = rng(this.puzzle.seed ^ 77);
    const loose = this.loose,
      spots = shuffle(loose, random);
    loose.forEach((p, k) => {
      p.heap = {
        x: clamp(spots[k].hx + (random() - 0.5) * cw * 0.22, cw * 0.62, w - cw * 0.62),
        y: clamp(spots[k].hy + (random() - 0.5) * ch * 0.22, ch * 0.62, h - ch * 0.62),
        r: (random() - 0.5) * 0.8,
      };
    });
  }
  relaxRail(now: number) {
    const old = new Map(this.layout.railIds.map((i) => [i, this.tiles[i].pose(now)]));
    this.layout.layoutRail(this.puzzle);
    for (const i of this.layout.railIds) {
      const p = this.tiles[i],
        from = old.get(i),
        target = p.target();
      if (from && Math.hypot(from.x - target.x, from.y - target.y) > 2)
        p.tween = { from, start: now, ms: 170 };
    }
  }
}
