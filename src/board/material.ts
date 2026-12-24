import { rng } from "../core/geometry";
import { type Context, canvas } from "../core/render";
import type { Credit } from "../game/model";
import { clamp, lerp } from "./motion";
import type { Scene } from "./scene";
export function felt(element: HTMLElement) {
  const [c, x] = canvas(300, 300),
    random = rng(9);
  x.fillStyle = "#808080";
  x.fillRect(0, 0, 300, 300);
  for (let i = 0; i < 5200; i++) {
    const a = random() * (2 * Math.PI),
      l = 3 + random() * 7,
      X = random() * 300,
      Y = random() * 300;
    x.strokeStyle = random() < 0.5 ? "rgba(255,255,255,.10)" : "rgba(0,0,0,.12)";
    x.lineWidth = 0.7;
    for (const [ox, oy] of [
      [0, 0],
      [300, 0],
      [0, 300],
      [-300, 0],
      [0, -300],
    ]) {
      x.beginPath();
      x.moveTo(X + ox, Y + oy);
      x.quadraticCurveTo(
        X + ox + Math.cos(a) * l,
        Y + oy + Math.sin(a) * l,
        X + ox + Math.cos(a + 0.8) * l * 1.3,
        Y + oy + Math.sin(a + 0.8) * l * 1.3,
      );
      x.stroke();
    }
  }
  element.style.background = `url(${c.toDataURL()}) 0 0/300px`;
}
export function palette(img: CanvasImageSource) {
  const [, x] = canvas(48, 48, { willReadFrequently: true });
  x.drawImage(img, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data,
    bins = Array.from({ length: 24 }, () => ({ w: 0, a: 0, b: 0 }));
  const lin = (v: number) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  for (let i = 0; i < d.length; i += 4) {
    const r = lin(d[i]),
      g = lin(d[i + 1]),
      b = lin(d[i + 2]),
      l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b),
      m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b),
      s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b),
      A = 1.978 * l - 2.4286 * m + 0.4506 * s,
      Bb = 0.026 * l + 0.7828 * m - 0.8087 * s,
      C = Math.hypot(A, Bb);
    if (C < 0.025) continue;
    const h = ((Math.atan2(Bb, A) * 180) / Math.PI + 360) % 360,
      k = bins[Math.floor(h / 15)];
    k.w += C;
    k.a += A;
    k.b += Bb;
  }
  const peaks = bins
      .map((_, i) => ({ i, w: bins[i].w + 0.5 * (bins[(i + 1) % 24].w + bins[(i + 23) % 24].w) }))
      .sort((a, b) => b.w - a.w),
    h0 = peaks[0].i * 15 + 7;
  let h = (h0 + 180) % 360;
  /* the table takes the photo's second colour, so the subject stands off it */
  const alt = peaks.find((o) => {
    const e = Math.abs(((o.i * 15 + 7 - h0 + 540) % 360) - 180);
    return e > 70 && o.w > peaks[0].w * 0.1;
  });
  if (alt) h = alt.i * 15 + 7;
  return peaks[0].w < 4 ? { h: 60, c: 0.012 } : { h, c: 0.062 };
}
export const INKS = [
  ["#e4472e", "#fff"],
  ["#2b5fd9", "#fff"],
  ["#f2b21b", "#231a05"],
  ["#187a58", "#fff"],
  ["#8d3b80", "#fff"],
  ["#7cc4ee", "#0b2434"],
  ["#a4501f", "#fff"],
  ["#f191a8", "#3a0d18"],
  ["#a3b93a", "#1d2205"],
  ["#28396b", "#fff"],
  ["#dcbf92", "#2c210f"],
  ["#2b2927", "#fff"],
];
/* ---- frame made of people ---- */
function runs(log: Credit[], n: number) {
  const o: { by: string; a: number; b: number }[] = [];
  for (let i = 0; i < Math.min(log.length, Math.ceil(n)); i++) {
    const b = Math.min(i + 1, n),
      l = o[o.length - 1];
    if (l && l.by === log[i].by) l.b = b;
    else o.push({ by: log[i].by, a: i, b });
  }
  return o;
}

export function trayTransform(c: Context, scene: Scene) {
  const { layout, cut } = scene;
  const { width, height, camera } = layout,
    t = layout.spring.value;
  c.translate(width / 2 + t.x, height / 2 + t.y);
  c.scale(camera.s, camera.s);
  c.translate(cut.w / 2 - camera.x, cut.h / 2 - camera.y);
  c.rotate(t.r);
  c.scale(t.k, t.k);
  c.translate(-cut.w / 2, -cut.h / 2);
}
export function drawTray(
  c: Context,
  scene: Scene,
  n: number,
  k: number,
  rw = scene.layout.camera.rw,
  lit?: (by: string) => number,
) {
  const { w: BW, h: BH } = scene.cut;
  c.save();
  c.save();
  c.shadowColor = "rgba(0,0,0,.46)";
  c.shadowBlur = 30 * k;
  c.shadowOffsetX = 11 * k;
  c.shadowOffsetY = 24 * k;
  c.fillStyle = "#d9d6d0";
  rr(c, -rw, -rw, BW + 2 * rw, BH + 2 * rw, rw * 0.16);
  c.fill();
  c.restore();
  c.fillStyle = "#eceae5";
  rr(c, -rw, -rw, BW + 2 * rw, BH + 2 * rw, rw * 0.16);
  c.fill();
  /* inlay */
  const w = BW + rw,
    h = BH + rw,
    N = scene.tiles.length,
    P = 2 * (w + h),
    pt = (d: number) => {
      if (d <= w) return { x: -rw / 2 + d, y: -rw / 2, s: 0 };
      d -= w;
      if (d <= h) return { x: BW + rw / 2, y: -rw / 2 + d, s: 1 };
      d -= h;
      if (d <= w) return { x: BW + rw / 2 - d, y: BH + rw / 2, s: 2 };
      d -= w;
      return { x: -rw / 2, y: BH + rw / 2 - d, s: 3 };
    };
  const cor = [0, w, w + h, 2 * w + h, P],
    lw = rw * 0.8;
  c.lineJoin = "miter";
  c.lineCap = "butt";
  for (const g of runs(scene.puzzle.log, n)) {
    const player = scene.person(g.by),
      ink = INKS[player.ink % INKS.length],
      a = (g.a / N) * P,
      b = (g.b / N) * P;
    if (b - a < 0.01) continue;
    const dim = lit ? lerp(0.22, 1, lit(g.by)) : 1;
    c.globalAlpha = dim;
    c.strokeStyle = ink[0];
    c.lineWidth = lw;
    c.beginPath();
    const p0 = pt(a + 0.001);
    c.moveTo(g.a === 0 ? p0.x - lw / 2 : p0.x, p0.y);
    for (const q of cor)
      if (q > a && q < b) {
        const m = pt(q);
        c.lineTo(m.x, m.y);
      }
    const p1 = pt(b - 0.001);
    c.lineTo(p1.x, g.b >= N ? -rw / 2 + lw / 2 : p1.y);
    c.stroke();
    /* a hairline between hands */
    if (g.a > 0) {
      c.save();
      c.globalAlpha = 1;
      c.fillStyle = "#eceae5";
      c.translate(p0.x, p0.y);
      c.rotate((p0.s * Math.PI) / 2);
      c.fillRect(-1.4, -lw / 2, 2.8, lw);
      c.restore();
    }
    let longest = null;
    for (let s = 0; s < 4; s++) {
      const x = Math.max(a, cor[s] + (s ? rw * 0.2 : 0)),
        y = Math.min(b, cor[s + 1] - rw * 0.2);
      if (y > x && (!longest || y - x > longest.l)) longest = { l: y - x, m: (x + y) / 2, s };
    }
    if (longest) {
      const fs = rw * 0.56,
        q = pt(longest.m),
        label = fitText(c, player.name || scene.you, longest.l - fs * 0.9, `700 ${fs}px ${FONT}`);
      if (label) {
        c.save();
        c.translate(q.x, q.y);
        c.rotate([0, Math.PI / 2, 0, -Math.PI / 2][longest.s]);
        c.fillStyle = ink[1];
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(label, 0, fs * 0.06);
        c.restore();
      }
    }
  }
  c.globalAlpha = 1;
  /* same sun: lit top-left lips, shaded inner wall */
  c.lineWidth = rw * 0.05;
  c.strokeStyle = "rgba(255,255,255,.9)";
  c.beginPath();
  c.moveTo(-rw * 0.97, BH + rw * 0.9);
  c.lineTo(-rw * 0.97, -rw * 0.97);
  c.lineTo(BW + rw * 0.9, -rw * 0.97);
  c.stroke();
  c.strokeStyle = "rgba(0,0,0,.26)";
  c.beginPath();
  c.moveTo(BW + rw * 0.97, -rw * 0.9);
  c.lineTo(BW + rw * 0.97, BH + rw * 0.97);
  c.lineTo(-rw * 0.9, BH + rw * 0.97);
  c.stroke();
  /* recess */
  c.fillStyle = scene.tone(-0.135);
  c.fillRect(0, 0, BW, BH);
  const d = rw * 0.62;
  let g = c.createLinearGradient(0, 0, 0, d);
  g.addColorStop(0, "rgba(0,0,0,.42)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, BW, d);
  g = c.createLinearGradient(0, 0, d * 0.55, 0);
  g.addColorStop(0, "rgba(0,0,0,.34)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, d * 0.55, BH);
  c.restore();
}
const FONT = '"Avenir Next","Segoe UI",Roboto,"PingFang SC","Noto Sans SC",sans-serif';
function fitText(c: Context, s: string, w: number, f: string) {
  c.font = f;
  if (w <= 0) return "";
  if (c.measureText(s).width <= w) return s;
  const a = [...s];
  while (a.length > 1) {
    a.pop();
    if (c.measureText(`${a.join("").trimEnd()}…`).width <= w)
      return a.length < 2 ? "" : `${a.join("").trimEnd()}…`;
  }
  return "";
}
export function rr(c: Context, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}
export function chip(
  c: Context,
  scene: Scene,
  x: number,
  y: number,
  text: string,
  ink: string,
  a: number,
) {
  const { width: W, height: H, dpr: DPR } = scene.layout;
  const f = `700 12.5px ${FONT}`,
    label = fitText(c, text, 230, f),
    w = c.measureText(label).width + 24,
    h = 24;
  x -= w / 2;
  x = clamp(x, 6, W - w - 6);
  y = clamp(y, 6, H - h - 6);
  c.save();
  c.globalAlpha = a;
  c.shadowColor = "rgba(0,0,0,.4)";
  c.shadowBlur = 8 * DPR;
  c.shadowOffsetX = 1.5 * DPR;
  c.shadowOffsetY = 3 * DPR;
  c.fillStyle = "#fbfbf9";
  rr(c, x, y, w, h, 5);
  c.fill();
  c.shadowColor = "transparent";
  c.fillStyle = ink;
  rr(c, x + 5, y + 5, 5, h - 10, 1.5);
  c.fill();
  c.fillStyle = "#1b1a19";
  c.textBaseline = "middle";
  c.textAlign = "left";
  c.font = f;
  c.fillText(label, x + 16, y + h / 2 + 1);
  c.restore();
}
