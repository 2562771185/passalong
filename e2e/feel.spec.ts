import { expect } from "@playwright/test";
import { test } from "./table";

test("snap uses true tolerance, catches a near miss and leaves ordinary drops alone", async ({
  table,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await table.upload();
  await table.start();
  await expect(page.getByTestId("play.easy")).toHaveAttribute("aria-pressed", "false");
  const first = await table.next();
  const pieces = await table.pieces();
  const cell = pieces[1].home.x - pieces[0].home.x;
  const sign = first.id % 6 >= 3 ? -1 : 1;
  const zoom = (cell * 6) / 1000;
  // At these viewport sizes 20% is outside true tolerance but inside the 30% catch.
  for (const [offset, fit] of [
    [cell * 0.2, "near"],
    [cell * 0.55, "drop"],
    [2, "snap"],
  ] as const) {
    const p = (await table.pieces())[first.id];
    await table.drag(p, { x: p.home.x + offset * sign, y: p.home.y });
    await expect(page.locator("#stage")).toHaveAttribute("data-fit", fit);
    const saved = await table.puzzle();
    expect(saved.pieces[p.id].seated).toBe(fit === "snap");
    expect(saved.log).toEqual(fit === "snap" ? [{ piece: p.id, by: "p0" }] : []);
    const x = fit === "snap" ? 0 : offset * sign;
    expect(Math.abs(saved.pieces[p.id].x * zoom - x)).toBeLessThan(1.5);
    expect(Math.abs(saved.pieces[p.id].y * zoom)).toBeLessThan(1.5);
    await expect
      .poll(async () => Math.abs((await table.pieces())[p.id].x - p.home.x - x))
      .toBeLessThan(1.5);
  }
});

test("grab keeps the point under the pointer and the same CSS size on the table", async ({
  page,
  table,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await table.upload();
  await table.start();
  const piece = await table.next();
  if (piece.state === "rail") {
    await table.drag(piece, { x: piece.home.x + (piece.id % 6 >= 3 ? -25 : 25), y: piece.home.y });
    await expect(page.getByTestId(`play.piece-${piece.id}`)).toHaveAttribute("data-state", "loose");
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const before = (await table.pieces())[piece.id];
  const start = {
    x: Math.round(before.x + before.size * 0.12),
    y: Math.round(before.y + before.size * 0.09),
  };
  const end = { x: start.x + 14, y: start.y + 10 };
  const state = await table.puzzle();
  await table.hold(start);
  await table.move(end);
  const dx = start.x - before.x,
    dy = start.y - before.y;
  await expect
    .poll(async () => {
      const held = (await table.pieces())[piece.id];
      const angle = held.angle - before.angle;
      const x = held.x + dx * Math.cos(angle) - dy * Math.sin(angle);
      const y = held.y + dx * Math.sin(angle) + dy * Math.cos(angle);
      return Math.hypot(x - end.x, y - end.y);
    })
    .toBeLessThan(1);
  expect((await table.pieces())[piece.id].size).toBe(before.size);
  expect(await table.puzzle()).toEqual(state);
  await table.release();
  await expect
    .poll(async () => (await table.puzzle()).pieces[piece.id])
    .not.toEqual(state.pieces[piece.id]);
});
