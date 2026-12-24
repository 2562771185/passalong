import { type Cut, type Point, rng, type Shape, shuffle } from "../core/geometry";
import { FEEL } from "../game/feel";
import type { Puzzle } from "../game/model";
import { clamp, easeInOut, lerp, reduced, Spring } from "./motion";

export type Phase = "toy" | "still" | "lay" | "play" | "reveal" | "dead";
export type Rect = Point & { w: number; h: number };
type Region = Rect & { below?: number; r?: number };
type View = Point & { s: number; rw: number };
type Slot = Point & { jx: number; jy: number };

export class Layout {
  width = 0;
  height = 0;
  dpr = 1;
  form: "desktop" | "short" | "phone" = "desktop";
  tight = false;
  phase: Phase = "lay";
  avoid: Rect[] = [];
  camera: View = { x: 0, y: 0, s: 1, rw: 46 };
  spring = new Spring();
  fit = 1;
  railIds: number[] = [];
  railScroll = 0;
  railVelocity = 0;
  private railRows = 2;
  private slot = 66;
  private order: number[];
  private desktopScale = 0;
  private bounds = { x0: 0, x1: 0, y0: 0, y1: 0 };
  transition?: { from: View; to: View; start: number; ms: number };
  constructor(
    readonly cut: Cut,
    seed: number,
  ) {
    this.order = shuffle(
      cut.pieces.map((p) => p.i),
      rng(seed ^ 5),
    );
    this.resize();
  }
  resize() {
    const w = innerWidth,
      h = innerHeight;
    this.width = w;
    this.height = h;
    this.dpr = Math.min(4, devicePixelRatio || 1);
    this.form =
      h < 520 && w > h * 1.25
        ? "short"
        : w < 760 || (matchMedia("(pointer:coarse)").matches && w < 1000 && w < h)
          ? "phone"
          : "desktop";
    this.tight = this.form === "phone" && h < 620;
    this.desktopScale = 0;
  }
  get side() {
    return this.form === "short";
  }
  get railOn() {
    return this.form !== "desktop" && this.phase === "play";
  }
  get railHeight() {
    return this.tight ? 88 : 150;
  }
  get rail(): Rect {
    return this.side
      ? { x: this.width - 146, y: 0, w: 146, h: this.height }
      : { x: 0, y: this.height - this.railHeight, w: this.width, h: this.railHeight };
  }
  get open() {
    return {
      w: this.railOn && this.side ? this.rail.x : this.width,
      h: this.railOn && !this.side ? this.rail.y : this.height,
    };
  }
  inRail(p: Point) {
    return this.railOn && (this.side ? p.x > this.rail.x - 4 : p.y > this.rail.y - 4);
  }
  private get rimMax() {
    return this.form === "desktop" ? 23 : this.side ? 14 : 18;
  }

  region(phase: Phase): Region {
    const { width: w, height: h, form, tight, cut } = this;
    if (form === "phone") {
      const top = tight ? 52 : 60;
      const uiTop =
        document.querySelector<HTMLElement>("#ui .col")?.offsetTop ?? h - (tight ? 190 : 300);
      const bottom =
        phase === "play" ? h - this.railHeight - (tight ? 58 : 64) : uiTop - (tight ? 10 : 18);
      const box = (x: number, y = top) => ({ x, y, w: w - 2 * x, h: Math.max(110, bottom - y) });
      if (phase === "toy" || phase === "still")
        return {
          ...box(-30, top + (phase === "toy" ? 2 : 4)),
          w: w + 64,
          r: -0.075,
          below: (phase === "toy" ? 0.3 : 0.06) * cut.h,
        };
      if (phase === "lay") return box(20, top + 2);
      return box(phase === "play" ? 8 : phase === "dead" ? 24 : 12);
    }
    if (this.side) {
      if (phase === "toy" || phase === "still")
        return {
          x: w * 0.46,
          y: 20,
          w: w * 0.58,
          h: h - (phase === "toy" ? 34 : 40),
          r: -0.06,
          below: phase === "toy" ? 0.1 * cut.h : 0,
        };
      if (phase === "play") return { x: 158, y: 6, w: w - 158 - 146 - 8, h: h - 12 };
      return {
        x: 20,
        y: phase === "reveal" ? 46 : 48,
        w: w - Math.min(340, w * 0.42) - 62,
        h: h - (phase === "reveal" ? 54 : 60),
      };
    }
    const right = w * 0.07 + 340;
    if (phase === "play") {
      const width = cut.w * this.deskScale() + 60,
        height = cut.h * this.deskScale() + 60;
      return { x: (w - width) / 2, y: (h - height) / 2, w: width, h: height };
    }
    if (phase === "lay") return { x: w * 0.07, y: h * 0.1, w: w - right - w * 0.13, h: h * 0.8 };
    if (phase === "dead") return { x: w * 0.09, y: h * 0.14, w: w - right - w * 0.17, h: h * 0.7 };
    if (phase === "reveal")
      return { x: w * 0.05, y: h * 0.09, w: w - right - w * 0.1, h: h * 0.82 };
    return { x: w * 0.45, y: h * 0.12, w: w * 0.52, h: h * 0.76, r: -0.06 };
  }
  private deskSlots(s: number) {
    const { width: W, height: H, cut } = this;
    const deskAvoid = () => [
      { x: 14, y: 8, w: 150, h: 62 },
      { x: W - 310, y: 8, w: 310, h: 62 },
      { x: W - 400, y: H - 84, w: 400, h: 84 },
      { x: 14, y: H - 78, w: 230, h: 78 },
    ];
    const m = this.rimMax + 6,
      tw = cut.w * s + 2 * m,
      th = cut.h * s + 2 * m,
      gw = cut.cw * s * 1.2,
      gh = cut.ch * s * 1.2,
      out: Slot[] = [],
      av = deskAvoid(),
      add = (x0: number, x1: number, y0: number, y1: number) => {
        const nx = Math.floor((x1 - x0) / gw),
          ny = Math.floor((y1 - y0) / gh);
        if (nx < 1 || ny < 1) return;
        const dx = (x1 - x0) / nx,
          dy = (y1 - y0) / ny;
        for (let i = 0; i < nx; i++)
          for (let j = 0; j < ny; j++) {
            const x = x0 + (i + 0.5) * dx,
              y = y0 + (j + 0.5) * dy;
            if (
              !av.some(
                (r) =>
                  x > r.x - gw * 0.42 &&
                  x < r.x + r.w + gw * 0.42 &&
                  y > r.y - gh * 0.42 &&
                  y < r.y + r.h + gh * 0.42,
              )
            )
              out.push({ x, y, jx: (dx - gw) / 2 + gw * 0.05, jy: (dy - gh) / 2 + gh * 0.05 });
          }
      };
    const e = gw * 0.13;
    add(10, (W - tw) / 2 - e, 8, H - 8);
    add((W + tw) / 2 + e, W - 10, 8, H - 8);
    add((W - tw) / 2, (W + tw) / 2, 8, (H - th) / 2);
    add((W - tw) / 2, (W + tw) / 2, (H + th) / 2, H - 8);
    return out;
  }
  private deskScale() {
    if (this.desktopScale) return this.desktopScale;
    const margin = 2 * this.rimMax;
    let scale = Math.min(
      (this.height * 0.82 - margin) / this.cut.h,
      (this.width * 0.64 - margin) / this.cut.w,
    );
    const min = scale * 0.35;
    while (scale > min && this.deskSlots(scale).length < this.cut.pieces.length + 1) scale *= 0.98;
    this.desktopScale = scale;
    return scale;
  }
  fitTo(phase: Phase): View {
    const region = this.region(phase),
      { w, h } = this.cut,
      below = region.below ?? 0;
    const scale = (margin: number) =>
      Math.min((region.w - 2 * margin) / w, (region.h - 2 * margin) / (h + below));
    const rim = clamp(scale(this.rimMax + 2) * Math.max(w, h) * 0.056, 8, this.rimMax);
    const s = phase === "play" && this.form === "desktop" ? this.deskScale() : scale(rim + 2);
    return {
      s,
      x: w / 2 - (region.x + region.w / 2 - this.width / 2) / s,
      y: h / 2 - (region.y + (region.h - below * s) / 2 - this.height / 2) / s,
      rw: rim / s,
    };
  }
  frame(phase: Phase, puzzle: Puzzle, ms = 0, initial = true) {
    this.phase = phase;
    const view = this.fitTo(phase),
      open = this.open;
    this.fit = view.s;
    this.bounds = {
      x0: view.x - this.width / 2 / view.s,
      x1: view.x + (open.w - this.width / 2) / view.s,
      y0: view.y - this.height / 2 / view.s,
      y1: view.y + (open.h - this.height / 2) / view.s,
    };
    if (initial && this.railOn && this.cut.s * view.s < FEEL.minCell) {
      const last = puzzle.log.at(-1),
        anchor = this.cut.pieces[last?.piece ?? 0];
      const region = this.region("play");
      view.s = FEEL.zoomCell / this.cut.s;
      view.x = anchor.cx + (last ? 0 : (open.w * 0.3) / view.s);
      view.y = anchor.cy + (last ? 0 : (open.h * 0.2) / view.s);
      if ((this.cut.h + 2 * view.rw) * view.s < region.h)
        view.y = this.cut.h / 2 - (region.y + region.h / 2 - this.height / 2) / view.s;
      this.limit(view);
    }
    if (ms && !reduced())
      this.transition = { from: { ...this.camera }, to: view, start: performance.now(), ms };
    else {
      this.transition = undefined;
      this.camera = view;
    }
  }
  step(now: number, dt: number) {
    let live = this.spring.step(dt);
    const t = this.transition;
    if (t) {
      const u = clamp((now - t.start) / t.ms);
      for (const k of ["x", "y", "s", "rw"] as const)
        this.camera[k] = lerp(t.from[k], t.to[k], easeInOut(u));
      if (u === 1) this.transition = undefined;
      else live = true;
    }
    if (Math.abs(this.railVelocity) > 8) {
      this.railScroll += this.railVelocity * dt;
      this.railVelocity *= 0.04 ** dt;
      if (this.railScroll < 0 || this.railScroll > this.railMax) {
        this.railScroll = clamp(this.railScroll, 0, this.railMax);
        this.railVelocity = 0;
      }
      live = true;
    } else {
      this.railVelocity = 0;
    }
    return live;
  }
  limit(view = this.camera) {
    const { open, bounds, width, height } = this;
    const between = (value: number, a: number, b: number) =>
      clamp(value, Math.min(a, b), Math.max(a, b));
    view.x = between(
      view.x,
      bounds.x0 + width / 2 / view.s,
      bounds.x1 - (open.w - width / 2) / view.s,
    );
    view.y = between(
      view.y,
      bounds.y0 + height / 2 / view.s,
      bounds.y1 - (open.h - height / 2) / view.s,
    );
  }
  zoom(at: Point, factor: number) {
    this.transition = undefined;
    const view = this.camera,
      s = clamp(view.s * factor, this.fit, this.fit * FEEL.zoomMax);
    view.x += (at.x - this.width / 2) * (1 / view.s - 1 / s);
    view.y += (at.y - this.height / 2) * (1 / view.s - 1 / s);
    view.s = s;
    this.limit();
  }
  screen(x: number, y: number) {
    const { cut, camera, width, height } = this,
      t = this.spring.value;
    const c = Math.cos(t.r) * t.k,
      n = Math.sin(t.r) * t.k;
    x -= cut.w / 2;
    y -= cut.h / 2;
    return {
      x: (cut.w / 2 + x * c - y * n - camera.x) * camera.s + width / 2 + t.x,
      y: (cut.h / 2 + x * n + y * c - camera.y) * camera.s + height / 2 + t.y,
    };
  }
  world(at: Point) {
    const { cut, camera, width, height } = this,
      t = this.spring.value;
    const x = (at.x - t.x - width / 2) / camera.s + camera.x - cut.w / 2,
      y = (at.y - t.y - height / 2) / camera.s + camera.y - cut.h / 2;
    const c = Math.cos(-t.r) / t.k,
      n = Math.sin(-t.r) / t.k;
    return { x: cut.w / 2 + x * c - y * n, y: cut.h / 2 + x * n + y * c };
  }
  layoutRail(puzzle: Puzzle) {
    const remaining = puzzle.pieces.filter((p) => !p.seated).length;
    this.railRows = this.side || (!this.tight && remaining > 9) ? 2 : 1;
    this.slot = this.side
      ? (this.rail.w - 8) / 2
      : this.railRows === 2
        ? 66
        : this.tight
          ? 80
          : 104;
    this.railIds = puzzle.pieces
      .flatMap((p, i) => (p.onRail && !p.seated ? [i] : []))
      .sort((a, b) => this.order[a] - this.order[b]);
    this.railIds.forEach((id, i) => {
      this.order[id] = i;
    });
    this.railScroll = clamp(this.railScroll, 0, this.railMax);
  }
  get railMax() {
    return Math.max(
      0,
      Math.ceil(this.railIds.length / this.railRows) * this.slot +
        24 -
        (this.side ? this.height : this.width),
    );
  }
  railPose(id: number) {
    const { rail, slot, railRows, side } = this,
      k = this.order[id];
    const along = 12 + slot * (Math.floor(k / railRows) + 0.5) - this.railScroll;
    const across =
      ((side ? rail.w : rail.h - (this.tight ? 4 : 10)) - slot * railRows) / 2 +
      slot * ((k % railRows) + 0.5);
    const s = Math.min(
      slot / (Math.max(this.cut.cw, this.cut.ch) * 1.5),
      this.transition?.to.s ?? this.camera.s,
    );
    return side ? { x: rail.x + across, y: along, s } : { x: along, y: rail.y + across + 2, s };
  }
  insert(id: number, at: Point) {
    const col = Math.max(
      0,
      Math.floor(((this.side ? at.y : at.x) - 12 + this.railScroll) / this.slot),
    );
    this.order[id] = col * this.railRows - 0.5;
  }
  reachable(id: number, offset: Point) {
    const p = this.cut.pieces[id],
      center = this.screen(p.cx + offset.x, p.cy + offset.y);
    const margin = this.cut.s * this.camera.s * 0.35;
    const x = clamp(center.x, margin, this.open.w - margin);
    let y = clamp(center.y, margin, this.open.h - margin);
    for (const r of this.avoid) {
      if (
        x > r.x - margin &&
        x < r.x + r.w + margin &&
        y > r.y - margin &&
        y < r.y + r.h + margin
      ) {
        y = r.y > this.height / 2 ? r.y - margin : r.y + r.h + margin;
      }
    }
    if (x === center.x && y === center.y) return offset;
    const world = this.world({ x, y });
    return { x: world.x - p.cx, y: world.y - p.cy };
  }
  deal(puzzle: Puzzle) {
    const { cut, width, height } = this,
      view = this.fitTo("play");
    const random = rng(puzzle.seed ^ 991);
    const position = (id: number) => {
      const p = cut.pieces[id],
        state = puzzle.pieces[id];
      return {
        x: (p.cx + state.x - view.x) * view.s + width / 2,
        y: (p.cy + state.y - view.y) * view.s + height / 2,
      };
    };
    const outside = ({ i }: Shape) => {
      const { x, y } = position(i);
      return x < 10 || y < 10 || x > this.open.w - 10 || y > this.open.h - 10;
    };
    const groups = new Map<number, Shape[]>();
    for (const piece of cut.pieces) {
      const state = puzzle.pieces[piece.i];
      if (state.seated) continue;
      const group = groups.get(state.group) ?? [];
      group.push(piece);
      groups.set(state.group, group);
    }
    const missing: Shape[] = [];
    for (const group of groups.values()) {
      const first = group[0];
      const lead = puzzle.pieces[first.i];
      if (group.length === 1) {
        if (lead.onRail || outside(first)) missing.push(first);
        continue;
      }
      // Turning the phone can hide an entire joined group. Translate it as
      // one sheet, keeping its credits and orientation, without seating it.
      if (!group.every(outside)) continue;
      const dx = (lead.q ? cut.w / 2 - first.cx : cut.s / 2) - lead.x;
      const dy = (lead.q ? cut.h / 2 - first.cy : cut.s / 2) - lead.y;
      for (const { i } of group) {
        puzzle.pieces[i].x += dx;
        puzzle.pieces[i].y += dy;
      }
    }
    if (this.form !== "desktop") {
      for (const { i, cx, cy } of missing)
        Object.assign(puzzle.pieces[i], {
          onRail: true,
          x: cut.w / 2 - cx,
          y: cut.h / 2 - cy,
          tilt: 0,
        });
    } else if (missing.length) {
      const taken = cut.pieces
        .filter((p) => !puzzle.pieces[p.i].seated && !missing.includes(p))
        .map((p) => position(p.i));
      const slots = shuffle(
        this.deskSlots(view.s).filter(
          (slot) =>
            !taken.some(
              (p) =>
                Math.abs(p.x - slot.x) < cut.cw * view.s * 0.7 &&
                Math.abs(p.y - slot.y) < cut.ch * view.s * 0.7,
            ),
        ),
        random,
      );
      missing.forEach((p, k) => {
        const slot = slots[k % slots.length] ?? { x: width * 0.1, y: height * 0.5, jx: 20, jy: 20 };
        Object.assign(puzzle.pieces[p.i], {
          x: (slot.x + (random() * 2 - 1) * slot.jx - width / 2) / view.s + view.x - p.cx,
          y: (slot.y + (random() * 2 - 1) * slot.jy - height / 2) / view.s + view.y - p.cy,
          tilt: (random() - 0.5) * 0.12,
          onRail: false,
        });
      });
    }
    this.layoutRail(puzzle);
  }
}
