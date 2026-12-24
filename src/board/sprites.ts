import { cosine, rotate, sine } from "../core/geometry";
import {
  type Context,
  LIGHT,
  renderPiece,
  renderShadow,
  type Shadows,
  type Sprite,
} from "../core/render";
import { clamp, type Pose, quarter } from "./motion";
import type { Scene, Tile } from "./scene";

export class Sprites {
  private groups = new Map<string, Shadows>();
  private timer?: number;
  private scale = 1;
  private restingZoom = 1;
  constructor(private scene: Scene) {}
  reset() {
    const { layout, cut, tiles } = this.scene;
    const scale = layout.fitTo("play").s;
    this.restingZoom = scale;
    cut.thick = clamp(cut.s * scale * 0.026, 1, 3.6) / scale;
    this.groups.clear();
    for (const p of tiles) {
      p.shadow = undefined;
      p.sprite = undefined;
    }
    this.scale = this.resolution();
  }
  resolution(scale = this.scene.layout.transition?.to.s ?? this.scene.layout.camera.s) {
    const { layout, image, cut } = this.scene;
    return Math.min(scale * layout.dpr, Math.max((image.width / cut.w) * 2, layout.dpr));
  }
  bake(p: Tile, k: number, mask: number) {
    return renderPiece(
      this.scene.cut,
      p.outline,
      this.scene.photo,
      k,
      p.state.q,
      mask,
      this.scene.layout.dpr,
    );
  }
  stop() {
    window.clearTimeout(this.timer);
  }
  sharpen(wait = 0) {
    this.stop();
    // Re-sample visible pieces in small batches, then swap the entire set at once.
    this.timer = window.setTimeout(() => {
      const { tiles, layout, cut } = this.scene;
      const k = this.resolution();
      this.scale = k;
      const jobs = tiles.filter((p) => {
        if (p.sprite?.k === k) return false;
        const o = p.target(),
          r = Math.max(cut.cw, cut.ch) * o.s;
        if (p.railed || (o.x > -r && o.x < layout.width + r && o.y > -r && o.y < layout.height + r))
          return true;
        p.sprite = undefined;
        return false;
      });
      const ready = new Map<Tile, Sprite>();
      const step = () => {
        const start = performance.now();
        while (jobs.length && performance.now() - start < 7) {
          const p = jobs.pop();
          if (p) ready.set(p, this.bake(p, k, p.sprite?.joined ?? p.mask()));
        }
        if (jobs.length) {
          this.timer = window.setTimeout(step, 8);
          return;
        }
        for (const [p, s] of ready) p.sprite = s;
        if (ready.size) this.refresh();
      };
      step();
    }, 110 + wait);
  }
  refresh = () => {};
  face(c: Context, p: Tile, pose: Pose, mask = p.mask(), nested = false) {
    const { dpr } = this.scene.layout;
    if (!p.sprite || p.sprite.joined !== mask || p.sprite.rot !== p.state.q) {
      p.sprite = this.bake(p, p.sprite?.k ?? this.scale, mask);
    }
    const sprite = p.sprite,
      { rot, k } = sprite;
    c.save();
    if (pose.a < 1) c.globalAlpha *= pose.a;
    if (
      !nested &&
      Math.abs(pose.r - rot * quarter) < 1e-5 &&
      Math.abs(k - pose.s * dpr) < 1e-6 * k
    ) {
      const home = rotate(rot, p.hx, p.hy);
      const dx = Math.round((pose.x - home.x * pose.s) * dpr + 1e-4);
      const dy = Math.round((pose.y - home.y * pose.s) * dpr + 1e-4);
      c.setTransform(cosine[rot], sine[rot], -sine[rot], cosine[rot], dx, dy);
      c.drawImage(sprite.cv, sprite.x, sprite.y);
    } else {
      c.translate(pose.x, pose.y);
      c.rotate(pose.r);
      c.scale(pose.s / k, pose.s / k);
      c.drawImage(sprite.cv, sprite.x - p.hx * k, sprite.y - p.hy * k);
    }
    c.restore();
  }
  shadows(tiles: Tile[]) {
    const { layout, feel, cut } = this.scene;
    const zoom = this.restingZoom;
    const sigma = (2.5 + feel.lift * 0.42) / zoom;
    const key = tiles.map((p) => p.i).join();
    const cached = tiles.length === 1 ? tiles[0].shadow : this.groups.get(key);
    if (cached?.liftSigma === sigma) return cached;
    const result = renderShadow(
      cut,
      tiles.map((p) => p.outline),
      Math.min(2, layout.dpr) * zoom,
      sigma,
    );
    if (tiles.length === 1) tiles[0].shadow = result;
    else {
      if (this.groups.size > 24) this.groups.clear();
      this.groups.set(key, result);
    }
    return result;
  }
  shadow(c: Context, tiles: Tile[], pose: Pose) {
    const { layout, feel, cut } = this.scene;
    const p = tiles[0],
      layers = this.shadows(tiles);
    const lift =
      feel.lift *
      clamp((cut.s * layout.camera.s) / 90, 0.5, 1.5) *
      Math.max(0.4, 1 / (1 + 0.05 * (tiles.length - 1)));
    const up = clamp(pose.z * 3),
      extra = Math.max(0, pose.z - 0.33);
    const thickness = cut.thick * pose.s,
      height = lift * up + extra * cut.s * pose.s * 1.1;
    const put = (layer: Shadows["near"], distance: number, opacity: number) => {
      const alpha = (opacity * feel.shadow * pose.a) / (1 + extra);
      if (alpha < 0.004) return;
      c.save();
      c.globalAlpha = Math.min(1, alpha);
      c.translate(pose.x - LIGHT.x * distance, pose.y - LIGHT.y * distance);
      c.rotate(pose.r);
      const scale = pose.s * (1 + extra * 0.12);
      c.scale(scale, scale);
      c.drawImage(layer.cv, layer.x - p.hx, layer.y - p.hy, layer.w, layer.h);
      c.restore();
    };
    put(layers.contact, thickness * 0.7 + height * 0.5, 0.62 * Math.max(0, 1 - up * 1.5));
    put(layers.near, thickness * 1.1 + height * 0.7, 0.34 * (1 - up * 0.55));
    put(layers.lift, height * 1.15, 0.5 * up);
  }
}
