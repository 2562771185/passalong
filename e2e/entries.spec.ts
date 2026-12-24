import { expect } from "@playwright/test";
import { test } from "./table";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("sample photos, language, counts, sound, easy fit, peek and zoom", async ({ page, table }) => {
  await table.click("home.lang");
  await expect(page.getByTestId("home.choose")).toHaveText("选一张照片");
  await table.click("home.sound");
  await table.click("home.sample-hill");
  await table.click("confirm.count-48");
  await expect(page.getByTestId("confirm.count-48")).toHaveAttribute("aria-checked", "true");
  await table.click("confirm.count-96");
  await table.click("confirm.break");
  await expect(page.getByTestId("play.left")).toHaveText("还剩 96 块");
  await expect(page.locator("#mirror i")).toHaveCount(96);
  expect((await table.puzzle()).pieces).toHaveLength(96);
  await table.click("play.easy");
  await table.click("play.photo");
  await expect(page.getByTestId("play.photo")).toHaveAttribute("aria-pressed", "true");
  await table.click("play.photo");
  if (!table.touch) await table.click("play.zoom-in");
  if (await page.getByTestId("play.fit").count()) await table.click("play.fit");
  await expect(page.getByTestId("play.fit")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("play.sound")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("play.easy")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("play.left")).toHaveText("还剩 96 块");
  await table.click("play.home");
  await expect(page.getByTestId("home.continue")).toBeVisible();
  await table.click("home.continue");
  await expect(page.getByTestId("play.left")).toHaveText("还剩 96 块");
});

test("failed photo write leaves no partial puzzle and retry saves the current board", async ({
  page,
  table,
}) => {
  await table.upload();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (record, key) {
      if (this.name === "photos") {
        IDBObjectStore.prototype.put = put;
        throw new DOMException("Full", "QuotaExceededError");
      }
      return put.call(this, record, key);
    };
  });
  await table.start();
  await expect(page.getByTestId("play.save-error")).toBeVisible();
  expect(await table.puzzle()).toBeUndefined();
  await table.click("play.save-retry");
  await expect(page.getByTestId("play.save-error")).toHaveCount(0);
  expect((await table.puzzle()).pieces).toHaveLength(24);
  await page.reload();
  await expect(page.getByTestId("play.left")).toBeVisible();
});

test("unrecognized data, missing photo and unknown hash do not remove any record", async ({
  page,
  table,
}) => {
  await table.upload();
  await table.start();
  const original = await table.puzzle();
  await page.evaluate(
    (p) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open("passalong");
        request.onsuccess = () => {
          const db = request.result,
            tx = db.transaction("puzzles", "readwrite");
          tx.objectStore("puzzles").put({ ...p, id: "future", v: 2 }, "future");
          tx.objectStore("puzzles").put({ ...p, id: "missing" }, "missing");
          tx.oncomplete = () => resolve();
          db.close();
        };
      }),
    original,
  );
  await page.goto("/#future");
  await expect(page.getByTestId("error.title")).toHaveAttribute("data-state", "invalid");
  expect((await table.puzzle()).v).toBe(2);
  await page.goto("/#missing");
  await expect(page.getByTestId("error.title")).toHaveAttribute("data-state", "gone");
  expect((await table.puzzle()).id).toBe("missing");
  await page.goto("/#absent");
  await expect(page.locator("h1")).toHaveText("This puzzle is gone.");
  await page.goto(`/#${original.id}`);
  await expect(page.getByTestId("play.left")).toBeVisible();
  expect(await table.puzzle()).toEqual(original);
});

test("small screen actions remain accessible on a 375 × 551 phone", async ({ page, table }) => {
  await page.setViewportSize({ width: 375, height: 551 });
  await expect(page.locator("#stage")).toHaveClass(/tight/);
  const check = async () => {
    const outside = await page.locator("#ui button").evaluateAll((buttons) =>
      buttons.flatMap((button) => {
        const r = button.getBoundingClientRect();
        return r.left < 0 ||
          r.top < 0 ||
          r.right > innerWidth ||
          r.bottom > innerHeight ||
          r.height < 44
          ? [button.getAttribute("data-testid")]
          : [];
      }),
    );
    expect(outside).toEqual([]);
  };
  await check();
  await table.click("home.sample-arch");
  await expect(page.getByTestId("confirm.break")).toBeVisible();
  await check();
  await table.start();
  await check();
});

test("home accepts an image dropped anywhere on the table", async ({ page, table }) => {
  const transfer = await page.evaluateHandle(async () => {
    const data = new DataTransfer();
    const image = await (await fetch("/samples/arch.jpg")).blob();
    data.items.add(new File([image], "square.jpg", { type: image.type }));
    return data;
  });
  await page.locator("#cv").dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.getByTestId("confirm.break")).toBeVisible();
  await table.start();
  expect((await table.puzzle()).pieces).toHaveLength(24);
});
test("choosing a photo works on a plain http address", async ({ page, table }) => {
  // crypto.randomUUID only exists on https and localhost.
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined });
  });
  await page.reload();
  await table.upload();
  await table.start();
  await expect(page.getByTestId("play.left")).toBeVisible();
});
