import { type Context, canvas, ctxOpt, renderPiece } from "../core/render";
import { FEEL } from "../game/feel";
import { drawTray, trayTransform } from "./material";
import { clamp, reduced } from "./motion";
import { imprint, paper } from "./paper";
import type { Drag, Scene, Tile } from "./scene";
import { Sprites } from "./sprites";

export class Painter {
  readonly context: Context;
  readonly sprites: Sprites;
  private snapshot?: Context;
  private cached?: Drag;
  constructor(
    readonly scene: Scene,
    readonly surface: HTMLCanvasElement,
  ) {
    const context = surface.getContext("2d", ctxOpt());
    if (!context) throw new Error("Canvas unavailable");
    this.context = context;
    this.sprites = new Sprites(scene);
  }
  resize() {
    const { width, height, dpr } = this.scene.layout;
    this.surface.width = Math.round(width * dpr);
    this.surface.height = Math.round(height * dpr);
    this.snapshot = undefined;
    this.sprites.reset();
  }
  invalidate() {
    this.cached = undefined;
  }
  draw(now: number, calm: boolean) {
    const { context: c, scene, surface } = this,
      { layout, drag } = scene,
      { width, height, dpr } = layout;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, width, height);
    c.imageSmoothingQuality = "high";
    if (calm && drag && this.cached === drag && this.snapshot) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(this.snapshot.canvas, 0, 0);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else {
      this.paint(now);
      this.cached = undefined;
      if (drag) {
        this.snapshot ??= canvas(surface.width, surface.height)[1];
        this.snapshot.clearRect(0, 0, surface.width, surface.height);
        this.snapshot.drawImage(surface, 0, 0);
        if (calm) this.cached = drag;
      }
    }
    if (drag) {
      const group = drag.ids.map((i) => scene.tiles[i]);
      this.group(group, now);
      this.loupe(drag, group, now);
    }
    this.surface.style.opacity = String(scene.fades.values.opacity);
  }
  private paint(now: number) {
    const { scene, context: c, sprites } = this;
    const {
      tiles,
      layout,
      fades: { values },
      reveal,
      cut,
    } = scene;
    const { phase, open, dpr } = layout;
    if (phase === "dead") return imprint(c, scene);
    if (phase === "lay") return paper(c, scene, sprites, now);
    c.save();
    if (layout.railOn) {
      c.beginPath();
      c.rect(0, 0, open.w, open.h);
      c.clip();
    }
    if (values.tray > 0.01) {
      c.save();
      c.globalAlpha = values.tray;
      trayTransform(c, scene);
      const lit =
        reveal && now < reveal.end ? () => clamp((now - reveal.start - 280) / 240) : undefined;
      drawTray(c, scene, values.rim, dpr, layout.camera.rw, lit);
      if (values.ghost > 0.01) {
        c.globalAlpha = values.ghost * values.tray;
        c.drawImage(scene.image, 0, 0, cut.w, cut.h);
      }
      if (values.last > 0.01) this.lastHole();
      c.restore();
    }
    const fixed = tiles.filter((p) => p.state.seated && !p.tween);
    const moving = tiles.filter((p) => p.state.seated && p.tween);
    if (fixed.length !== tiles.length) for (const p of fixed) sprites.shadow(c, [p], p.pose(now));
    for (const p of fixed) sprites.face(c, p, p.pose(now));
    for (const p of moving) sprites.shadow(c, [p], p.pose(now));
    for (const p of moving) sprites.face(c, p, p.pose(now));
    reveal?.draw(c, now);
    const groups = new Map<number, Tile[]>();
    for (const id of scene.order) {
      const p = tiles[id];
      if (p.state.seated || p.held || p.railed || p.tween?.burst) continue;
      const group = phase === "still" ? id : p.state.group;
      const list = groups.get(group) ?? [];
      list.push(p);
      groups.set(group, list);
    }
    for (const group of groups.values())
      this.group(
        group.sort((a, b) => a.i - b.i),
        now,
      );
    this.highlight(now);
    c.restore();
    if (layout.railOn) this.rail(now);
    const flying = tiles
      .filter((p) => p.tween?.burst && !p.state.seated)
      .map((p) => ({ p, pose: p.pose(now) }))
      .sort((a, b) => a.pose.z - b.pose.z);
    if (flying.length) {
      c.imageSmoothingQuality = "low";
      for (const { p, pose } of flying) sprites.shadow(c, [p], pose);
      for (const { p, pose } of flying) sprites.face(c, p, pose);
    }
  }
  private group(group: Tile[], now: number, nested = false) {
    const c = this.context;
    this.sprites.shadow(c, group, group[0].pose(now));
    for (const p of group) this.sprites.face(c, p, p.pose(now), p.mask(), nested);
  }
  private rail(now: number) {
    const { scene, context: c } = this,
      { layout } = scene,
      { rail: r, side, width, height } = layout;
    const gradient = side
      ? c.createLinearGradient(r.x, 0, r.x + r.w, 0)
      : c.createLinearGradient(0, r.y, 0, r.y + r.h);
    gradient.addColorStop(0, scene.tone(-0.16));
    gradient.addColorStop(0.09, scene.tone(-0.115));
    gradient.addColorStop(1, scene.tone(-0.145));
    c.fillStyle = gradient;
    c.fillRect(r.x, r.y, r.w, r.h);
    c.fillStyle = "rgba(255,255,255,.16)";
    if (side) c.fillRect(r.x, 0, 1, height);
    else c.fillRect(0, r.y, width, 1);
    c.save();
    c.beginPath();
    c.rect(r.x, r.y, r.w, r.h);
    c.clip();
    const moving: Tile[] = [];
    for (const i of layout.railIds) {
      const p = scene.tiles[i];
      if (p.tween) {
        if (!p.tween.burst) moving.push(p);
        continue;
      }
      const pose = p.pose(now);
      if (pose.x < -90 || pose.x > width + 90 || pose.y > height + 90 || pose.y < -90) continue;
      this.group([p], now);
    }
    c.restore();
    for (const p of moving) this.group([p], now);
  }
  private highlight(now: number) {
    const { scene, context: c } = this;
    for (const seam of scene.seams) {
      const t = (now - seam.start) / 190;
      if (t < 0 || t >= 1) continue;
      c.save();
      c.globalAlpha = 0.75 * (1 - t) ** 2;
      c.strokeStyle = "#fff6e2";
      c.lineCap = "round";
      for (const [id, k] of seam.sides) {
        const tile = scene.tiles[id],
          o = tile.pose(now);
        c.save();
        c.translate(o.x, o.y);
        c.rotate(o.r);
        c.scale(o.s, o.s);
        c.lineWidth = Math.max(1.3 / o.s, scene.cut.thick * 0.9);
        c.stroke(tile.sides[k]);
        c.restore();
      }
      c.restore();
    }
  }
  private lastHole() {
    const { scene, context: c } = this,
      { layout, loose, drag, cut } = scene;
    if (loose.length !== 1) return;
    const p = loose[0];
    let near = 0.5;
    if (drag && !p.state.q) {
      const w = layout.world({ x: drag.ptr.x, y: drag.ptr.y - drag.rise });
      near = clamp(
        1.15 - (Math.hypot(w.x - drag.anchor.x, w.y - drag.anchor.y) / cut.s) * 0.3,
        0.5,
        1,
      );
    }
    c.save();
    c.translate(p.hx, p.hy);
    c.globalAlpha = scene.fades.values.last * near;
    c.shadowBlur = cut.s * layout.camera.s * layout.dpr * 0.7 * near;
    const gradient = c.createRadialGradient(0, 0, 0, 0, 0, cut.s * 0.75);
    gradient.addColorStop(0, near > 0.6 ? "#fffaf0" : "#ffd98a");
    gradient.addColorStop(1, "#f0a53a");
    c.fillStyle = gradient;
    c.shadowColor = "#ffb84d";
    c.fill(p.path);
    c.restore();
  }
  private loupe(drag: Drag, group: Tile[], now: number) {
    const { scene, context: c } = this,
      { layout, cut } = scene,
      { width, height, dpr } = layout;
    if (
      !drag.ptr.touch ||
      scene.feel.touchRise ||
      layout.inRail(drag.ptr) ||
      Math.max(cut.cw, cut.ch) * layout.camera.s > FEEL.loupeUnder
    )
      return;
    const r = FEEL.loupeR,
      k = FEEL.loupeZoom,
      p = drag.ptr,
      o = scene.tiles[drag.lead].pose(now);
    let x = clamp(o.x, r + 8, width - r - 8),
      y = p.y - r - 62;
    if (y < r + 6) {
      y = clamp(p.y, r + 6, height - r - 6);
      x = p.x > width / 2 ? p.x - r - 66 : p.x + r + 66;
    }
    c.save();
    c.globalAlpha = reduced() ? 1 : clamp((now - drag.start - 60) / 120);
    c.shadowColor = "rgba(0,0,0,.45)";
    c.shadowBlur = 22 * dpr;
    c.shadowOffsetX = 5 * dpr;
    c.shadowOffsetY = 11 * dpr;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = scene.tone(-0.02);
    c.fill();
    c.shadowColor = "transparent";
    c.save();
    c.clip();
    c.translate(x, y);
    c.scale(k, k);
    c.translate(-o.x, -o.y);
    if (this.snapshot) c.drawImage(this.snapshot.canvas, 0, 0, width, height);
    this.group(group, now, true);
    c.restore();
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.lineWidth = 3;
    c.strokeStyle = "#fbfbf9";
    c.stroke();
    c.restore();
  }
}

export function thumbnail(scene: Scene) {
  const { cut, tiles, image, photo } = scene;
  const ratio = (cut.w + 100) / (cut.h + 100),
    w = Math.min(200, 200 * ratio),
    h = w / ratio;
  const [cv, c] = canvas(w, h);
  const scale = Math.min((w * 0.94) / (cut.w + 100), (h - w * 0.06) / (cut.h + 100));
  c.fillStyle = scene.tone(0);
  c.fillRect(0, 0, w, h);
  c.translate(w / 2, h / 2);
  c.scale(scale, scale);
  c.translate(-cut.w / 2, -cut.h / 2);
  drawTray(c, scene, scene.puzzle.log.length, w / 1000, 50);
  const k = Math.min(scale, (image.width / cut.w) * 2);
  scene.heap();
  for (const p of [...tiles.filter((p) => p.state.seated), ...scene.loose]) {
    const { seated, q } = p.state,
      mask = seated ? p.mask() : 0;
    const sprite = renderPiece(cut, p.outline, photo, k, q, mask, 1);
    c.save();
    c.translate(seated ? p.hx : p.heap.x, seated ? p.hy : p.heap.y);
    c.rotate((seated ? 0 : p.heap.r) + (q * Math.PI) / 2);
    c.scale(1 / k, 1 / k);
    if (!mask) {
      c.shadowColor = "rgba(20,12,6,.5)";
      c.shadowBlur = cut.s * scale * 0.05;
      c.shadowOffsetX = cut.s * scale * 0.018;
      c.shadowOffsetY = cut.s * scale * 0.03;
    }
    c.drawImage(sprite.cv, sprite.x - p.hx * k, sprite.y - p.hy * k);
    c.restore();
  }
  return cv.toDataURL("image/jpeg", 0.72);
}
