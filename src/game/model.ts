import { type Cut, type Grid, type Point, rng, rotate, snapTol } from "../core/geometry";
import { FEEL } from "./feel";

export type Piece = Point & {
  q: 0 | 1 | 2 | 3;
  group: number;
  seated: boolean;
  onRail: boolean;
  tilt: number;
};
export type Person = { id: string; name: string; ink: number };
export type Credit = { piece: number; by: string };
export type Puzzle = Grid & {
  v: 1;
  id: string;
  createdAt: number;
  updatedAt: number;
  seed: number;
  spin: boolean;
  pieces: Piece[];
  people: Person[];
  log: Credit[];
  holder: string;
  status: "playing" | "handing" | "done";
  saved: Credit | null;
};

export function createPuzzle({ cols, rows }: Grid, seed: number, id: string, now: number): Puzzle {
  return {
    v: 1,
    id,
    createdAt: now,
    updatedAt: now,
    cols,
    rows,
    seed,
    spin: false,
    pieces: Array.from({ length: cols * rows }, (_, group) => ({
      x: 0,
      y: 0,
      q: 0,
      group,
      seated: false,
      onRail: true,
      tilt: 0,
    })),
    people: [{ id: "p0", name: "", ink: 0 }],
    log: [],
    holder: "p0",
    status: "playing",
    saved: null,
  };
}
export function members(pieces: Piece[], id: number) {
  return pieces.flatMap((p, i) => (!p.seated && p.group === pieces[id].group ? [i] : []));
}

export function spinPuzzle(puzzle: Puzzle): Puzzle {
  const random = rng(puzzle.seed ^ 2741);
  return {
    ...puzzle,
    spin: true,
    pieces: puzzle.pieces.map((p) => {
      const q = Math.floor(random() * 4) as Piece["q"];
      return p.seated ? { ...p, q: 0 } : { ...p, q };
    }),
  };
}

// The log records the first fit, even if the group hasn't reached the tray yet.
export function credit(puzzle: Puzzle, ids: number[]): Credit[] {
  const known = new Set(puzzle.log.map((entry) => entry.piece));
  return puzzle.log.concat(
    ids.filter((i) => !known.has(i)).map((piece) => ({ piece, by: puzzle.holder })),
  );
}

export type Placement = {
  puzzle: Puzzle;
  fit: "drop" | "near" | "snap" | "turn";
  moved: number[];
  sides: [number, number][];
  correction: Point;
};
type Target = Point & { seated: boolean; distance: number };

export function place(
  puzzle: Puzzle,
  cut: Cut,
  lead: number,
  offset: Point,
  options: { zoom: number; touch: boolean; easy: boolean; cancel?: boolean },
): Placement {
  const pieces = puzzle.pieces.map((p) => ({ ...p }));
  const ids = members(pieces, lead);
  const q = pieces[lead].q;
  // Work in world coordinates. Offsets describe centres, even at a quarter turn.
  function relative(i: number, j: number) {
    const a = cut.pieces[i],
      b = cut.pieces[j];
    const dx = a.cx - b.cx,
      dy = a.cy - b.cy,
      turned = rotate(q, dx, dy);
    return { x: pieces[j].x + turned.x - dx, y: pieces[j].y + turned.y - dy };
  }
  Object.assign(pieces[lead], offset);
  for (const i of ids) Object.assign(pieces[i], relative(i, lead), { onRail: false, tilt: 0 });
  const tolerance = snapTol(
    cut.s,
    options.zoom,
    options.easy ? FEEL.easy.snapPct : FEEL.real.snapPct,
    options.touch,
  );
  const joined = new Set(ids);
  const candidates: Target[] = [];
  function look(x: number, y: number, seated: boolean) {
    candidates.push({ x, y, seated, distance: Math.hypot(x, y) });
  }
  function neighbors(i: number) {
    return cut.pieces[i].nb.filter(
      (j) => j >= 0 && !joined.has(j) && !pieces[j].onRail && pieces[j].q === q,
    );
  }
  function correction(i: number, j: number) {
    const target = relative(i, j);
    return { x: target.x - pieces[i].x, y: target.y - pieces[i].y };
  }
  if (!options.cancel) {
    if (!q) look(-offset.x, -offset.y, true);
    for (const i of ids)
      for (const j of neighbors(i)) {
        const { x, y } = correction(i, j);
        look(x, y, pieces[j].seated);
      }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  const matches = candidates.filter((t) => t.distance <= tolerance);
  const target = matches.find((t) => t.seated) ?? matches[0];
  const next = { ...puzzle, pieces };
  if (!target) {
    const nearest = candidates[0];
    return {
      puzzle: next,
      moved: ids,
      sides: [],
      correction: nearest ?? { x: 0, y: 0 },
      fit: nearest?.distance < FEEL.near * cut.s ? "near" : "drop",
    };
  }

  const align = (i: number, x: number, y: number) => {
    const p = pieces[i];
    p.seated = target.seated;
    p.x = p.seated ? 0 : p.x + x;
    p.y = p.seated ? 0 : p.y + y;
    p.tilt = 0;
  };
  for (const i of ids) align(i, target.x, target.y);
  // Walking the growing Set also visits every newly connected component.
  for (const i of joined) {
    for (const j of neighbors(i)) {
      if (joined.has(j) || pieces[j].seated) continue;
      const delta = correction(i, j);
      if (Math.hypot(delta.x, delta.y) > tolerance) continue;
      for (const k of members(pieces, j)) {
        joined.add(k);
        align(k, -delta.x, -delta.y);
      }
    }
  }
  const moved = [...joined];
  if (!target.seated) {
    const group = Math.min(...moved.map((i) => pieces[i].group));
    for (const i of moved) Object.assign(pieces[i], relative(i, lead), { group });
  }
  const sides: Placement["sides"] = [];
  for (const i of ids)
    cut.pieces[i].nb.forEach((j, side) => {
      if (j >= 0 && !ids.includes(j) && (target.seated ? pieces[j].seated : joined.has(j)))
        sides.push([i, side]);
    });
  next.log = credit(puzzle, moved);
  if (pieces.every((p) => p.seated)) {
    next.status = "done";
    next.saved = null;
  }
  return { puzzle: next, fit: "snap", moved, sides, correction: target };
}

export function turn(
  puzzle: Puzzle,
  cut: Cut,
  lead: number,
  options?: { zoom: number; touch: boolean; easy: boolean },
): Placement & { pivot: Point } {
  const home = cut.pieces[lead],
    current = puzzle.pieces[lead];
  const pivot = { x: home.cx + current.x, y: home.cy + current.y };
  if (!puzzle.spin || current.seated)
    return { puzzle, fit: "turn", moved: [], sides: [], correction: { x: 0, y: 0 }, pivot };
  const q = ((current.q + 1) % 4) as Piece["q"];
  if (current.onRail) {
    const pieces = puzzle.pieces.map((p, i) => (i === lead ? { ...p, q, tilt: 0 } : { ...p }));
    return {
      puzzle: { ...puzzle, pieces },
      fit: "turn",
      moved: [lead],
      sides: [],
      correction: { x: 0, y: 0 },
      pivot,
    };
  }
  const ids = members(puzzle.pieces, lead);
  let cx = 0,
    cy = 0;
  for (const i of ids) {
    cx += cut.pieces[i].cx + puzzle.pieces[i].x;
    cy += cut.pieces[i].cy + puzzle.pieces[i].y;
  }
  const groupPivot = { x: cx / ids.length, y: cy / ids.length };
  const offset = {
    x: groupPivot.x - (pivot.y - groupPivot.y) - home.cx,
    y: groupPivot.y + (pivot.x - groupPivot.x) - home.cy,
  };
  const pieces = puzzle.pieces.map((p, i) => (ids.includes(i) ? { ...p, q } : { ...p }));
  const placed = place(
    { ...puzzle, pieces },
    cut,
    lead,
    offset,
    options ?? { zoom: 1, touch: false, easy: false, cancel: true },
  );
  return {
    ...placed,
    fit: placed.fit === "snap" ? "snap" : "turn",
    pivot: groupPivot,
  };
}
