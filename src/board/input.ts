import { type Point, rotate } from "../core/geometry";
import type { Sound } from "../core/sound";
import { FEEL } from "../game/feel";
import { type Placement, place, turn } from "../game/model";
import { clamp, easeOut, lerp, quarter, reduced, type TurnArc, turnPose } from "./motion";
import { heldTurn, type Pointer, type Scene, type Tile } from "./scene";

type Gesture =
  | { kind: "tap" | "drag"; id: number }
  | { kind: "pan"; point: Point; center: Point }
  | { kind: "pinch"; point: Point; distance: number }
  | {
      kind: "rail";
      hit?: Tile;
      point: Pointer;
      scroll: number;
      moving: boolean;
      last: number;
      time: number;
      start: number;
      far: number;
      velocity: number;
    };

type Hooks = {
  wake: () => void;
  resume: () => void;
  burst: (at: Point) => void;
  zoom: (at: Point, factor: number) => void;
  turn: () => void;
  release: (result?: Placement) => void;
};

function local(p: Tile, point: Point, now: number) {
  const pose = p.pose(now),
    dx = (point.x - pose.x) / pose.s,
    dy = (point.y - pose.y) / pose.s;
  const c = Math.cos(-pose.r),
    s = Math.sin(-pose.r);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}
function rubber(x: number) {
  return Math.sign(x) * (1 - 1 / ((Math.abs(x) * 0.55) / 160 + 1)) * 160;
}

export class Input {
  private points = new Map<number, Pointer>();
  private gesture?: Gesture;
  private bounce?: { start: number; from: number; to: number };
  private controller = new AbortController();
  enabled = false;
  constructor(
    private scene: Scene,
    private context: CanvasRenderingContext2D,
    private sound: Sound,
    private hooks: Hooks,
  ) {
    const { signal } = this.controller,
      canvas = context.canvas;
    canvas.addEventListener("pointerdown", (e) => this.down(e), { signal });
    canvas.addEventListener("pointermove", (e) => this.move(e), { signal });
    canvas.addEventListener("pointerup", (e) => this.up(e, false), { signal });
    canvas.addEventListener("pointercancel", (e) => this.up(e, true), { signal });
    canvas.addEventListener("mousedown", (e) => this.rightDown(e), { signal });
    canvas.addEventListener(
      "contextmenu",
      (e) => {
        if (this.spinning) e.preventDefault();
      },
      { signal },
    );
    window.addEventListener("keydown", (e) => this.keyDown(e), { signal });
    window.addEventListener("blur", () => this.cancel(), { signal });
  }
  private get spinning() {
    return this.enabled && this.scene.layout.phase === "play" && this.scene.puzzle.spin;
  }
  dispose() {
    this.controller.abort();
  }
  cancel() {
    if (this.scene.drag) this.drop(true);
    this.points.clear();
    this.gesture = undefined;
  }
  step(now: number) {
    if (!this.bounce) return false;
    const { from, to, start } = this.bounce,
      u = clamp((now - start) / 220);
    this.scene.layout.railScroll = lerp(from, to, easeOut(u));
    if (u === 1) this.bounce = undefined;
    return true;
  }
  private hit(point: Pointer, now: number) {
    const { layout, tiles, order, cut } = this.scene;
    const list = layout.inRail(point) ? layout.railIds : order.filter((id) => !tiles[id].railed);
    let closest: Tile | undefined,
      distance = FEEL.hitPad;
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = list.length - 1; i >= 0; i--) {
      const p = tiles[list[i]];
      if (p.state.seated) continue;
      const { x, y } = local(p, point, now);
      if (Math.abs(x) > cut.cw || Math.abs(y) > cut.ch) continue;
      if (this.context.isPointInPath(p.path, x, y)) return p;
      const d = Math.hypot(x, y) / cut.s;
      if (point.touch && d < distance) {
        distance = d;
        closest = p;
      }
    }
    return closest;
  }
  private grab(tile: Tile, point: Pointer, now: number, id: number, pressed: number) {
    const { scene } = this,
      { layout } = scene;
    const pose = tile.pose(now),
      ids = tile.members,
      offset = local(tile, point, now);
    scene.drag = {
      ids,
      lead: tile.i,
      ptr: point,
      origin: point,
      anchor: { x: tile.hx + offset.x, y: tile.hy + offset.y },
      start: now,
      pressed,
      scale: pose.s / (layout.camera.s * layout.spring.value.k),
      angle: pose.r - layout.spring.value.r - tile.state.q * quarter,
      fromRail: tile.railed,
      far: 0,
      turned: false,
      rise: 0,
      speed: 0,
      trail: [{ ...point, time: pressed }],
    };
    this.gesture = { kind: "drag", id };
    for (const i of ids) scene.tiles[i].tween = undefined;
    scene.order = scene.order.filter((i) => !ids.includes(i)).concat(ids);
    if (tile.railed) {
      tile.state.onRail = false;
      scene.relaxRail(now);
    }
    this.sound.play("pick", 0.5, ids.length);
    this.hooks.wake();
  }
  private drag(point: Pointer, time: number) {
    const { drag, feel } = this.scene;
    if (!drag) return;
    drag.ptr = point;
    const travel = Math.hypot(point.x - drag.origin.x, point.y - drag.origin.y);
    drag.far = Math.max(drag.far, travel);
    const trail = drag.trail;
    trail.push({ ...point, time });
    while (trail.length > 2 && time - trail[0].time > 70) trail.shift();
    const dt = time - trail[0].time;
    drag.speed = dt > 0 ? Math.hypot(point.x - trail[0].x, point.y - trail[0].y) / dt : 0;
    if (point.touch && feel.touchRise) {
      drag.rise = Math.max(drag.rise, Math.min(feel.touchRise, Math.max(0, travel - 4) * 0.7));
    }
    this.context.canvas.style.cursor = "grabbing";
    this.hooks.wake();
  }
  private turnHeld(now: number) {
    const { scene } = this,
      { drag, layout, tiles } = scene;
    if (!drag || !this.spinning) return;
    drag.turn = { angle: heldTurn(drag, now) - quarter, start: now };
    drag.turned = true;
    const rotated = turn(scene.puzzle, scene.cut, drag.lead);
    const lead = tiles[drag.lead],
      q = rotated.puzzle.pieces[lead.i].q;
    const world = layout.world({ x: drag.ptr.x, y: drag.ptr.y - drag.rise });
    const anchor = rotate(q, lead.hx - drag.anchor.x, lead.hy - drag.anchor.y);
    const offset = layout.reachable(lead.i, {
      x: world.x + anchor.x - lead.hx,
      y: world.y + anchor.y - lead.hy,
    });
    scene.puzzle = place(rotated.puzzle, scene.cut, lead.i, offset, {
      zoom: layout.camera.s,
      touch: drag.ptr.touch,
      easy: scene.prefs.easy,
      cancel: true,
    }).puzzle;
    this.sound.play("pick", 0.5, drag.ids.length);
    this.hooks.turn();
    this.hooks.wake();
  }
  private turnPiece(lead: Tile, now: number, touch: boolean) {
    const { scene } = this,
      { layout, tiles, feel } = scene;
    if (!this.spinning || lead.state.seated) return;
    const rail = lead.railed,
      ids = rail ? [lead.i] : lead.members;
    const from = tiles.map((p) => p.pose(now));
    scene.drag = undefined;
    const result = turn(scene.puzzle, scene.cut, lead.i, {
      zoom: layout.camera.s,
      touch,
      easy: scene.prefs.easy,
    });
    if (!result.moved.length) return;
    scene.puzzle = result.puzzle;
    const target = lead.target(),
      tau = Math.PI * 2;
    let angle = (from[lead.i].r - target.r) % tau;
    if (angle > 1e-6) angle -= tau;
    const arc: TurnArc = {
      angle,
      pivot: rail ? undefined : result.pivot,
      offset: { x: 0, y: 0 },
      z: from[lead.i].z,
    };
    if (!rail && arc.pivot) {
      const start = turnPose(target, arc, 1, layout.screen(arc.pivot.x, arc.pivot.y));
      arc.offset = { x: from[lead.i].x - start.x, y: from[lead.i].y - start.y };
    }
    const ms = reduced() ? 0 : FEEL.turnMs;
    for (const i of ids) tiles[i].tween = { from: from[i], start: now, ms, turn: arc };
    scene.order = scene.order.filter((i) => !ids.includes(i)).concat(ids);
    if (result.fit === "snap") {
      for (const i of result.moved)
        if (!ids.includes(i)) tiles[i].tween = { from: from[i], start: now, ms, snap: true };
      scene.seams.push({ start: now + feel.snapMs, sides: result.sides });
      scene.fades.to("rim", scene.puzzle.log.length, 260);
      if (layout.railOn) scene.relaxRail(now);
      if (scene.loose.length === 1) scene.fades.to("last", 1, 700);
      this.hooks.release(result);
      this.sound.play("snap", 0.45 + 0.4 * 0.55, result.moved.length, feel.snapMs);
    } else {
      this.hooks.release(result);
      this.sound.play("drop", 0.15, ids.length);
    }
    this.hooks.wake();
  }
  private drop(cancel: boolean, time = performance.now()) {
    const { scene } = this,
      { drag, layout, tiles, feel } = scene;
    if (!drag) return;
    const now = performance.now(),
      lead = tiles[drag.lead],
      mass = drag.ids.length;
    if (
      this.spinning &&
      !cancel &&
      !drag.fromRail &&
      !drag.turned &&
      drag.far < FEEL.tapPx &&
      time - drag.pressed < FEEL.tapMs
    ) {
      this.turnPiece(lead, now, drag.ptr.touch);
      return;
    }
    const from = tiles.map((p) => p.pose(now));
    const speed =
      time - drag.trail[drag.trail.length - 1].time > 80 ? 0.15 : clamp(drag.speed / 1.5, 0.15, 1);
    scene.drag = undefined;
    if (layout.railOn && mass === 1 && ((cancel && drag.fromRail) || layout.inRail(drag.ptr))) {
      lead.state.onRail = true;
      layout.insert(lead.i, drag.ptr);
      scene.relaxRail(now);
      lead.tween = { from: from[lead.i], start: now, ms: 170 };
      this.hooks.release();
      this.sound.play("drop", speed);
      return;
    }
    const world = layout.world({ x: drag.ptr.x, y: drag.ptr.y - drag.rise });
    const anchor = rotate(lead.state.q, lead.hx - drag.anchor.x, lead.hy - drag.anchor.y);
    let offset = { x: world.x + anchor.x - lead.hx, y: world.y + anchor.y - lead.hy };
    if (layout.phase === "play") offset = layout.reachable(lead.i, offset);
    const result = place(scene.puzzle, scene.cut, lead.i, offset, {
      zoom: layout.camera.s,
      touch: drag.ptr.touch,
      easy: scene.prefs.easy,
      cancel,
    });
    scene.puzzle = result.puzzle;
    const snap = result.fit === "snap",
      near = result.fit === "near";
    let nudge: Point | undefined;
    if (near && !reduced()) {
      const { x, y } = result.correction,
        d = Math.hypot(x, y) || 1;
      const k = Math.min(FEEL.nudgePx, d * layout.camera.s * 0.4) / d;
      nudge = { x: x * k, y: y * k };
    }
    const ms = snap ? feel.snapMs : near ? FEEL.nudgeMs : FEEL.dropMs;
    for (const i of result.moved) tiles[i].tween = { start: now, ms, from: from[i], snap, nudge };
    if (snap) {
      scene.seams.push({ start: now + ms, sides: result.sides });
      scene.fades.to("rim", scene.puzzle.log.length, 260);
      if (layout.railOn) scene.relaxRail(now);
      if (scene.loose.length === 1) scene.fades.to("last", 1, 700);
    }
    this.hooks.release(result);
    if (snap) this.sound.play("snap", 0.45 + speed * 0.55, result.moved.length, ms);
    else if (near) this.sound.play("miss", speed * 0.8, mass);
    else this.sound.play("drop", speed, mass);
  }
  private point(e: PointerEvent): Pointer {
    return { x: e.clientX, y: e.clientY, touch: e.pointerType === "touch" };
  }
  private pinch() {
    const [a, b] = this.points.values();
    return {
      kind: "pinch" as const,
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      point: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }
  private rightDown(e: MouseEvent) {
    if (e.button !== 2 || !this.spinning) return;
    this.sound.wake();
    const now = performance.now();
    if (this.scene.drag) {
      this.turnHeld(now);
      return;
    }
    const hit = this.hit({ x: e.clientX, y: e.clientY, touch: false }, now);
    if (hit) {
      this.sound.play("pick", 0.5, hit.members.length);
      this.turnPiece(hit, now, false);
    }
  }
  private keyDown(e: KeyboardEvent) {
    if (
      !this.spinning ||
      e.key.toLowerCase() !== "r" ||
      e.repeat ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey
    )
      return;
    this.turnHeld(performance.now());
  }
  // Gestures are timed by when the finger moved (e.timeStamp), not by when a busy page got around to
  // the event. Animations start from performance.now().
  private down(e: PointerEvent) {
    if (e.button || !this.enabled) return;
    const { layout, cut } = this.scene;
    const point = this.point(e),
      now = performance.now();
    this.context.canvas.setPointerCapture(e.pointerId);
    this.sound.wake();
    this.points.set(e.pointerId, point);
    if (
      this.points.size > 1 &&
      this.spinning &&
      this.scene.drag &&
      (this.scene.drag.far > FEEL.twoPx || e.timeStamp - this.scene.drag.pressed > FEEL.twoMs)
    ) {
      this.turnHeld(now);
      return;
    }
    if (this.points.size === 2 && layout.phase === "play") {
      this.drop(true, e.timeStamp);
      this.gesture = this.pinch();
      return;
    }
    if (this.points.size > 1) return;
    const rolling = Math.abs(layout.railVelocity) > 8 || !!this.bounce;
    this.bounce = undefined;
    layout.railVelocity = 0;
    if (layout.phase === "lay" || layout.phase === "still") {
      const { x, y } = layout.world(point);
      if (x > 0 && x < cut.w && y > 0 && y < cut.h) {
        if (layout.phase === "lay") this.hooks.burst(point);
        else this.gesture = { kind: "tap", id: e.pointerId };
      }
      return;
    }
    const hit = this.hit(point, now);
    if (layout.inRail(point)) {
      this.gesture = {
        kind: "rail",
        hit,
        point,
        scroll: layout.railScroll,
        moving: false,
        last: layout.side ? point.y : point.x,
        time: e.timeStamp,
        start: e.timeStamp,
        far: rolling ? Infinity : 0,
        velocity: 0,
      };
    } else if (hit) this.grab(hit, point, now, e.pointerId, e.timeStamp);
    else this.gesture = { kind: "pan", point, center: { ...layout.camera } };
  }
  private move(e: PointerEvent) {
    if (!this.enabled) return;
    const { layout } = this.scene,
      point = this.point(e),
      now = performance.now(),
      g = this.gesture;
    if (!this.points.has(e.pointerId)) {
      if (!point.touch)
        this.context.canvas.style.cursor =
          layout.phase === "lay"
            ? "pointer"
            : this.hit(point, now)
              ? "grab"
              : layout.camera.s > layout.fit * 1.03
                ? "move"
                : "default";
      return;
    }
    this.points.set(e.pointerId, point);
    if (!g) return;
    if (g.kind === "pinch" && this.points.size === 2) {
      const next = this.pinch();
      layout.camera.x -= (next.point.x - g.point.x) / layout.camera.s;
      layout.camera.y -= (next.point.y - g.point.y) / layout.camera.s;
      this.hooks.zoom(next.point, next.distance / g.distance);
      this.gesture = next;
    } else if (g.kind === "drag" && g.id === e.pointerId) this.drag(point, e.timeStamp);
    else if (g.kind === "pan") {
      layout.camera.x = g.center.x - (point.x - g.point.x) / layout.camera.s;
      layout.camera.y = g.center.y - (point.y - g.point.y) / layout.camera.s;
      this.hooks.zoom(point, 1);
    } else if (g.kind === "rail") {
      const axis = layout.side ? point.y : point.x;
      const along = axis - (layout.side ? g.point.y : g.point.x);
      const out = layout.side ? g.point.x - point.x : g.point.y - point.y;
      g.far = Math.max(g.far, Math.hypot(along, out));
      if (!g.moving) {
        if (
          g.hit &&
          ((out > FEEL.slop && out > Math.abs(along) * 0.7) ||
            (!point.touch && Math.hypot(along, out) > FEEL.slop && out > Math.abs(along) * 0.3))
        ) {
          this.grab(g.hit, g.point, now, e.pointerId, e.timeStamp);
          this.drag(point, e.timeStamp);
          return;
        }
        if (Math.abs(along) <= FEEL.slop) return;
        g.moving = true;
        g.point = point;
        g.last = axis;
        g.scroll = layout.railScroll;
      }
      const max = layout.railMax,
        s = g.scroll - (axis - (layout.side ? g.point.y : g.point.x));
      layout.railScroll = s < 0 ? rubber(s) : s > max ? max + rubber(s - max) : s;
      g.velocity = lerp(
        g.velocity,
        (-(axis - g.last) / Math.max(1, e.timeStamp - g.time)) * 1000,
        0.5,
      );
      g.last = axis;
      g.time = e.timeStamp;
      this.hooks.wake();
    }
  }
  private up(e: PointerEvent, cancel: boolean) {
    if (!cancel && e.button) return;
    if (!this.points.delete(e.pointerId)) return;
    const g = this.gesture,
      { layout } = this.scene;
    if (!g || (g.kind === "drag" && g.id !== e.pointerId)) return;
    const now = performance.now();
    if (g.kind === "drag") this.drop(cancel, e.timeStamp);
    else if (g.kind === "tap" && !cancel) this.hooks.resume();
    else if (
      g.kind === "rail" &&
      !g.moving &&
      !cancel &&
      this.spinning &&
      g.hit &&
      g.far < FEEL.tapPx &&
      e.timeStamp - g.start < FEEL.tapMs
    ) {
      this.turnPiece(g.hit, now, e.pointerType === "touch");
    } else if (g.kind === "rail" && g.moving) {
      const from = layout.railScroll,
        to = clamp(from, 0, layout.railMax);
      layout.railVelocity = e.timeStamp - g.time > 80 || from !== to ? 0 : g.velocity;
      if (from !== to) this.bounce = { start: now, from, to };
    }
    this.gesture = undefined;
    this.context.canvas.style.cursor = "default";
    this.hooks.wake();
  }
}
