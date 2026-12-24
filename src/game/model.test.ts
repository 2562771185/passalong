import { expect, it } from "vitest";
import { cut, gridFor, rotate, snapTol } from "../core/geometry";
import { validPuzzle } from "../store/validate";
import { createPuzzle, place, spinPuzzle, turn } from "./model";

const layout = { cols: 6, rows: 4, seed: 4417, w: 540, h: 360 };
const board = cut(layout);
const start = () => createPuzzle(layout, 4417, "local", 100);
const mouse = { zoom: 1, touch: false, easy: false };

it("keeps exact counts and complementary seeded bezier edges", () => {
  expect(gridFor(6000, 4000, 24)).toEqual({ cols: 6, rows: 4 });
  expect(gridFor(4000, 6000, 24)).toEqual({ cols: 4, rows: 6 });
  for (const count of [24, 48, 96]) {
    const grid = gridFor(100, 100, count);
    expect(grid.cols * grid.rows).toBe(count);
  }
  expect(cut(layout)).toEqual(board);
  expect(cut({ ...layout, seed: 1 })).not.toEqual(board);
  for (const piece of board.pieces)
    piece.nb.forEach((j, side) => {
      if (j < 0) expect(piece.sides[side]).toHaveLength(2);
      else
        expect(piece.sides[side]).toEqual(board.pieces[j].sides[(side + 2) % 4].slice().reverse());
    });
});
it("uses physical input tolerances and leaves a near miss exactly where released", () => {
  expect(snapTol(90, 1, 7, false)).toBeCloseTo(4.725);
  expect(snapTol(90, 1, 7, true)).toBeCloseTo(8.82);
  const result = place(start(), board, 0, { x: 5, y: 0 }, mouse);
  expect(result.fit).toBe("near");
  expect(result.puzzle.pieces[0]).toMatchObject({ x: 5, y: 0, seated: false });
  expect(place(start(), board, 0, { x: 5, y: 0 }, { ...mouse, easy: true }).fit).toBe("snap");
});
it("credits a loose join once, moves it rigidly and seats it without changing its first owner", () => {
  const initial = start();
  const a = place(initial, board, 0, { x: 100, y: 100 }, mouse);
  const b = place(a.puzzle, board, 1, { x: 101, y: 100 }, mouse);
  expect(initial).toEqual(start());
  expect(a.puzzle.log).toEqual([]);
  expect(b.puzzle.log).toEqual([
    { piece: 1, by: "p0" },
    { piece: 0, by: "p0" },
  ]);
  expect(b.puzzle.pieces.slice(0, 2)).toMatchObject([
    { x: 100, group: 0, seated: false },
    { x: 100, group: 0, seated: false },
  ]);
  const c = place({ ...b.puzzle, holder: "p1" }, board, 1, { x: 1, y: 1 }, mouse);
  expect(c.puzzle.log).toEqual(b.puzzle.log);
  expect(c.puzzle.pieces.slice(0, 2).every((s) => s.seated)).toBe(true);
});
it("rejects unknown versions, invalid fields and inconsistent ownership", () => {
  const p = start();
  expect(validPuzzle(p, "local")).toBe(true);
  for (const bad of [
    { v: 2 },
    { holder: "missing" },
    { log: [{ piece: 24, by: "p0" }] },
    { status: "done" },
  ]) {
    expect(validPuzzle({ ...p, ...bad }, "local")).toBe(false);
  }
  p.pieces[0].x = NaN;
  expect(validPuzzle(p, "local")).toBe(false);
});
it("turns a loose group four times back to its exact pose while keeping internal geometry fixed", () => {
  const base = { ...start(), spin: true };
  const p0 = place(base, board, 0, { x: 180, y: 140 }, mouse).puzzle;
  const p1 = place(p0, board, 1, { x: 181, y: 140 }, mouse).puzzle;
  const joined = place(p1, board, 6, { x: 180, y: 141 }, mouse).puzzle;
  const ids = [0, 1, 6];
  expect(ids.every((i) => joined.pieces[i].group === 0 && !joined.pieces[i].seated)).toBe(true);

  const center = (p: typeof joined, i: number) => ({
    x: board.pieces[i].cx + p.pieces[i].x,
    y: board.pieces[i].cy + p.pieces[i].y,
  });
  const centroid = (p: typeof joined) => ({
    x: ids.reduce((sum, i) => sum + center(p, i).x, 0) / ids.length,
    y: ids.reduce((sum, i) => sum + center(p, i).y, 0) / ids.length,
  });
  const originPivot = centroid(joined);

  let current = joined;
  for (let step = 1; step <= 4; step++) {
    const result = turn(current, board, 1, mouse);
    expect(result.fit).toBe("turn");
    expect(result.moved.slice().sort()).toEqual(ids);
    current = result.puzzle;
    const expectedQ = step % 4;
    for (const i of ids) expect(current.pieces[i].q).toBe(expectedQ);
    expect(centroid(current).x).toBeCloseTo(originPivot.x, 8);
    expect(centroid(current).y).toBeCloseTo(originPivot.y, 8);
    for (const a of ids)
      for (const b of ids) {
        const wa = center(current, a),
          wb = center(current, b);
        const local = rotate((4 - expectedQ) % 4, wa.x - wb.x, wa.y - wb.y);
        expect(local.x).toBeCloseTo(board.pieces[a].cx - board.pieces[b].cx, 8);
        expect(local.y).toBeCloseTo(board.pieces[a].cy - board.pieces[b].cy, 8);
      }
  }
  for (const i of ids) {
    expect(current.pieces[i].q).toBe(0);
    expect(current.pieces[i].x).toBeCloseTo(joined.pieces[i].x, 8);
    expect(current.pieces[i].y).toBeCloseTo(joined.pieces[i].y, 8);
  }
});
it("scrambles orientations, ignores wrong-way home drops, snaps when turned upright, and keeps seated pieces fixed", () => {
  const scrambled = spinPuzzle(start());
  expect(scrambled.spin).toBe(true);
  expect(validPuzzle(scrambled, "local")).toBe(true);
  expect(new Set(scrambled.pieces.map((p) => p.q)).size).toBe(4);

  // Turning on the rail updates orientation without leaving the rail or seating at (0, 0).
  const onRail = turn({ ...start(), spin: true }, board, 0, mouse);
  expect(onRail.fit).toBe("turn");
  expect(onRail.puzzle.pieces[0]).toMatchObject({ q: 1, onRail: true, seated: false });

  // Wrong orientation at home spot: plain drop, no near-miss catch, no snap.
  const wrongHome = place(onRail.puzzle, board, 0, { x: 1, y: -1 }, mouse);
  expect(wrongHome.fit).toBe("drop");
  expect(wrongHome.puzzle.pieces[0]).toMatchObject({
    x: 1,
    y: -1,
    q: 1,
    seated: false,
    onRail: false,
  });

  // Turning at the home spot: q=2 and q=3 stay loose, q=0 snaps into the tray.
  const q2 = turn(wrongHome.puzzle, board, 0, mouse);
  expect(q2.fit).toBe("turn");
  expect(q2.puzzle.pieces[0].q).toBe(2);
  const q3 = turn(q2.puzzle, board, 0, mouse);
  expect(q3.fit).toBe("turn");
  expect(q3.puzzle.pieces[0].q).toBe(3);
  const seated = turn(q3.puzzle, board, 0, mouse);
  expect(seated.fit).toBe("snap");
  expect(seated.puzzle.pieces[0]).toMatchObject({ x: 0, y: 0, q: 0, seated: true });
  expect(seated.puzzle.log).toEqual([{ piece: 0, by: "p0" }]);

  // Seated piece never turns again.
  const locked = turn(seated.puzzle, board, 0, mouse);
  expect(locked.moved).toEqual([]);
  expect(locked.puzzle).toEqual(seated.puzzle);

  // Loose neighbors only join when turned the same way.
  let loose = place({ ...start(), spin: true }, board, 2, { x: 120, y: 80 }, mouse).puzzle;
  loose = turn(loose, board, 2, mouse).puzzle; // piece 2 has q=1 at (cx2+120, cy2+80)
  const delta = rotate(
    1,
    board.pieces[3].cx - board.pieces[2].cx,
    board.pieces[3].cy - board.pieces[2].cy,
  );
  const mismatch = place(
    loose,
    board,
    3,
    {
      x: board.pieces[2].cx + 120 + delta.x - board.pieces[3].cx,
      y: board.pieces[2].cy + 80 + delta.y - board.pieces[3].cy,
    },
    mouse,
  );
  expect(mismatch.fit).toBe("drop");
  expect(mismatch.puzzle.pieces[3].group).not.toBe(mismatch.puzzle.pieces[2].group);
  const matched = turn(mismatch.puzzle, board, 3, mouse);
  expect(matched.fit).toBe("snap");
  expect(matched.puzzle.pieces[3].group).toBe(matched.puzzle.pieces[2].group);
});
