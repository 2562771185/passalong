// Draws the three sample pictures in public/samples. Run: node scripts/samples.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

function draw(name) {
  const hash = (x, y) => {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (t) => Math.min(1, Math.max(0, t));
  const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], clamp(t)));
  const noise = (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = smooth(x - i);
    const v = smooth(y - j);
    return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
  };
  const fbm = (x, y, octaves = 5) => {
    let sum = 0;
    let gain = 0.5;
    for (let o = 0; o < octaves; o++) {
      sum += gain * noise(x, y);
      x = x * 2.03 + 17.1;
      y = y * 2.03 + 9.2;
      gain /= 2;
    }
    return sum;
  };
  const ramp = (stops, t) => {
    let i = 1;
    while (i < stops.length - 1 && t > stops[i][0]) i++;
    const [a, from] = stops[i - 1];
    const [b, to] = stops[i];
    return blend(from, to, smooth(clamp((t - a) / (b - a))));
  };

  const [w, h] = { bridge: [2400, 1588], hill: [1500, 2000], arch: [1080, 1080] }[name];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  // Each layer is a function of (x, y) in units of the picture height; null is transparent.
  const layer = (shade) => {
    const part = document.createElement("canvas");
    part.width = w;
    part.height = h;
    const partCtx = part.getContext("2d");
    const image = partCtx.createImageData(w, h);
    for (let py = 0; py < h; py++)
      for (let px = 0; px < w; px++) {
        const c = shade(px / h, py / h);
        if (!c) continue;
        const i = (py * w + px) * 4;
        const grain = (hash(px, py) - 0.5) * 7;
        for (let k = 0; k < 3; k++) image.data[i + k] = c[k] + grain;
        image.data[i + 3] = (c[3] ?? 1) * 255;
      }
    partCtx.putImageData(image, 0, 0);
    ctx.drawImage(part, 0, 0);
  };
  // A ridge lit from one side, fading into haze toward its foot.
  const ridge = (top, lit, shadow, haze, depth, scale) =>
    layer((x, y) => {
      const edge = top(x);
      const d = y - edge;
      if (d < 0) return null;
      const slope = fbm(x * scale + d * scale * 0.9, y * scale * 0.7, 5);
      const next = fbm(x * scale + 0.12 + d * scale * 0.9, y * scale * 0.7, 5);
      const light = clamp(0.5 + (slope - next) * 7);
      const c = blend(shadow, lit, light);
      return [...blend(c, haze, clamp(d / depth) ** 1.4), clamp((d * h) / 1.5)];
    });
  const tree = (x, y, size, dark, lit) => {
    for (let row = 0; row < 9; row++) {
      const t = row / 8;
      const half = size * (0.05 + 0.2 * t);
      const base = y - size + size * (0.14 + 0.86 * t);
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(x, base - size * 0.2);
      ctx.lineTo(x + half, base);
      ctx.lineTo(x - half, base);
      ctx.fill();
      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.moveTo(x, base - size * 0.2);
      ctx.lineTo(x + half, base);
      ctx.lineTo(x + half * 0.25, base - size * 0.03);
      ctx.fill();
    }
  };

  if (name === "bridge") {
    const sun = [1.02, 0.47];
    const sky = (x, y) => {
      const c = ramp(
        [
          [0, [38, 58, 104]],
          [0.22, [96, 104, 150]],
          [0.38, [226, 142, 128]],
          [0.5, [255, 206, 142]],
          [0.62, [255, 226, 178]],
        ],
        y,
      );
      const r = Math.hypot(x - sun[0], y - sun[1]);
      const glow = blend(c, [255, 240, 200], Math.exp(-r * 5) * 0.8);
      const cloud = clamp((fbm(x * 2.2 + 4, y * 9, 6) - 0.47) * 5) * clamp(1.25 - y * 1.7);
      const tint = blend([255, 176, 140], [120, 98, 142], clamp(1 - y * 2.1));
      const c2 = blend(glow, tint, cloud * 0.75);
      return r < 0.052 ? blend([255, 250, 226], c2, clamp((r - 0.049) / 0.003)) : c2;
    };
    layer(sky);
    ridge(
      (x) => 0.47 - fbm(x * 2.3 + 3, 1) * 0.17,
      [196, 136, 146],
      [140, 110, 146],
      [250, 200, 164],
      0.16,
      7,
    );
    ridge(
      (x) => 0.545 - fbm(x * 3 + 8, 5) * 0.17,
      [146, 104, 128],
      [92, 80, 122],
      [238, 180, 156],
      0.17,
      9,
    );
    // Water repeats the sky, broken up by ripples that grow toward the viewer.
    layer((x, y) => {
      if (y < 0.605) return null;
      const d = (y - 0.605) / 0.395;
      const wave = fbm(x * mix(26, 5, d), (y * 90) / (0.3 + d * 2.2), 4) - 0.47;
      const c = blend(
        sky(x + wave * 0.1, 0.6 - d * 0.52 + wave * 0.22),
        [34, 66, 100],
        0.26 + d * 0.3,
      );
      const path = Math.exp(-(((x - sun[0]) / (0.05 + d * 0.16)) ** 2)) * clamp(wave * 9 + 0.35);
      return blend(c, [255, 226, 170], path * 0.85);
    });
    const deck = (x) => 0.548 - 0.02 * Math.sin((x / (w / h)) * Math.PI);
    const towers = [0.42, 1.14];
    const topY = 0.13;
    const px = (n) => n * h;
    const cable = (x) => {
      const [a, b] = towers;
      if (x < a) return mix(topY, deck(0) - 0.02, clamp((a - x) / 0.44) ** 0.8);
      if (x > b) return mix(topY, deck(w / h) - 0.02, clamp((x - b) / 0.44) ** 0.8);
      const t = (x - a) / (b - a);
      return topY + (deck(0.8) - 0.03 - topY) * 4 * t * (1 - t);
    };
    for (const [off, color, width] of [
      [0.012, "#7c2f35", 5],
      [0, "#d2543f", 7],
    ]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      for (let x = 0.012; x < w / h; x += 0.0205) {
        ctx.beginPath();
        ctx.moveTo(px(x + off), px(cable(x)));
        ctx.lineTo(px(x + off), px(deck(x)));
        ctx.stroke();
      }
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let x = 0; x <= w / h + 0.01; x += 0.004) ctx.lineTo(px(x + off), px(cable(x)));
      ctx.stroke();
    }
    for (const x of towers) {
      for (const [dx, light, dark] of [
        [0.034, "#a03c38", "#6f2a33"],
        [0, "#e0644a", "#a63f38"],
      ]) {
        const g = ctx.createLinearGradient(0, px(topY), 0, px(0.7));
        g.addColorStop(0, light);
        g.addColorStop(1, dark);
        ctx.fillStyle = g;
        ctx.fillRect(px(x - 0.027 + dx), px(topY - 0.012), px(0.02), px(0.6));
      }
      for (const [i, y] of [0.15, 0.24, 0.335, 0.43].entries()) {
        ctx.fillStyle = "#c4503f";
        ctx.fillRect(px(x - 0.027), px(y), px(0.054), px(0.024 - i * 0.002));
        ctx.fillStyle = "#8b343a";
        ctx.fillRect(px(x - 0.027), px(y + 0.018), px(0.054), px(0.006));
      }
      ctx.fillStyle = "#4b3a4c";
      ctx.fillRect(px(x - 0.045), px(0.69), px(0.09), px(0.035));
      ctx.fillStyle = "#6e5260";
      ctx.fillRect(px(x - 0.045), px(0.69), px(0.09), px(0.009));
    }
    for (const [dy, color, tall] of [
      [0, "#e36a4c", 0.007],
      [0.007, "#8e363a", 0.018],
    ]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let x = 0; x <= w / h + 0.01; x += 0.01) ctx.lineTo(px(x), px(deck(x) + dy));
      for (let x = w / h + 0.01; x >= -0.01; x -= 0.01) ctx.lineTo(px(x), px(deck(x) + dy + tall));
      ctx.fill();
    }
    layer((x, y) => {
      const f = clamp((fbm(x * 2.4 + 2, y * 9 + 3, 6) - 0.4) * 4.5);
      const band = Math.exp(-(((y - 0.625) / 0.05) ** 2));
      return [255, 224, 196, f * band * 0.85];
    });
    const left = (x) => 0.7 + x * 0.5 + Math.max(0, x - 0.3) ** 2 * 1.6 - fbm(x * 7, 2) * 0.15;
    const right = (x) =>
      0.74 + (w / h - x) * 0.5 + Math.max(0, 1.2 - x) ** 2 * 1.6 - fbm(x * 6 + 4, 7) * 0.16;
    ridge(left, [168, 122, 86], [44, 56, 66], [30, 46, 56], 0.4, 16);
    ridge(right, [150, 106, 82], [40, 50, 64], [28, 42, 54], 0.4, 15);
    for (let i = 0; i < 74; i++) {
      const onLeft = i % 2 === 0;
      const r = hash(i, 91);
      const x = onLeft ? r * 0.46 : w / h - r * 0.42;
      const ground = (onLeft ? left(x) : right(x)) + hash(i, 12) * 0.1 + 0.012;
      const shade = Math.round(hash(i, 5) * 18);
      tree(
        px(x),
        px(ground),
        px(0.05 + hash(i, 33) * 0.055),
        `rgb(${[22 + shade, 42 + shade, 48 + shade]})`,
        `rgb(${[82 + shade, 84 + shade, 62]})`,
      );
    }
  }

  if (name === "hill") {
    layer((x, y) => {
      const c = ramp(
        [
          [0, [58, 128, 178]],
          [0.24, [142, 194, 212]],
          [0.42, [250, 232, 196]],
        ],
        y,
      );
      const body = fbm(x * 3.1 + 1.5, y * 5.4 + 2, 6);
      const under = fbm(x * 3.1 + 1.44, y * 5.4 + 2.2, 6);
      const cloud = clamp((body - 0.46) * 7) * clamp(1.4 - y * 2.6);
      return blend(
        c,
        blend([255, 252, 244], [168, 184, 206], clamp(0.35 + (under - body) * 6)),
        cloud,
      );
    });
    ridge(
      (x) => 0.36 - fbm(x * 3.2 + 6, 2) * 0.18,
      [146, 172, 192],
      [104, 134, 168],
      [212, 214, 204],
      0.17,
      9,
    );
    ridge(
      (x) => 0.415 - fbm(x * 3.4 + 1, 8) * 0.13,
      [120, 152, 130],
      [72, 112, 118],
      [196, 204, 168],
      0.15,
      11,
    );
    // Rolling fields, each striped along its own direction.
    const fields = [
      [0.42, 0.05, 1.1, [206, 184, 92], [132, 140, 66], 1.1, 150],
      [0.5, 0.07, 3.9, [146, 176, 78], [70, 118, 66], -0.9, 120],
      [0.6, 0.075, 5.3, [226, 170, 82], [168, 104, 58], 0.75, 92],
      [0.71, 0.08, 2.2, [122, 164, 74], [48, 98, 62], -0.55, 66],
      [0.84, 0.07, 4.4, [196, 92, 112], [92, 70, 104], 0.4, 44],
    ];
    for (const [i, [base, height, phase, lit, shadow, tilt, rows]] of fields.entries()) {
      const top = (x) =>
        base + Math.sin(x * 4.3 + phase) * height * 0.6 + (fbm(x * 2.4 + i * 9, i) - 0.5) * height;
      layer((x, y) => {
        const d = y - top(x);
        if (d < 0) return null;
        const perspective = 1 / (0.35 + d * 2.6);
        const bend = Math.sin(x * 3 + phase) * 0.1;
        const stripe = Math.sin(
          (x + d * tilt * 2 + bend) * rows * perspective + fbm(x * 12, y * 12, 3) * 2.4,
        );
        const leaf = fbm(x * 70, y * 70, 3) - 0.44;
        const light = clamp(0.52 + stripe * 0.34 + leaf * 1.1 + Math.cos(x * 4.3 + phase) * 0.17);
        const c = blend(shadow, lit, light);
        return [...blend([255, 238, 186], c, 0.62 + clamp(d * 16) * 0.38), clamp((d * h) / 1.5)];
      });
      const count = [26, 20, 14, 9, 0][i];
      for (let n = 0; n < count; n++) {
        const cluster = Math.floor(n / 4);
        const x = (hash(cluster, i + 40) * 0.8 + hash(n, i + 7) * 0.12) * h;
        const size = (0.014 + i * 0.008) * (0.8 + hash(n, i) * 0.6) * h;
        const y = top(x / h) * h + size * 0.1;
        for (let b = 0; b < 46; b++) {
          const a = hash(b, n) * 6.283;
          const r = Math.sqrt(hash(n, b + 50)) * size * 0.62;
          const bx = x + Math.cos(a) * r;
          const by = y - size * 0.8 + Math.sin(a) * r;
          const l = clamp(0.5 + (Math.cos(a) * -0.4 - Math.sin(a) * 0.6) * (r / size) * 1.3);
          const c = blend([32, 72, 56], n % 5 === 0 ? [228, 142, 60] : [140, 168, 70], l);
          ctx.fillStyle = `rgb(${c.map(Math.round)})`;
          ctx.beginPath();
          ctx.arc(bx, by, size * 0.17, 0, 7);
          ctx.fill();
        }
      }
      if (i === 2) {
        const x = 0.5 * h;
        const y = top(0.5) * h + 12;
        ctx.fillStyle = "#f6e6cb";
        ctx.fillRect(x, y - 62, 108, 66);
        ctx.fillStyle = "#cfae92";
        ctx.fillRect(x + 108, y - 62, 48, 66);
        ctx.fillStyle = "#c2492f";
        ctx.beginPath();
        ctx.moveTo(x - 10, y - 60);
        ctx.lineTo(x + 20, y - 104);
        ctx.lineTo(x + 134, y - 104);
        ctx.lineTo(x + 114, y - 60);
        ctx.fill();
        ctx.fillStyle = "#8a3128";
        ctx.beginPath();
        ctx.moveTo(x + 114, y - 60);
        ctx.lineTo(x + 134, y - 104);
        ctx.lineTo(x + 164, y - 60);
        ctx.fill();
        ctx.fillStyle = "#4b5a68";
        for (const dx of [16, 48, 80]) ctx.fillRect(x + dx, y - 44, 14, 20);
      }
    }
  }

  if (name === "arch") {
    layer((x, y) => {
      const c = ramp(
        [
          [0, [18, 64, 104]],
          [0.35, [46, 132, 150]],
          [0.62, [250, 190, 130]],
          [0.75, [255, 222, 168]],
        ],
        y,
      );
      const cloud = clamp((fbm(x * 2 + 11, y * 12 + 1, 6) - 0.48) * 6);
      return blend(c, [255, 170, 134], cloud * 0.7);
    });
    const mesa = (x) => {
      const steps = fbm(x * 4 + 2, 3) * 5 + fbm(x * 40, 9, 3) * 0.12;
      return 0.77 - (Math.floor(steps) + smooth(clamp(((steps % 1) - 0.25) * 2.2))) * 0.036;
    };
    ridge(mesa, [226, 134, 96], [150, 92, 104], [250, 196, 156], 0.26, 12);
    const rock = (x, y) => {
      const wobble = (fbm(x * 6, y * 6 + 5, 4) - 0.47) * 0.13;
      const outer = Math.hypot((x - 0.5) / 0.44, (y - 0.86) / 0.7) + wobble;
      const inner = Math.hypot((x - 0.53) / 0.235, (y - 0.88) / 0.47) + wobble * 1.3;
      return Math.min(1 - outer, (inner - 1) * 0.5);
    };
    layer((x, y) => {
      const d = rock(x, y);
      if (d < 0 || y > 0.93) return null;
      const strata = fbm(x * 1.6 + 2, y * 34 + fbm(x * 5, y * 5, 3) * 5, 4);
      const c = ramp(
        [
          [0.2, [120, 44, 46]],
          [0.42, [196, 84, 52]],
          [0.55, [234, 134, 76]],
          [0.75, [252, 190, 124]],
        ],
        strata,
      );
      const side = clamp(0.5 + (rock(x + 0.012, y + 0.008) - d) * 26);
      const rough = (fbm(x * 38, y * 38, 4) - 0.47) * 0.9;
      return [
        ...blend(blend(c, [58, 28, 50], 0.72), c, side * 0.75 + 0.25 + rough),
        clamp(d * 420),
      ];
    });
    layer((x, y) => {
      const top = 0.835 + Math.sin(x * 5 + 1) * 0.014;
      const d = y - top;
      if (d < 0) return null;
      const ripple = Math.sin((y * 150) / (0.6 + d * 5) + fbm(x * 7, y * 9, 4) * 16);
      const shade = clamp((0.62 - Math.abs(x - 0.36 - d * 1.3)) * 2) * clamp(1 - d * 6);
      const c = blend(
        [176, 88, 66],
        [246, 176, 114],
        clamp(0.55 + ripple * 0.22 + fbm(x * 40, y * 40, 3) * 0.3),
      );
      return [...blend(c, [104, 50, 66], shade * 0.65), clamp((d * h) / 2)];
    });
    for (let i = 0; i < 46; i++) {
      const x = hash(i, 3) * w;
      const y = (0.87 + hash(i, 8) * 0.12) * h;
      const size = (0.008 + (y / h - 0.86) * 0.17) * h;
      for (let b = 0; b < 26; b++) {
        const a = -Math.PI * hash(b, i);
        ctx.strokeStyle = b % 3 ? "#5d6a4c" : "#b0a566";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * size, y + Math.sin(a) * size * 0.8);
        ctx.stroke();
      }
    }
  }
  return canvas.toDataURL("image/jpeg", 0.88);
}

const browser = await chromium.launch();
const page = await browser.newPage();
for (const name of ["bridge", "hill", "arch"]) {
  const url = await page.evaluate(draw, name);
  writeFileSync(`public/samples/${name}.jpg`, Buffer.from(url.split(",")[1], "base64"));
}
await browser.close();
