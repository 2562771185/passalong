export type Point = { x: number; y: number };
export type Grid = { cols: number; rows: number };
export type Vertex = [number, number];
export type Shape = {
  i: number;
  cx: number;
  cy: number;
  // Clockwise, starting at the top. -1 marks the outside edge.
  nb: number[];
  sides: Vertex[][];
  box: [number, number, number, number];
};

export function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), 1 | state);
    bits = (bits + Math.imul(bits ^ (bits >>> 7), 61 | bits)) ^ bits;
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(values: T[], random: () => number) {
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Keep the exact piece count and minimize the aspect error of an individual cell.
export function gridFor(w: number, h: number, count: number): Grid {
  let best = Infinity,
    cols = 1;
  for (let c = 1; c <= count; c++) {
    if (count % c) continue;
    const score = Math.abs(Math.log((w / h / c) * (count / c)));
    if (score < best - 1e-6) {
      best = score;
      cols = c;
    }
  }
  return { cols, rows: count / cols };
}

function bounds(sides: Vertex[][], margin: number): Shape["box"] {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const edge of sides) {
    for (let i = 0; i + 1 < edge.length; i += 3) {
      for (let sample = 0; sample <= 12; sample++) {
        const t = sample / 12,
          u = 1 - t;
        const weights = edge.length === 2 ? [u, t] : [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
        let x = 0,
          y = 0;
        for (const [j, weight] of weights.entries()) {
          x += weight * edge[i + j][0];
          y += weight * edge[i + j][1];
        }
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
  }
  return [left - margin, top - margin, right + margin, bottom + margin];
}

export function cut({
  w,
  h,
  cols,
  rows,
  seed = 7,
}: Grid & { w: number; h: number; seed?: number }) {
  const random = rng(seed);
  const jitter = (limit: number) => (random() * 2 - 1) * limit;
  const cw = w / cols,
    ch = h / rows,
    s = Math.min(cw, ch);
  const vertices = Array.from({ length: rows + 1 }, (_, row) =>
    Array.from(
      { length: cols + 1 },
      (_, col): Vertex => [
        col * cw + (col > 0 && col < cols ? jitter(0.045) * cw : 0),
        row * ch + (row > 0 && row < rows ? jitter(0.045) * ch : 0),
      ],
    ),
  );
  // Each interior edge is three cubic curves. Generate it once, then traverse it
  // backwards for the other piece. Random draw order is part of the file format.
  function edge(a: Vertex, b: Vertex, flat: boolean): Vertex[] {
    if (flat) return [a, b];
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy);
    const direction = random() > 0.5 ? 1 : -1,
      ratio = s / length;
    const radius = 0.1 + jitter(0.012),
      start = jitter(0.05),
      mid = 0.5 + jitter(0.05) * ratio;
    const rise = jitter(0.03),
      skew = jitter(0.035) * ratio,
      end = jitter(0.05);
    const point = (along: number, normal: number): Vertex => [
      a[0] + dx * along - dy * normal * ratio * direction,
      a[1] + dy * along + dx * normal * ratio * direction,
    ];
    const neck = point(mid + skew, -radius + rise),
      span = radius * ratio;
    return [
      a,
      point(0.2, start),
      neck,
      point(mid - span, radius + rise),
      point(mid - 2 * span - skew, 3 * radius + rise),
      point(mid + 2 * span - skew, 3 * radius + rise),
      point(mid + span, radius + rise),
      neck,
      point(0.8, end),
      b,
    ];
  }
  const horizontal = vertices.map((row, r) =>
    row.slice(1).map((v, c) => edge(row[c], v, r === 0 || r === rows)),
  );
  const vertical = vertices
    .slice(1)
    .map((row, r) => row.map((v, c) => edge(vertices[r][c], v, c === 0 || c === cols)));
  const pieces = Array.from({ length: cols * rows }, (_, i): Shape => {
    const r = Math.floor(i / cols),
      c = i % cols;
    const sides = [
      horizontal[r][c],
      vertical[r][c + 1],
      horizontal[r + 1][c].slice().reverse(),
      vertical[r][c].slice().reverse(),
    ];
    return {
      i,
      cx: (c + 0.5) * cw,
      cy: (r + 0.5) * ch,
      sides,
      box: bounds(sides, s * 0.006),
      nb: [
        r ? i - cols : -1,
        c < cols - 1 ? i + 1 : -1,
        r < rows - 1 ? i + cols : -1,
        c ? i - 1 : -1,
      ],
    };
  });
  return { w, h, cols, rows, cw, ch, s, pieces, thick: Math.max(1, Math.min(3.6, s * 0.026)) };
}
export type Cut = ReturnType<typeof cut>;
export function snapTol(size: number, zoom: number, pct: number, touch: boolean) {
  return Math.min(
    ((pct / 100) * Math.sqrt(size * zoom * 90) * (touch ? 1.4 : 0.75)) / zoom,
    size * 0.42,
  );
}

export const cosine = [1, 0, -1, 0],
  sine = [0, 1, 0, -1];
export function rotate(q: number, x: number, y: number): Point {
  return { x: cosine[q] * x - sine[q] * y, y: sine[q] * x + cosine[q] * y };
}
