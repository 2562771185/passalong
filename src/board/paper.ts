import type { Context } from "../core/render";
import { rr, trayTransform } from "./material";
import { clamp, reduced } from "./motion";
import type { Scene } from "./scene";
import type { Sprites } from "./sprites";

export function paper(c: Context, scene: Scene, sprites: Sprites, now: number) {
  const { layout, tiles, cut, image, crack, reading } = scene;
  const { w, h } = cut,
    { dpr, camera, spring } = layout;
  const { print, develop, seam } = scene.fades.values;
  c.save();
  trayTransform(c, scene);
  const z = spring.value.k - 1;
  c.save();
  c.globalAlpha = print;
  c.shadowColor = "rgba(0,0,0,.5)";
  c.shadowBlur = (9 + z * 150) * dpr;
  c.shadowOffsetX = (3 + z * 60) * dpr;
  c.shadowOffsetY = (7 + z * 130) * dpr;
  c.fillStyle = "#e9e7e2";
  c.fillRect(0, 0, w, h);
  c.restore();
  c.globalAlpha = print * develop;
  c.drawImage(image, 0, 0, w, h);
  if (reading && !reduced()) {
    c.save();
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    const x = -300 + ((now / 1500) % 1) * 1700,
      gradient = c.createLinearGradient(x - 240, 0, x + 240, 160);
    gradient.addColorStop(0, "rgba(120,116,108,0)");
    gradient.addColorStop(0.5, "rgba(120,116,108,.34)");
    gradient.addColorStop(1, "rgba(120,116,108,0)");
    c.globalAlpha = print * (1 - develop);
    c.fillStyle = gradient;
    c.fillRect(0, 0, w, h);
    c.restore();
  }
  if (crack) {
    const line = cut.thick * 0.42;
    for (const tile of tiles)
      for (const side of [1, 2]) {
        if (tile.outline.nb[side] < 0) continue;
        const x = tile.hx + (side === 1 ? cut.cw / 2 : 0),
          y = tile.hy + (side === 2 ? cut.ch / 2 : 0);
        const t = (now - crack.start) / 330 - (Math.hypot(x - crack.x, y - crack.y) / 1000) * 1.15;
        const alpha = clamp(t * 3),
          hot = clamp(1 - Math.abs(t - 0.25) * 2.2);
        if (alpha <= 0.01) continue;
        c.globalAlpha = alpha * 0.6;
        c.lineWidth = line;
        c.save();
        c.translate(line, line * 1.4);
        c.strokeStyle = "#fff";
        c.stroke(tile.outline.sidePaths[side]);
        c.restore();
        c.globalAlpha = alpha * 0.72;
        c.strokeStyle = "#0b0a09";
        c.lineWidth = line * (1 + hot * 3);
        c.stroke(tile.outline.sidePaths[side]);
      }
  }
  c.restore();
  if (seam > 0.01 && develop > 0.98 && print > 0.98) {
    c.save();
    c.globalAlpha = seam;
    for (const tile of tiles)
      sprites.face(
        c,
        tile,
        { ...tile.home, s: camera.s * spring.value.k, r: spring.value.r, z: 0, a: 1 },
        tile.mask(true),
      );
    c.restore();
  }
}

export function imprint(c: Context, scene: Scene) {
  const { w, h } = scene.cut,
    {
      camera: { rw },
      dpr,
    } = scene.layout;
  c.save();
  trayTransform(c, scene);
  rr(c, -rw, -rw, w + 2 * rw, h + 2 * rw, rw * 0.2);
  c.fillStyle = "rgba(0,0,0,.13)";
  c.fill();
  c.save();
  c.clip();
  c.lineWidth = rw * 0.5;
  c.shadowColor = "rgba(0,0,0,.5)";
  c.shadowBlur = 16 * dpr;
  c.shadowOffsetX = 4 * dpr;
  c.shadowOffsetY = 8 * dpr;
  c.strokeStyle = "rgba(0,0,0,.2)";
  rr(c, -rw * 1.25, -rw * 1.25, w + 2.5 * rw, h + 2.5 * rw, rw * 0.3);
  c.stroke();
  c.restore();
  c.lineWidth = rw * 0.05;
  c.strokeStyle = "rgba(255,255,255,.2)";
  c.beginPath();
  c.moveTo(w + rw, -rw * 0.8);
  c.lineTo(w + rw, h + rw);
  c.lineTo(-rw * 0.8, h + rw);
  c.stroke();
  c.restore();
}
