import { expect } from "@playwright/test";
import { output, test } from "./table";

test("core uploads, drags each piece and reveals the signed puzzle", async ({
  page,
  table,
}, info) => {
  const shot = async (name: string) =>
    page.screenshot({ path: `${output}/core-${info.project.name}-${name}.png`, scale: "css" });
  await table.upload();
  await shot("confirm");
  await table.start();
  await shot("start");
  const ids: number[] = [];
  for (let i = 0; i < 24; i++) {
    ids.push(await table.seat());
    if (i === 11) await shot("half");
    if (i === 22) await expect(page.getByTestId("play.left")).toHaveText("Last piece");
  }
  await expect(page.getByTestId("recap.new")).toBeVisible();
  await expect(page.locator("h1")).toHaveText("24 pieces, one pair of hands.");
  const puzzle = await table.puzzle();
  expect(puzzle.status).toBe("done");
  expect(puzzle.people).toEqual([{ id: "p0", ink: 0, name: "" }]);
  expect(puzzle.log).toEqual(ids.map((piece) => ({ piece, by: "p0" })));
  for (const piece of puzzle.pieces)
    expect(piece).toMatchObject({ x: 0, y: 0, q: 0, seated: true, onRail: false });
  await shot("recap");
});
