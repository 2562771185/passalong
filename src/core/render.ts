import { type Cut, rng, type Shape, type Vertex } from "./geometry";
export type Context = CanvasRenderingContext2D;
export type Outline = Shape & { path: Path2D; sidePaths: Path2D[] };
export type Pyramid = ReturnType<typeof pyramid>;
export type Sprite = ReturnType<typeof renderPiece>;
export type Shadows = ReturnType<typeof renderShadow>;
function trace(path: Path2D, side: Vertex[], move: boolean) {
  if (move) path.moveTo(...side[0]);
  if (side.length === 2) path.lineTo(...side[1]);
  else
    for (let i = 1; i < side.length; i += 3)
      path.bezierCurveTo(...side[i], ...side[i + 1], ...side[i + 2]);
}
export function outline(shape: Shape): Outline {
  const path = new Path2D();
  const sidePaths = shape.sides.map((edge, i) => {
    trace(path, edge, i === 0);
    const side = new Path2D();
    trace(side, edge, true);
    return side;
  });
  path.closePath();
  return { ...shape, path, sidePaths };
}
export const LIGHT = { x: -0.55, y: -0.84 }; // From the top left; shared by every shadow and cut edge
const SMOOTH = "high";
let P3 = false;
try {
  P3 =
    matchMedia("(color-gamut: p3)").matches &&
    document
      .createElement("canvas")
      .getContext("2d", { colorSpace: "display-p3" })
      ?.getContextAttributes().colorSpace === "display-p3";
} catch {
  P3 = false;
}
export const ctxOpt = (
  o: CanvasRenderingContext2DSettings = {},
): CanvasRenderingContext2DSettings => (P3 ? { ...o, colorSpace: "display-p3" } : { ...o });

export function canvas(
  w: number,
  h: number,
  o?: CanvasRenderingContext2DSettings,
): [HTMLCanvasElement, Context] {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.ceil(w));
  cv.height = Math.max(1, Math.ceil(h));
  const g = cv.getContext("2d", ctxOpt(o));
  if (!g) throw new Error("Canvas unavailable");
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = SMOOTH;
  return [cv, g];
}
// Each pyramid level is exactly half the one before. Sampling never shrinks by more than 2x, so
// zooming out stays free of shimmer and jagged edges.
export function pyramid(src: CanvasImageSource, sw: number, sh: number, maxArea = 16.7e6) {
  const f = Math.min(1, Math.sqrt(maxArea / (sw * sh)));
  let w = Math.round(sw * f),
    h = Math.round(sh * f);
  let [cv, g] = canvas(w, h, { alpha: false });
  g.drawImage(src, 0, 0, w, h);
  const levels = [{ cv, w, h }];
  while (Math.min(w, h) > 400) {
    const nw = Math.round(w / 2),
      nh = Math.round(h / 2);
    const [c2, g2] = canvas(nw, nh, { alpha: false });
    g2.drawImage(cv, 0, 0, nw, nh);
    levels.push({ cv: c2, w: nw, h: nh });
    cv = c2;
    w = nw;
    h = nh;
  }
  return { w: levels[0].w, h: levels[0].h, srcW: sw, srcH: sh, levels };
}
const pick = (photo: Pyramid, pxW: number) => {
  let l = photo.levels[0];
  for (const q of photo.levels) if (q.w >= pxW * 0.999) l = q;
  return l;
};

let grain: HTMLCanvasElement | undefined;
function grainTile() {
  if (grain) return grain;
  const n = 256,
    [cv, g] = canvas(n, n),
    R = rng(91),
    d = g.createImageData(n, n);
  const v = new Float32Array(n * n);
  for (let i = 0; i < v.length; i++) v[i] = R() * 2 - 1;
  const at = (x: number, y: number) => v[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const f = at(x, y) * 0.5 + (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) * 0.3,
        i = (y * n + x) * 4;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = f > 0 ? 255 : 0;
      d.data[i + 3] = Math.min(6, Math.abs(f) * 4.5);
    }
  g.putImageData(d, 0, 0);
  grain = cv;
  return cv;
}

// One piece as a sprite; k is device pixels per world unit. Its corner sits on a whole pixel, so the
// pixel grid stays continuous across joined pieces.

let scratch: [HTMLCanvasElement, Context] | undefined;
let mask: [HTMLCanvasElement, Context] | undefined;
export function renderPiece(
  board: Cut,
  p: Outline,
  photo: Pyramid,
  k: number,
  rot: number,
  joined: number,
  dpr: number,
) {
  const thickness = board.thick * k,
    pad = Math.ceil(thickness * 1.6) + 2;
  const X = Math.floor(p.box[0] * k) - pad,
    Y = Math.floor(p.box[1] * k) - pad;
  const W = Math.ceil(p.box[2] * k) + pad - X,
    H = Math.ceil(p.box[3] * k) + pad - Y;
  const [cv, g] = canvas(W, H);
  const place = (c: Context) => c.setTransform(k, 0, 0, k, -X, -Y);
  // Turn the light into the piece's own frame, so it still comes from the top left after a turn
  let lightX = LIGHT.x,
    lightY = LIGHT.y;
  for (let i = 0; i < rot; i++) [lightX, lightY] = [lightY, -lightX];
  place(g);
  g.fillStyle = "#000";
  g.fill(p.path);
  g.globalCompositeOperation = "source-atop";
  const level = pick(photo, board.w * k),
    r = level.w / board.w,
    ry = level.h / board.h;
  const sx = Math.max(0, Math.floor(p.box[0] * r) - 4),
    sy = Math.max(0, Math.floor(p.box[1] * ry) - 4);
  const ex = Math.min(level.w, Math.ceil(p.box[2] * r) + 4),
    ey = Math.min(level.h, Math.ceil(p.box[3] * ry) + 4);
  g.drawImage(level.cv, sx, sy, ex - sx, ey - sy, sx / r, sy / ry, (ex - sx) / r, (ey - sy) / ry);
  {
    const pt = g.createPattern(grainTile(), "repeat");
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    const gs = Math.max(1, k / dpr);
    g.scale(gs, gs);
    if (pt) g.fillStyle = pt;
    g.fillRect(0, 0, W, H);
    g.restore();
    scratch ??= canvas(W, H);
    mask ??= canvas(W, H);
    const [shading, shade] = scratch,
      [joinedMask, eraseContext] = mask;
    if (shading.width < W || shading.height < H) {
      shading.width = joinedMask.width = Math.max(shading.width, W);
      shading.height = joinedMask.height = Math.max(shading.height, H);
    }
    // Flatten joined edges: paint a band along them, then clear the free edges so the rim has no gaps
    if (joined) {
      eraseContext.setTransform(1, 0, 0, 1, 0, 0);
      eraseContext.globalCompositeOperation = "source-over";
      eraseContext.clearRect(0, 0, W, H);
      place(eraseContext);
      eraseContext.lineCap = "round";
      eraseContext.lineWidth = board.thick * 4;
      for (let i = 0; i < 4; i++) if ((joined >> i) & 1) eraseContext.stroke(p.sidePaths[i]);
      eraseContext.globalCompositeOperation = "destination-out";
      eraseContext.lineCap = "butt";
      eraseContext.lineWidth = board.thick * 3;
      for (let i = 0; i < 4; i++) if (!((joined >> i) & 1)) eraseContext.stroke(p.sidePaths[i]);
    }
    // Rounded cut edge: brighter toward the light, darker away from it
    const ring = new Path2D();
    ring.rect(
      p.box[0] - board.s,
      p.box[1] - board.s,
      p.box[2] - p.box[0] + 2 * board.s,
      p.box[3] - p.box[1] + 2 * board.s,
    );
    ring.addPath(p.path);
    const erase = (a: number) => {
      if (!joined) return;
      shade.save();
      shade.setTransform(1, 0, 0, 1, 0, 0);
      shade.shadowColor = "transparent";
      shade.globalCompositeOperation = "destination-out";
      shade.globalAlpha = a;
      shade.drawImage(joinedMask, 0, 0, W, H, 0, 0, W, H);
      shade.restore();
    };
    const clear = () => {
      shade.setTransform(1, 0, 0, 1, 0, 0);
      shade.globalCompositeOperation = "source-over";
      shade.shadowColor = "transparent";
      shade.clearRect(0, 0, W, H);
      place(shade);
    };
    clear();
    const d = thickness * 0.62;
    shade.shadowBlur = thickness * 0.85;
    shade.shadowColor = "rgba(30,16,6,.62)";
    shade.shadowOffsetX = lightX * d;
    shade.shadowOffsetY = lightY * d;
    shade.fillStyle = "#000";
    shade.fill(ring, "evenodd");
    shade.shadowColor = "rgba(255,248,232,.66)";
    shade.shadowOffsetX = -lightX * d;
    shade.shadowOffsetY = -lightY * d;
    shade.fill(ring, "evenodd");
    shade.shadowOffsetX = shade.shadowOffsetY = 0;
    shade.shadowBlur = 0;
    erase(0.72);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(shading, 0, 0, W, H, 0, 0, W, H);
    g.restore();
    // Cardboard side: a thin line of gray-brown core on the unlit side
    clear();
    shade.fillStyle = "#6d5a45";
    for (const f of [0.35, 0.7, 1]) {
      shade.setTransform(
        k,
        0,
        0,
        k,
        -X - lightX * thickness * 0.75 * f,
        -Y - lightY * thickness * 0.75 * f,
      );
      shade.fill(p.path);
    }
    place(shade);
    erase(1);
    g.globalCompositeOperation = "destination-over";
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(shading, 0, 0, W, H, 0, 0, W, H);
  }
  return { cv, x: X, y: Y, w: W, h: H, k, rot, joined };
}

// Shadow of a group: tight and dark on the table, wide and faint when lifted, cross-faded by height
export function renderShadow(board: Cut, ps: Outline[], res: number, liftSigma: number) {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (const p of ps)
    for (const [x, y] of [
      [p.box[0], p.box[1]],
      [p.box[2], p.box[3]],
    ]) {
      const X = x,
        Y = y;
      x0 = Math.min(x0, X);
      x1 = Math.max(x1, X);
      y0 = Math.min(y0, Y);
      y1 = Math.max(y1, Y);
    }
  res = Math.min(res, 1100 / Math.max(x1 - x0, y1 - y0));
  const make = (sigma: number) => {
    const m = Math.ceil(sigma * 3 * res) + 2,
      W = Math.ceil((x1 - x0) * res) + 2 * m,
      H = Math.ceil((y1 - y0) * res) + 2 * m;
    const [mk, mg] = canvas(W, H);
    mg.setTransform(res, 0, 0, res, m - x0 * res, m - y0 * res);
    mg.fillStyle = mg.strokeStyle = "#000";
    mg.lineWidth = 0.8 / res;
    for (const p of ps) {
      mg.fill(p.path);
      mg.stroke(p.path);
    }
    const [cv, g] = canvas(W, H);
    g.shadowColor = "#24160a";
    g.shadowBlur = sigma * res * 2;
    g.shadowOffsetX = W + 10;
    g.drawImage(mk, -W - 10, 0);
    return { cv, x: x0 - m / res, y: y0 - m / res, w: W / res, h: H / res };
  };
  return {
    contact: make(board.thick * 0.55),
    near: make(board.thick * 2.2),
    lift: make(liftSigma),
    liftSigma,
  };
}
