import type { Context } from "../core/render";
import { chip, INKS, trayTransform } from "./material";
import { clamp, easeInOut, easeOut, lerp } from "./motion";
import type { Scene } from "./scene";

export class Reveal {
  readonly start = performance.now() + 60;
  readonly step = 680;
  readonly end = this.start + 280 + this.step + 260;
  readonly done = this.end + 950;
  private at: number[] = [];
  private middle;
  constructor(private scene: Scene) {
    const { tiles, cut, puzzle } = scene;
    puzzle.log.forEach(({ piece }, i) => {
      this.at[piece] = this.start + 280 + (i / puzzle.log.length) * this.step * 0.45;
    });
    const distance = (id: number) => Math.hypot(tiles[id].hx - cut.w / 2, tiles[id].hy - cut.h / 2);
    this.middle =
      tiles[puzzle.log.slice().sort((a, b) => distance(a.piece) - distance(b.piece))[0].piece];
  }
  draw(c: Context, now: number) {
    if (now > this.done) return;
    const { scene } = this;
    if (now < this.end) {
      const dim = clamp((now - this.start) / 240);
      for (const tile of scene.tiles) {
        const elapsed = now - this.at[tile.i],
          flash = clamp(elapsed / 460),
          shade = dim * (1 - clamp(elapsed / 240));
        if (shade < 0.01 && (flash <= 0 || flash >= 1)) continue;
        const pose = tile.pose(now);
        c.save();
        c.translate(pose.x, pose.y);
        c.rotate(pose.r);
        c.scale(pose.s, pose.s);
        if (shade > 0.01) {
          c.globalAlpha = shade * 0.66;
          c.fillStyle = "#070a14";
          c.fill(tile.path);
        }
        if (flash > 0 && flash < 1) {
          c.globalAlpha = 0.6 * (1 - flash) ** 2;
          c.fillStyle = "#fff3cf";
          c.fill(tile.path);
        }
        c.restore();
      }
      const elapsed = now - this.start - 280;
      const opacity = clamp(elapsed / 140) * (1 - clamp((elapsed - this.step - 160) / 140));
      if (opacity > 0.01) {
        const pose = this.middle.pose(now),
          person = scene.person(scene.puzzle.holder);
        chip(
          c,
          scene,
          pose.x,
          pose.y - 12 + 8 * (1 - easeOut(clamp(elapsed / 220))),
          person.name || scene.you,
          INKS[person.ink % INKS.length][0],
          opacity,
        );
      }
      return;
    }
    const t = clamp((now - this.end) / 900);
    if (t >= 1) return;
    const { rw } = scene.layout.camera,
      { w, h } = scene.cut;
    c.save();
    trayTransform(c, scene);
    c.beginPath();
    c.rect(-rw, -rw, w + 2 * rw, h + 2 * rw);
    c.clip();
    const x = lerp(-500, w + 500, easeInOut(t)),
      gradient = c.createLinearGradient(x - 190, 0, x + 190, 120);
    gradient.addColorStop(0, "rgba(255,255,255,0)");
    gradient.addColorStop(0.5, "rgba(255,255,255,.34)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = gradient;
    c.fillRect(-rw, -rw, w + 2 * rw, h + 2 * rw);
    c.restore();
  }
}
