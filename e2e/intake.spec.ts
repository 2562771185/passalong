import { expect } from "@playwright/test";
import piexif from "piexifjs";
import { photo } from "./photos";
import { test } from "./table";

test("intake removes GPS and EXIF, downsizes a 6000 × 4000 JPEG and honors orientation", async ({
  page,
  table,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const large = photo(6000, 4000);
  expect(
    piexif.load(large.buffer.toString("binary")).GPS?.[piexif.GPSIFD.GPSLatitude],
  ).toBeDefined();
  await table.upload(large);
  await table.start();
  async function inspect() {
    return page.evaluate(async () => {
      const record = await new Promise<{
        bytes: ArrayBuffer;
        width: number;
        height: number;
        type: string;
      }>((resolve) => {
        const request = indexedDB.open("passalong");
        request.onsuccess = () => {
          const db = request.result;
          const get = db.transaction("photos").objectStore("photos").get(location.hash.slice(1));
          get.onsuccess = () => resolve(get.result);
          db.close();
        };
      });
      const bytes = new Uint8Array(record.bytes);
      const image = await createImageBitmap(new Blob([bytes], { type: record.type }));
      const canvas = document.createElement("canvas");
      canvas.width = 8;
      canvas.height = 8;
      const c = canvas.getContext("2d");
      if (!c) throw new Error("No context");
      c.drawImage(image, 0, 0, 8, 8);
      const redMinusBlue = (y: number) => {
        const data = c.getImageData(4, y, 1, 1).data;
        return data[0] - data[2];
      };
      return {
        isBuffer: record.bytes instanceof ArrayBuffer,
        stored: [record.width, record.height],
        decoded: [image.width, image.height],
        type: record.type,
        magic: [bytes[0], bytes[1]],
        exif: new TextDecoder("latin1").decode(bytes).includes("Exif\0\0"),
        top: redMinusBlue(1),
        bottom: redMinusBlue(6),
      };
    });
  }
  expect(await inspect()).toMatchObject({
    isBuffer: true,
    stored: [4096, 2731],
    decoded: [4096, 2731],
    type: "image/jpeg",
    magic: [255, 216],
    exif: false,
  });
  await table.click("play.home");
  await expect(page.getByTestId("home.choose")).toBeVisible();
  await table.upload(photo(1200, 800, 6));
  await table.start();
  const turned = await inspect();
  expect(turned).toMatchObject({ stored: [800, 1200], decoded: [800, 1200], exif: false });
  expect(turned.top).toBeGreaterThan(150);
  expect(turned.bottom).toBeLessThan(-150);
});
test("intake cancellation, corrupt and oversized files, and low resolution warning", async ({
  table,
  page,
}) => {
  const input = page.getByTestId("home.file");
  // Hold the reading window open while the button settles on slower devices.
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 10000);
  await input.setInputFiles(photo(800, 1200));
  await table.click("reading.cancel");
  await expect(page.getByTestId("home.choose")).toBeVisible();
  await page.clock.fastForward(1000);
  await page.clock.resume();
  await expect(page.getByTestId("home.choose")).toBeVisible();
  await input.setInputFiles({
    name: "broken.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("invalid"),
  });
  await expect(page.getByTestId("error.title")).toHaveAttribute("data-state", "type");
  await input.evaluate((node) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array(40 * 1048576 + 1)], "big.jpg", { type: "image/jpeg" }),
    );
    const file = node as HTMLInputElement;
    file.files = transfer.files;
    file.dispatchEvent(new Event("change"));
  });
  await expect(page.getByTestId("error.title")).toHaveAttribute("data-state", "big");
  await table.upload(photo(480, 640));
  await expect(page.getByTestId("confirm.low-res")).toContainText("480 × 640");
});
test("intake keeps wide-gamut colors instead of clipping them to sRGB", async ({ page, table }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const wide = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 800;
    const c = canvas.getContext("2d", { colorSpace: "display-p3" });
    if (!c) throw new Error("No context");
    c.fillStyle = "color(display-p3 1 0 0)";
    c.fillRect(0, 0, 1200, 800);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 1),
    );
    return Array.from(new Uint8Array(await (blob as Blob).arrayBuffer()));
  });
  await table.upload({ name: "p3.jpg", mimeType: "image/jpeg", buffer: Buffer.from(wide) });
  await table.start();
  const [r, g, b] = await page.evaluate(async () => {
    const record = await new Promise<{ bytes: ArrayBuffer; type: string }>((resolve) => {
      const request = indexedDB.open("passalong");
      request.onsuccess = () => {
        const db = request.result;
        const get = db.transaction("photos").objectStore("photos").get(location.hash.slice(1));
        get.onsuccess = () => resolve(get.result);
        db.close();
      };
    });
    const image = await createImageBitmap(new Blob([record.bytes], { type: record.type }));
    const c = document.createElement("canvas").getContext("2d", { colorSpace: "display-p3" });
    if (!c) throw new Error("No context");
    c.drawImage(image, 0, 0);
    return Array.from(c.getImageData(20, 20, 1, 1).data);
  });
  // The same red clipped to sRGB reads about 234, 51, 35 here.
  expect(r).toBeGreaterThan(248);
  expect(g).toBeLessThan(15);
  expect(b).toBeLessThan(15);
});
