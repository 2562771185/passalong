import { expect } from "@playwright/test";
import type { Point } from "../src/core/geometry";
import { output, Table, test, type VisiblePiece } from "./table";

async function bringIntoView(table: Table, id: number): Promise<VisiblePiece> {
  const { width, height } = table.page.viewportSize() ?? { width: 0, height: 0 };
  for (let step = 0; step < 8; step++) {
    const piece = (await table.settled())[id];
    const margin = 34;
    const visible =
      piece.x > margin && piece.x < width - margin && piece.y > margin && piece.y < height - margin;
    if (visible || piece.state !== "rail") return piece;
    if (table.short) {
      const x = width - 70;
      const forward = piece.y >= height - margin;
      const y0 = forward ? height - 70 : 70;
      const y1 = forward ? 120 : height - 120;
      await table.hold({ x, y: y0 });
      for (let i = 1; i <= 5; i++) await table.move({ x, y: y0 + ((y1 - y0) * i) / 5 });
      await table.page.waitForTimeout(95);
      await table.release();
    } else {
      const y = height - 70;
      const forward = piece.x >= width - margin;
      const x0 = forward ? width - 60 : 60;
      const x1 = forward ? 110 : width - 110;
      await table.hold({ x: x0, y });
      for (let i = 1; i <= 5; i++) await table.move({ x: x0 + ((x1 - x0) * i) / 5, y });
      await table.page.waitForTimeout(95);
      await table.release();
    }
    // Wait for any rubber-band bounce (220ms) plus two animation frames so input.bounce is cleared.
    await table.page.waitForTimeout(260);
    await table.page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  }
  return (await table.pieces())[id];
}

async function dropTo(table: Table, id: number, to: Point) {
  const piece = await bringIntoView(table, id);
  await table.drag(piece, to);
  await expect
    .poll(
      async () => {
        const after = (await table.pieces())[id];
        return Math.hypot(after.x - to.x, after.y - to.y);
      },
      { timeout: 2500, message: `drop piece ${id} to ${to.x},${to.y}` },
    )
    .toBeLessThan(2.5);
  return (await table.pieces())[id];
}

async function turnOnce(table: Table, id: number, button: "left" | "right" = "left") {
  const before = await bringIntoView(table, id);
  const expected = (before.rot + 90) % 360;
  await table.tapPiece(before, button);
  await expect
    .poll(
      async () => {
        const screen = await table.page.locator("#stage").getAttribute("data-screen");
        if (screen === "reveal" || screen === "recap") return "done";
        const after = (await table.pieces())[id];
        if (after.state === "placed" && expected === 0) return "placed";
        return after.rot === expected ? "turned" : "pending";
      },
      { timeout: 3000, message: `turn piece ${id} from ${before.rot} to ${expected}` },
    )
    .not.toBe("pending");
  return (await table.pieces())[id];
}

async function upright(table: Table, id: number, alternateMouse = false) {
  for (let step = 0; step < 4; step++) {
    const piece = await bringIntoView(table, id);
    if (piece.rot === 0 || piece.state === "placed") return piece;
    const button = !table.touch && alternateMouse && step % 2 === 1 ? "right" : "left";
    await turnOnce(table, id, button);
    const screen = await table.page.locator("#stage").getAttribute("data-screen");
    if (screen === "reveal" || screen === "recap") return piece;
  }
  return (await table.pieces())[id];
}

async function seatPiece(table: Table, id: number, alternateMouse = false) {
  await upright(table, id, alternateMouse);
  const screen = await table.page.locator("#stage").getAttribute("data-screen");
  if (screen !== "reveal" && screen !== "recap") {
    const current = await bringIntoView(table, id);
    if (current.state !== "placed") await table.drag(current);
  }
  await expect
    .poll(async () => (await table.puzzle()).pieces[id].seated, {
      timeout: 3000,
      message: `seat rotated piece ${id}`,
    })
    .toBe(true);
  await table.page.waitForFunction((pieceId) => {
    const s = document.getElementById("stage")?.dataset.screen;
    const el = document.querySelector(`[data-testid="play.piece-${pieceId}"]`);
    return s === "reveal" || s === "recap" || el?.getAttribute("data-state") === "placed";
  }, id);
}

test("spin switch defaults off per puzzle, localizes copy, and dismisses the hint on turn or fit", async ({
  page,
  table,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });

  // Chinese copy and switch semantics on confirm page.
  await table.click("home.lang");
  await table.click("home.sample-bridge");
  const turnSwitch = page.getByTestId("confirm.turn");
  await expect(turnSwitch).toHaveAttribute("role", "switch");
  await expect(turnSwitch).toHaveAttribute("aria-checked", "false");
  await expect(turnSwitch).toHaveText("碎片也打乱方向");
  await table.click("confirm.turn");
  await expect(turnSwitch).toHaveAttribute("aria-checked", "true");
  expect(
    await turnSwitch.evaluate((el) => {
      const knob = el.querySelector("i");
      return knob ? getComputedStyle(knob, "::before").transform : "none";
    }),
  ).not.toBe("none");
  // Changing piece count on the same confirm page preserves the switch selection.
  await table.click("confirm.count-48");
  await expect(turnSwitch).toHaveAttribute("aria-checked", "true");
  await table.click("confirm.count-24");
  await expect(turnSwitch).toHaveAttribute("aria-checked", "true");

  // Starting a brand new photo resets the switch back to off.
  await table.click("confirm.home");
  await table.click("home.lang");
  await table.upload();
  await expect(turnSwitch).toHaveAttribute("aria-checked", "false");
  await expect(turnSwitch).toHaveText("Turn the pieces too");

  // Off: behavior and visuals unchanged; no scrambled pieces, no hint, tap does not rotate.
  await table.start();
  await expect(page.getByTestId("confirm.turn")).toHaveCount(0);
  await expect(page.getByTestId("play.turn-hint")).toHaveCount(0);
  const offPuzzle = await table.puzzle();
  expect(offPuzzle.spin).toBe(false);
  expect(offPuzzle.pieces.every((p) => p.q === 0)).toBe(true);
  expect((await table.pieces()).every((p) => p.rot === 0)).toBe(true);
  const firstOff = await table.next();
  await table.tapPiece(firstOff);
  await page.waitForTimeout(120);
  expect((await table.puzzle()).pieces[firstOff.id].q).toBe(0);
  await table.seat();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("passalong.prefs") ?? "{}").spinSeen),
  ).not.toBe(true);

  // New puzzle after playing: switch still defaults off, then enables scrambled orientations & hint.
  await table.click("play.home");
  await expect(page.getByTestId("home.choose")).toBeVisible();
  await table.upload();
  await expect(turnSwitch).toHaveAttribute("aria-checked", "false");
  await table.click("confirm.turn");
  await expect(turnSwitch).toHaveAttribute("aria-checked", "true");
  expect(
    await turnSwitch.evaluate((el) => {
      const knob = el.querySelector("i");
      return knob ? getComputedStyle(knob, "::before").transform : "none";
    }),
  ).not.toBe("none");
  await table.start();
  await expect(page.getByTestId("confirm.turn")).toHaveCount(0);

  const onPuzzle = await table.puzzle();
  expect(onPuzzle.spin).toBe(true);
  expect(new Set(onPuzzle.pieces.map((p) => p.q)).size).toBeGreaterThan(1);
  for (const p of await table.pieces()) {
    expect(p.rot).toBe(onPuzzle.pieces[p.id].q * 90);
  }

  const hint = page.getByTestId("play.turn-hint");
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText("Tap a piece to turn it");
  const hintClear = await page.evaluate(() => {
    const tip = document.querySelector("[data-testid='play.turn-hint']")?.getBoundingClientRect();
    if (!tip) return false;
    const inside =
      tip.left >= 0 && tip.top >= 0 && tip.right <= innerWidth && tip.bottom <= innerHeight;
    const clear = Array.from(document.querySelectorAll("#ui button")).every((b) => {
      const r = b.getBoundingClientRect();
      return (
        r.right <= tip.left || r.left >= tip.right || r.bottom <= tip.top || r.top >= tip.bottom
      );
    });
    return inside && clear;
  });
  expect(hintClear).toBe(true);

  // Dismisses immediately on first turn and never reappears after reload or on a new spin puzzle.
  const target = await table.next();
  await turnOnce(table, target.id);
  await expect(hint).toHaveCount(0);
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("passalong.prefs") ?? "{}").spinSeen),
  ).toBe(true);
  await page.reload();
  await expect(page.getByTestId("play.left")).toBeVisible();
  await expect(hint).toHaveCount(0);

  await table.click("play.home");
  await table.click("home.lang");
  await table.upload();
  await expect(turnSwitch).toHaveAttribute("aria-checked", "false");
  await table.click("confirm.turn");
  await table.start();
  await expect(hint).toHaveCount(0);

  // When spinSeen is false (first-time Chinese player), fitting an already-upright piece also dismisses the hint.
  await page.evaluate(() => {
    const prefs = JSON.parse(localStorage.getItem("passalong.prefs") ?? "{}");
    prefs.spinSeen = false;
    localStorage.setItem("passalong.prefs", JSON.stringify(prefs));
  });
  await page.reload();
  await expect(hint).toHaveText("轻点碎片可以旋转");
  const saved = await table.puzzle();
  const uprightId = saved.pieces.findIndex((p) => !p.seated && p.q === 0);
  expect(uprightId).toBeGreaterThanOrEqual(0);
  const ready = await bringIntoView(table, uprightId);
  await table.drag(ready);
  await expect.poll(async () => (await table.puzzle()).pieces[uprightId].seated).toBe(true);
  await expect(hint).toHaveCount(0);
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("passalong.prefs") ?? "{}").spinSeen),
  ).toBe(true);
});

test("spin counts a quick tap even when the page is too busy to handle it in time", async ({
  page,
  table,
}) => {
  await table.upload();
  await table.click("confirm.turn");
  await table.start();
  const piece = await bringIntoView(table, (await table.next()).id);
  await page.evaluate(() =>
    window.addEventListener(
      "pointerdown",
      () => {
        const end = performance.now() + 400;
        while (performance.now() < end);
      },
      { once: true },
    ),
  );
  await table.tapPiece(piece);
  await expect
    .poll(async () => (await table.pieces())[piece.id].rot, { timeout: 3000 })
    .toBe((piece.rot + 90) % 360);
});

test("spin gestures turn on rail, table, and in hand, save immediately, and ignore rail scroll or seated pieces", async ({
  context,
  page,
  table,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await table.upload();
  await table.click("confirm.turn");
  await table.start();

  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };

  if (table.touch) {
    // 1. Sliding the rail (> 6px) must never rotate any piece.
    const beforeQs = (await table.puzzle()).pieces.map((p) => p.q);
    const railPiece = await table.next();
    expect(railPiece.state).toBe("rail");
    await table.hold(railPiece);
    for (let k = 1; k <= 5; k++) {
      await table.move(
        table.short
          ? { x: railPiece.x, y: railPiece.y - k * 14 }
          : { x: railPiece.x - k * 14, y: railPiece.y },
      );
      await page.waitForTimeout(12);
    }
    await table.release();
    await page.waitForTimeout(350);
    expect((await table.puzzle()).pieces.map((p) => p.q)).toEqual(beforeQs);

    // 2. Pressing down to stop an actively sliding rail must not count as a tap.
    const flickStart = table.short ? { x: width - 70, y: 80 } : { x: 80, y: height - 70 };
    await table.touches("touchStart", [{ ...flickStart, id: 1 }]);
    for (let k = 1; k <= 5; k++) {
      const pt = table.short
        ? { x: flickStart.x, y: flickStart.y + k * 42, id: 1 }
        : { x: flickStart.x + k * 42, y: flickStart.y, id: 1 };
      await table.touches("touchMove", [pt]);
      await page.waitForTimeout(10);
    }
    await table.touches("touchEnd", []);
    // Immediately tap a visible rail piece while momentum is still rolling.
    const rollingHit = (await table.pieces()).find(
      (p) => p.state === "rail" && p.x > 30 && p.x < width - 30 && p.y > 30 && p.y < height - 30,
    );
    if (!rollingHit) throw new Error("No visible rail piece during flick");
    await table.tapPiece(rollingHit);
    await page.waitForTimeout(350);
    expect((await table.puzzle()).pieces.map((p) => p.q)).toEqual(beforeQs);

    // 3. Long-pressing (> 260ms, < 6px) in the rail does not rotate.
    const stationary = await table.next();
    await table.touches("touchStart", [{ x: stationary.x, y: stationary.y, id: 1 }]);
    await page.waitForTimeout(300);
    await table.touches("touchEnd", []);
    await page.waitForTimeout(80);
    expect((await table.puzzle()).pieces[stationary.id].q).toBe(beforeQs[stationary.id]);

    // 4. Tapping a stationary rail piece turns it +90° clockwise and stays on rail.
    const turnedRail = await turnOnce(table, stationary.id);
    expect(turnedRail.state).toBe("rail");
    expect(turnedRail.rot).toBe((stationary.rot + 90) % 360);
    expect((await table.puzzle()).pieces[stationary.id]).toMatchObject({
      q: (beforeQs[stationary.id] + 1) % 4,
      onRail: true,
    });

    // 5. Tapping a loose piece on the open table turns it +90° clockwise.
    const all = await table.pieces();
    const trayMid = {
      x: (all[0].home.x + all[23].home.x) / 2,
      y: (all[0].home.y + all[23].home.y) / 2,
    };
    const pullId = stationary.id === 0 ? 5 : 0;
    const onTableBefore = await dropTo(table, pullId, trayMid);
    await expect(page.getByTestId(`play.piece-${pullId}`)).toHaveAttribute("data-state", "loose");
    const onTableAfter = await turnOnce(table, pullId);
    expect(onTableAfter.rot).toBe((onTableBefore.rot + 90) % 360);
    expect(
      Math.hypot(onTableAfter.x - onTableBefore.x, onTableAfter.y - onTableBefore.y),
    ).toBeLessThan(1.5);

    // 6. Second-finger tap while dragging turns around the grabbed point, saves immediately, and stays held after lifting second finger.
    const grabOffset = { x: 7, y: 5 };
    const grabAt = {
      x: Math.round(onTableAfter.x + grabOffset.x),
      y: Math.round(onTableAfter.y + grabOffset.y),
    };
    const holdAt = { x: Math.round(trayMid.x + 26), y: Math.round(trayMid.y - 18) };
    const q0 = (await table.puzzle()).pieces[pullId].q;
    await table.touches("touchStart", [{ ...grabAt, id: 1 }]);
    for (let k = 1; k <= 4; k++) {
      await table.touches("touchMove", [
        {
          x: Math.round(grabAt.x + ((holdAt.x - grabAt.x) * k) / 4),
          y: Math.round(grabAt.y + ((holdAt.y - grabAt.y) * k) / 4),
          id: 1,
        },
      ]);
    }
    const secondFinger = { x: Math.round(holdAt.x - 50), y: Math.round(holdAt.y + 30), id: 2 };
    await table.touches("touchStart", [{ ...holdAt, id: 1 }, secondFinger]);
    await expect.poll(async () => (await table.puzzle()).pieces[pullId].q).toBe((q0 + 1) % 4);
    await expect.poll(async () => (await table.pieces())[pullId].rot).toBe(((q0 + 1) % 4) * 90);
    const midHeld = (await table.pieces())[pullId];
    // Rotating +90° clockwise maps local screen vector (dx, dy) -> (-dy, dx).
    const dx0 = grabAt.x - onTableAfter.x,
      dy0 = grabAt.y - onTableAfter.y;
    expect(Math.hypot(midHeld.x - dy0 - holdAt.x, midHeld.y + dx0 - holdAt.y)).toBeLessThan(1.5);

    // Lift ONLY the second finger: piece must remain held by finger 1 and follow it.
    await table.touches("touchEnd", [secondFinger]);
    const movedHold = { x: holdAt.x - 24, y: holdAt.y + 16 };
    await table.touches("touchMove", [{ ...movedHold, id: 1 }]);
    await expect
      .poll(async () => {
        const cur = (await table.pieces())[pullId];
        return Math.hypot(cur.x - dy0 - movedHold.x, cur.y + dx0 - movedHold.y);
      })
      .toBeLessThan(1.5);

    // Tap second finger once more, lift second finger, then release first finger.
    const thirdFinger = { x: movedHold.x + 48, y: movedHold.y - 20, id: 3 };
    await table.touches("touchStart", [{ ...movedHold, id: 1 }, thirdFinger]);
    await expect.poll(async () => (await table.puzzle()).pieces[pullId].q).toBe((q0 + 2) % 4);
    await table.touches("touchEnd", [thirdFinger]);
    await table.touches("touchEnd", []);
    await expect.poll(async () => (await table.pieces())[pullId].rot).toBe(((q0 + 2) % 4) * 90);

    // 7. Two fingers when NOT holding a piece still pinch-zooms the board.
    const pinchCenter = { x: Math.round(trayMid.x - 40), y: Math.round(trayMid.y - 30) };
    await table.touches("touchStart", [
      { x: pinchCenter.x - 24, y: pinchCenter.y, id: 1 },
      { x: pinchCenter.x + 24, y: pinchCenter.y, id: 2 },
    ]);
    for (let d = 36; d <= 96; d += 15) {
      await table.touches("touchMove", [
        { x: pinchCenter.x - d, y: pinchCenter.y, id: 1 },
        { x: pinchCenter.x + d, y: pinchCenter.y, id: 2 },
      ]);
    }
    await table.touches("touchEnd", []);
    await expect(page.getByTestId("play.fit")).toBeVisible();
    await table.click("play.fit");
    await expect(page.getByTestId("play.fit")).toHaveCount(0);
  } else {
    // Mouse: left click, right click, hold + R, and hold + right click.
    const piece = await table.next();
    const q0 = (await table.puzzle()).pieces[piece.id].q;

    const afterLeft = await turnOnce(table, piece.id, "left");
    expect(afterLeft.rot).toBe(((q0 + 1) % 4) * 90);
    expect(Math.hypot(afterLeft.x - piece.x, afterLeft.y - piece.y)).toBeLessThan(1);
    expect((await table.puzzle()).pieces[piece.id].q).toBe((q0 + 1) % 4);

    const afterRight = await turnOnce(table, piece.id, "right");
    expect(afterRight.rot).toBe(((q0 + 2) % 4) * 90);
    expect(Math.hypot(afterRight.x - piece.x, afterRight.y - piece.y)).toBeLessThan(1);
    expect((await table.puzzle()).pieces[piece.id].q).toBe((q0 + 2) % 4);

    // Hold left button, drag to open tray center, press R, then press right button while still holding.
    const all = await table.pieces();
    const trayMid = {
      x: Math.round((all[0].home.x + all[23].home.x) / 2),
      y: Math.round((all[0].home.y + all[23].home.y) / 2),
    };
    const grabAt = { x: Math.round(afterRight.x + 8), y: Math.round(afterRight.y + 6) };
    const dx0 = grabAt.x - afterRight.x,
      dy0 = grabAt.y - afterRight.y;
    await page.mouse.move(grabAt.x, grabAt.y);
    await page.mouse.down();
    await page.mouse.move(trayMid.x, trayMid.y, { steps: 5 });

    await page.keyboard.press("r");
    await expect.poll(async () => (await table.puzzle()).pieces[piece.id].q).toBe((q0 + 3) % 4);
    await expect
      .poll(async () => {
        const held = (await table.pieces())[piece.id];
        return Math.hypot(held.x - dy0 - trayMid.x, held.y + dx0 - trayMid.y);
      })
      .toBeLessThan(1.5);

    await page.mouse.down({ button: "right" });
    await page.mouse.up({ button: "right" });
    await expect.poll(async () => (await table.puzzle()).pieces[piece.id].q).toBe(q0);
    // Rotated 180° from grab: (dx0, dy0) -> (-dx0, -dy0). Still held when moving mouse without pressing down!
    const nextSpot = { x: trayMid.x + 32, y: trayMid.y - 22 };
    await page.mouse.move(nextSpot.x, nextSpot.y, { steps: 4 });
    await expect
      .poll(async () => {
        const held = (await table.pieces())[piece.id];
        return Math.hypot(held.x - dx0 - nextSpot.x, held.y - dy0 - nextSpot.y);
      })
      .toBeLessThan(1.5);
    await page.mouse.up();
    await expect.poll(async () => (await table.pieces())[piece.id].rot).toBe(q0 * 90);
  }

  // Seated piece never turns again.
  const seatCandidate = await table.next();
  await seatPiece(table, seatCandidate.id);
  const placed = (await table.pieces())[seatCandidate.id];
  await table.tapPiece(placed, "left");
  if (!table.touch) await table.tapPiece(placed, "right");
  await page.waitForTimeout(100);
  expect((await table.puzzle()).pieces[seatCandidate.id]).toMatchObject({
    seated: true,
    q: 0,
    x: 0,
    y: 0,
  });
  await expect(page.getByTestId(`play.piece-${seatCandidate.id}`)).toHaveAttribute("data-rot", "0");

  // Reload invariance + immediate persistence on close right after turning (no poll before close).
  const snapshot = await table.puzzle();
  await page.reload();
  await expect(page.getByTestId("play.left")).toBeVisible();
  expect(await table.puzzle()).toEqual(snapshot);

  const quick = await table.next();
  const quickBeforeQ = (await table.puzzle()).pieces[quick.id].q;
  const url = page.url();
  await table.tapPiece(quick);
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(url);
  await expect(reopened.getByTestId("play.left")).toBeVisible();
  const reopenedTable = new Table(reopened);
  expect((await reopenedTable.puzzle()).pieces[quick.id].q).toBe((quickBeforeQ + 1) % 4);
  await expect(reopened.getByTestId(`play.piece-${quick.id}`)).toHaveAttribute(
    "data-rot",
    String(((quickBeforeQ + 1) % 4) * 90),
  );
  await reopened.close();
});

test("spin rules require matching orientation to join or seat, rotate groups rigidly, and dim wrong-way last hole", async ({
  page,
  table,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await table.upload();
  await table.click("confirm.turn");
  await table.start();

  const initial = await table.puzzle();
  const cols = initial.cols;
  const pieces0 = await table.pieces();
  const cell = pieces0[1].home.x - pieces0[0].home.x;

  // 1. Wrong orientation at exact home spot & near-miss zone: plain drop (no snap, no near catch).
  const p0 = await bringIntoView(table, 0);
  if (p0.rot === 0) await turnOnce(table, 0);
  const turned0 = await bringIntoView(table, 0);
  expect(turned0.rot).not.toBe(0);

  await dropTo(table, 0, { x: turned0.home.x + cell * 0.18, y: turned0.home.y });
  await expect(page.locator("#stage")).toHaveAttribute("data-fit", "drop");
  expect((await table.puzzle()).pieces[0].seated).toBe(false);

  await dropTo(table, 0, { x: turned0.home.x + 1, y: turned0.home.y - 1 });
  await expect(page.locator("#stage")).toHaveAttribute("data-fit", "drop");
  expect((await table.puzzle()).pieces[0].seated).toBe(false);
  expect((await table.puzzle()).log).toEqual([]);

  // 2. Turning upright while lying within tolerance of home directly snaps into the tray.
  for (let step = 0; step < 4; step++) {
    const cur = (await table.pieces())[0];
    if (cur.state === "placed") break;
    const willSeat = cur.rot === 270;
    await turnOnce(table, 0);
    await expect(page.locator("#stage")).toHaveAttribute("data-fit", willSeat ? "snap" : "turn");
    expect((await table.puzzle()).pieces[0].seated).toBe(willSeat);
  }
  expect((await table.puzzle()).pieces[0]).toMatchObject({ seated: true, q: 0, x: 0, y: 0 });
  expect((await table.puzzle()).log).toEqual([{ piece: 0, by: "p0" }]);

  // 3. Loose pair: mismatched orientations do not join; matching orientations join; group rotates rigidly as one.
  // Use adjacent horizontal pieces (cols + 1) and (cols + 2), far from piece 0 and away from tray edges.
  const aId = cols + 1,
    bId = cols + 2;
  const trayTarget: Point = {
    x: (pieces0[0].home.x + pieces0[23].home.x) / 2 - cell * 0.4,
    y: (pieces0[0].home.y + pieces0[23].home.y) / 2 + cell * 0.3,
  };
  await upright(table, aId);
  await dropTo(table, aId, trayTarget);
  await turnOnce(table, aId); // aId is now at rot=90 (q=1) on the table
  const a90 = (await table.pieces())[aId];
  expect(a90.rot).toBe(90);

  // At q=1 (+90° clockwise), vector (hx_b - hx_a, hy_b - hy_a) rotates to (-(hy_b - hy_a), hx_b - hx_a).
  const homeDx = pieces0[bId].home.x - pieces0[aId].home.x;
  const homeDy = pieces0[bId].home.y - pieces0[aId].home.y;
  const joinSpot = { x: a90.x - homeDy, y: a90.y + homeDx };

  await upright(table, bId); // bId has rot=0 (q=0 != aId's q=1)
  await dropTo(table, bId, joinSpot);
  await expect(page.locator("#stage")).toHaveAttribute("data-fit", "drop");
  let saved = await table.puzzle();
  expect(saved.pieces[bId].group).not.toBe(saved.pieces[aId].group);

  // Turning bId in place from q=0 to q=1 matches aId's orientation and snaps them together!
  await turnOnce(table, bId);
  await expect(page.locator("#stage")).toHaveAttribute("data-fit", "snap");
  saved = await table.puzzle();
  expect(saved.pieces[aId].group).toBe(saved.pieces[bId].group);
  expect(saved.pieces[aId].q).toBe(1);
  expect(saved.pieces[bId].q).toBe(1);
  await expect(page.getByTestId(`play.piece-${aId}`)).toHaveAttribute("data-state", "joined");
  await expect(page.getByTestId(`play.piece-${bId}`)).toHaveAttribute("data-state", "joined");

  // Rotating one member turns the entire joined group +90° clockwise rigidly.
  const pairBefore = await table.pieces();
  const vecBefore = {
    x: pairBefore[bId].x - pairBefore[aId].x,
    y: pairBefore[bId].y - pairBefore[aId].y,
  };
  await turnOnce(table, aId);
  const pairAfter = await table.pieces();
  expect(pairAfter[aId].rot).toBe(180);
  expect(pairAfter[bId].rot).toBe(180);
  expect(
    Math.hypot(
      pairAfter[bId].x - pairAfter[aId].x - -vecBefore.y,
      pairAfter[bId].y - pairAfter[aId].y - vecBefore.x,
    ),
  ).toBeLessThan(1.5);
  const savedPair = await table.puzzle();
  expect(savedPair.pieces[aId].q).toBe(2);
  expect(savedPair.pieces[bId].q).toBe(2);

  await page.reload();
  await expect(page.getByTestId(`play.piece-${aId}`)).toHaveAttribute("data-rot", "180");
  await expect(page.getByTestId(`play.piece-${bId}`)).toHaveAttribute("data-rot", "180");
  expect(await table.puzzle()).toEqual(savedPair);

  // 4. Last piece hole glow: does not brighten on approach when wrong orientation, brightens when upright.
  // Seat 22 more pieces so only 1 loose piece remains (choose a piece with space to its right/left).
  const lastId = cols * 2 + 2;
  // First seat the joined pair (turn twice from 180 -> 0, then drag to home).
  await seatPiece(table, aId);

  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  for (let step = 0; step < 24; step++) {
    const current = await table.puzzle();
    const unseated = current.pieces
      .map((p, i) => (i !== lastId && !p.seated ? i : -1))
      .filter((i) => i >= 0);
    if (!unseated.length) break;
    const mirrorPieces = await table.pieces();
    const visible = unseated.find((i) => {
      const p = mirrorPieces[i];
      return p.x > 34 && p.x < width - 34 && p.y > 34 && p.y < height - 34;
    });
    await seatPiece(table, visible ?? unseated[0]);
  }
  await expect(page.getByTestId("play.left")).toHaveText("Last piece");

  // Place the last piece out on the open table away from its hole, with wrong orientation (q = 1).
  const currentPieces = await table.pieces();
  const currentCell = currentPieces[1].home.x - currentPieces[0].home.x;
  const lastHome = currentPieces[lastId].home;
  await upright(table, lastId);
  const farSpot = {
    x: lastHome.x - currentCell * 2.1,
    y: lastHome.y,
  };
  await dropTo(table, lastId, farSpot);
  await turnOnce(table, lastId); // q = 1 (rot = 90)
  expect((await table.puzzle()).pieces[lastId].q).toBe(1);

  const holeLuminance = async (hole: Point) =>
    page.evaluate(async ({ x, y }) => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const cv = document.getElementById("cv") as HTMLCanvasElement;
      const rect = cv.getBoundingClientRect();
      const px = Math.round(((x - rect.left) / rect.width) * cv.width);
      const py = Math.round(((y - rect.top) / rect.height) * cv.height);
      const data = cv.getContext("2d")?.getImageData(px, py, 1, 1).data;
      return data ? data[0] + data[1] + data[2] : 0;
    }, hole);

  const lastWrong = (await table.pieces())[lastId];
  const nearSpot = { x: lastHome.x + currentCell * 1.25, y: lastHome.y };
  const distantSpot = { x: lastHome.x - currentCell * 2.2, y: lastHome.y };

  await table.hold(lastWrong);
  await table.move(distantSpot);
  const wrongFarLum = await holeLuminance(lastHome);
  await table.move(nearSpot);
  const wrongNearLum = await holeLuminance(lastHome);
  await table.release();
  await expect
    .poll(async () =>
      Math.hypot(
        (await table.pieces())[lastId].x - nearSpot.x,
        (await table.pieces())[lastId].y - nearSpot.y,
      ),
    )
    .toBeLessThan(2.5);
  expect(Math.abs(wrongNearLum - wrongFarLum)).toBeLessThan(6);

  // Now turn the last piece upright (q = 0) and approach the same nearSpot: hole glow brightens!
  await upright(table, lastId);
  const lastRight = (await table.pieces())[lastId];
  expect(lastRight.rot).toBe(0);
  await table.hold(lastRight);
  await table.move(distantSpot);
  const rightFarLum = await holeLuminance(lastHome);
  await table.move(nearSpot);
  const rightNearLum = await holeLuminance(lastHome);
  await table.release();
  expect(rightNearLum - rightFarLum).toBeGreaterThan(40);
});

test("spin full puzzle plays from confirm switch to reveal and recap", async ({
  page,
  table,
}, info) => {
  const shot = async (name: string) =>
    page.screenshot({ path: `${output}/spin-${info.project.name}-${name}.png`, scale: "css" });

  await table.upload();
  await expect(page.getByTestId("confirm.turn")).toHaveAttribute("aria-checked", "false");
  await table.click("confirm.turn");
  await expect(page.getByTestId("confirm.turn")).toHaveAttribute("aria-checked", "true");
  await page.waitForTimeout(250);
  await shot("confirm");

  await table.start();
  await shot("start");
  const startPuzzle = await table.puzzle();
  expect(startPuzzle.spin).toBe(true);

  const ids: number[] = [];
  for (let i = 0; i < 24; i++) {
    const candidate = await table.next();
    await seatPiece(table, candidate.id, true);
    ids.push(candidate.id);
    if (i === 11) await shot("half");
    if (i === 22) await expect(page.getByTestId("play.left")).toHaveText("Last piece");
  }

  await expect(page.getByTestId("recap.new")).toBeVisible();
  await expect(page.locator("h1")).toHaveText("24 pieces, one pair of hands.");
  const finished = await table.puzzle();
  expect(finished.spin).toBe(true);
  expect(finished.status).toBe("done");
  expect(finished.log).toEqual(ids.map((piece) => ({ piece, by: "p0" })));
  for (const piece of finished.pieces) {
    expect(piece).toMatchObject({ x: 0, y: 0, q: 0, seated: true, onRail: false });
  }
  await shot("recap");
});
