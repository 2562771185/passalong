import type { Board } from "../board/board";
import { reduced } from "../board/motion";
import { Reveal } from "../board/reveal";
import type { Scene } from "../board/scene";
import { rng } from "../core/geometry";
import { createPuzzle, type Puzzle } from "../game/model";

export function toy(lang: "en" | "zh") {
  const p = createPuzzle({ cols: 4, rows: 3 }, 4417, "toy", 0);
  p.people = (
    lang === "zh" ? ["小满", "阿哲", "外婆", "Leo"] : ["Maya", "Leo", "Noor", "Grandma Jo"]
  ).map((name, ink) => ({ id: `p${ink}`, name, ink }));
  p.people.push({ id: "me", name: "", ink: 4 });
  p.holder = "me";
  return p;
}

// The sample on the welcome screen is interactive but never enters the shelf.
export function fill(scene: Scene, count: number, home = false) {
  const { puzzle, tiles } = scene;
  while (puzzle.log.length < count) {
    const loose = scene.loose;
    const ranked = loose
      .map((p) => ({
        p,
        score:
          p.outline.nb.filter((i) => i >= 0 && tiles[i].state.seated).length +
          Number(loose.length === tiles.length && p.i === 0),
      }))
      .sort((a, b) => b.score - a.score || a.p.i - b.p.i);
    const top = ranked.filter((entry) => entry.score === ranked[0].score || entry.score >= 2);
    const n = puzzle.log.length,
      random = rng(puzzle.seed + n);
    const { p } = top[Math.floor(random() * top.length)];
    Object.assign(p.state, { seated: true, x: 0, y: 0, onRail: false, tilt: 0, q: 0 });
    const by = home ? (n < 3 ? "p0" : n < 7 ? "p1" : n < 9 ? "p2" : "p3") : puzzle.holder;
    puzzle.log.push({ piece: p.i, by });
  }
  scene.fades.values.rim = count;
  scene.heap();
}
export function toyRest(scene: Scene) {
  const p = scene.loose[0];
  if (!p) return;
  const { form } = scene.layout,
    phone = form === "phone";
  p.state.x = scene.cut.w * (phone ? 0.36 : form === "short" ? 0.02 : -0.07) - p.hx;
  p.state.y = scene.cut.h * (phone ? 1.13 : 1.06) - p.hy;
  p.state.tilt = phone ? 0.12 : -0.2;
  p.state.onRail = false;
}
export function finishToy(board: Board) {
  const { scene } = board,
    { puzzle } = scene;
  if (!reduced()) scene.reveal = new Reveal(scene);
  window.setTimeout(() => {
    const now = performance.now();
    const entry = puzzle.log[Math.floor(rng(Date.now())() * puzzle.log.length)];
    const tile = scene.tiles[entry.piece],
      from = tile.pose(now);
    scene.reveal = undefined;
    puzzle.log = puzzle.log
      .filter((e) => e !== entry)
      .map((e) => (e.by === "me" ? { ...e, by: entry.by === "me" ? "p3" : entry.by } : e));
    puzzle.status = "playing";
    tile.state.seated = false;
    toyRest(scene);
    scene.fades.to("rim", 11, 300);
    tile.tween = { from, start: now, ms: 620, arc: 0.5 };
    board.wake();
  }, 2300);
}
export function positionHome(board: Board, puzzle: Puzzle) {
  const { scene } = board,
    { layout } = scene;
  if (puzzle.id === "toy") {
    fill(scene, 11, true);
    toyRest(scene);
  }
  board.frameScene(puzzle.id === "toy" ? "toy" : "still");
  board.input.enabled = true;
  if (!reduced()) {
    layout.spring.value.x = layout.width * 0.6;
    layout.spring.value.r += 0.12;
    layout.spring.set({ r: layout.region("toy").r }, 0.6, 0.9);
  }
}
