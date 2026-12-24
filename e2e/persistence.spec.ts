import { expect } from "@playwright/test";
import { Table, test } from "./table";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("resume restores every position, angle, group and credit in a fresh page", async ({
  page,
  table,
}) => {
  await table.upload();
  await table.start();
  const placed = await table.seat();
  const loose = await table.next();
  const target = { x: loose.home.x + 18, y: loose.home.y + 12 };
  await table.drag(loose, target);
  const before = await table.puzzle();
  expect(before.log).toEqual([{ piece: placed, by: "p0" }]);
  expect(before.pieces[loose.id]).toMatchObject({ onRail: false, seated: false, tilt: 0, q: 0 });
  const width = before.cols;
  const centers = await table.pieces();
  const unit = ((centers[1].home.x - centers[0].home.x) * width) / 1000;
  expect(Math.abs(before.pieces[loose.id].x * unit - 18)).toBeLessThan(1.5);
  expect(Math.abs(before.pieces[loose.id].y * unit - 12)).toBeLessThan(1.5);
  await page.reload();
  await expect(page.getByTestId("play.left")).toHaveText("23 pieces left");
  expect(await table.puzzle()).toEqual(before);
  const after = await table.pieces();
  for (const p of after) {
    const state = before.pieces[p.id];
    expect(p.state).toBe(state.seated ? "placed" : state.onRail ? "rail" : "loose");
    expect(p.angle).toBeCloseTo(state.tilt + (state.q * Math.PI) / 2, 5);
    if (!state.onRail) {
      expect(Math.abs(p.x - p.home.x - state.x * unit)).toBeLessThan(1);
      expect(Math.abs(p.y - p.home.y - state.y * unit)).toBeLessThan(1);
    }
  }
  await expect(page.getByTestId(`play.piece-${placed}`)).toHaveAttribute("data-by", "p0");
});

test("resume keeps the last move when the tab closes immediately on release", async ({
  context,
  page,
  table,
}) => {
  await table.upload();
  await table.start();
  const url = page.url();
  const piece = await table.next();
  // Do not poll, read the DB, or wait for the settling animation before closing.
  await table.drag(piece);
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(url);
  await expect(reopened.getByTestId("play.left")).toHaveText("23 pieces left");
  const puzzle = await new Table(reopened).puzzle();
  expect(puzzle.pieces[piece.id].seated).toBe(true);
  expect(puzzle.log).toEqual([{ piece: piece.id, by: "p0" }]);
});

test("resume from home after closing during burst keeps the canvas aligned with the viewport", async ({
  context,
  page,
  table,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await table.click("home.sample-bridge");
  await table.click("confirm.break");
  await expect(page.locator("#stage")).toHaveAttribute("data-screen", "burst");
  const url = page.url();
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto("/");
  await reopened.getByTestId("home.continue").click();
  await expect(reopened.getByTestId("play.left")).toHaveText("24 pieces left");
  expect(reopened.url()).toBe(url);
  expect(await reopened.getByTestId("table.canvas").boundingBox()).toEqual({
    x: 0,
    y: 0,
    ...reopened.viewportSize(),
  });
  expect((await new Table(reopened).puzzle()).pieces).toHaveLength(24);
});

test("offline reload restores the board and accepts another real drop", async ({
  context,
  page,
  table,
}) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await table.upload();
  await table.start();
  const first = await table.seat();
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByTestId("play.left")).toHaveText("23 pieces left");
    const second = await table.seat();
    expect((await table.puzzle()).log).toEqual([
      { piece: first, by: "p0" },
      { piece: second, by: "p0" },
    ]);
    await table.click("play.home");
    await expect(page.getByTestId("home.continue")).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});

test("shelf keeps all six puzzles, photos and thumbnails and opens each", async ({
  page,
  table,
}) => {
  const ids: string[] = [];
  for (let n = 0; n < 6; n++) {
    await table.upload();
    await table.start();
    ids.push((await table.puzzle()).id);
    await table.click("play.home");
    await expect(page.getByTestId("home.continue")).toBeVisible();
  }
  expect(new Set(ids).size).toBe(6);
  await page.reload();
  await expect(page.getByTestId("home.shelf").locator("img")).toHaveCount(5);
  const keys = await page.evaluate(
    () =>
      new Promise<IDBValidKey[][]>((resolve) => {
        const req = indexedDB.open("passalong");
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(["photos", "puzzles", "thumbs"]);
          const requests = ["photos", "puzzles", "thumbs"].map((store) =>
            tx.objectStore(store).getAllKeys(),
          );
          tx.oncomplete = () => resolve(requests.map((r) => r.result));
          db.close();
        };
      }),
  );
  for (const list of keys) expect(list).toEqual(ids.slice().sort());
  for (const id of ids.reverse()) {
    const item = page.locator(`[data-act=other][data-v="${id}"]`);
    if (await item.count()) await item.click();
    else await table.click("home.continue");
    await expect(page.getByTestId("play.left")).toHaveText("24 pieces left");
    expect((await table.puzzle()).id).toBe(id);
    await table.click("play.home");
    await expect(page.getByTestId("home.continue")).toBeVisible();
  }
});

test("resume renders each stored quarter turn", async ({ page, table }) => {
  await table.upload();
  await expect(page.getByTestId("confirm.turn")).toHaveAttribute("aria-checked", "false");
  await table.start();
  const puzzle = await table.puzzle();
  puzzle.spin = true;
  puzzle.pieces.forEach((piece, i) => {
    piece.q = ([0, 1, 2, 3] as const)[i % 4];
  });
  await page.evaluate(
    (record) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open("passalong");
        request.onsuccess = () => {
          const db = request.result,
            tx = db.transaction("puzzles", "readwrite");
          tx.objectStore("puzzles").put(record, record.id);
          tx.oncomplete = () => resolve();
          db.close();
        };
      }),
    puzzle,
  );
  await page.reload();
  await expect(page.locator("#mirror i")).toHaveCount(24);
  for (const p of await table.pieces()) {
    const s = puzzle.pieces[p.id];
    expect(p.angle).toBeCloseTo(s.tilt + (s.q * Math.PI) / 2, 5);
  }
  expect(await table.puzzle()).toEqual(puzzle);
});

test("resume keeps a loose pair playable when the phone turns sideways", async ({
  page,
  table,
}) => {
  // Fourteen visible slots guarantee at least one adjacent pair in a 6 × 4 puzzle.
  await page.setViewportSize({ width: 480, height: 1000 });
  await table.upload();
  await table.start();
  const pieces = await table.pieces();
  const visible = pieces.filter((p) => p.x > 20 && p.x < 460);
  const pair = visible.flatMap((a) =>
    visible
      .filter((b) => (b.id === a.id + 1 && a.id % 6 !== 5) || b.id === a.id + 6)
      .map((b) => [a, b]),
  )[0];
  const [a, b] = pair;
  const at = { x: 220, y: 110 };
  await table.drag(a, at);
  await expect(page.getByTestId(`play.piece-${a.id}`)).toHaveAttribute("data-state", "loose");
  // In this two-row rail every slot after the removed piece changes row.
  if (b.x > a.x || (b.x === a.x && b.y > a.y)) {
    await expect.poll(async () => (await table.pieces())[b.id].y).not.toBe(b.y);
  }
  await table.drag((await table.pieces())[b.id], {
    x: at.x + b.home.x - a.home.x,
    y: at.y + b.home.y - a.home.y,
  });
  await expect(page.getByTestId(`play.piece-${a.id}`)).toHaveAttribute("data-state", "joined");
  const joined = await table.puzzle();
  expect(joined.pieces[a.id].group).toBe(joined.pieces[b.id].group);
  expect(joined.log).toEqual([
    { piece: b.id, by: "p0" },
    { piece: a.id, by: "p0" },
  ]);
  await page.reload();
  await expect(page.getByTestId(`play.piece-${a.id}`)).toHaveAttribute("data-state", "joined");
  expect(await table.puzzle()).toEqual(joined);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator("#stage")).toHaveClass(/short/);
  await expect.poll(async () => (await table.pieces())[a.id].home.y).not.toEqual(a.home.y);
  const turned = (await table.pieces()).filter((p) => p.state === "joined");
  expect(turned).toHaveLength(2);
  const reachable = turned.find((p) => p.x > 150 && p.x < 698 && p.y > 0 && p.y < 390);
  if (!reachable) throw Error(`Pair is outside the table: ${JSON.stringify(turned)}`);
  await table.drag(reachable);
  const done = await table.puzzle();
  expect(done.pieces[a.id].seated).toBe(true);
  expect(done.pieces[b.id].seated).toBe(true);
  expect(done.log).toEqual(joined.log);
});
