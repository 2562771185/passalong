import { test as base, type CDPSession, expect, type Page } from "@playwright/test";
import type { Point } from "../src/core/geometry";
import type { Puzzle } from "../src/game/model";
import { photo } from "./photos";

export const output = process.env.PASSALONG_OUTPUT ?? "test-results/shots";
export const test = base.extend<{ table: Table }>({
  table: async ({ page, baseURL, hasTouch }, use) => {
    const issues: string[] = [];
    const context = page.context();
    context.on("weberror", (event) => issues.push(String(event.error())));
    context.on("console", (message) => {
      if (message.type() === "error") issues.push(message.text());
    });
    context.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin !== baseURL && !["data:", "blob:"].includes(url.protocol))
        issues.push(url.href);
    });
    const cdp = hasTouch ? await context.newCDPSession(page) : undefined;
    await page.goto("/");
    await expect(page.getByTestId("home.choose")).toBeVisible();
    await use(new Table(page, cdp));
    expect(issues).toEqual([]);
  },
});
export type VisiblePiece = Point & {
  id: number;
  home: Point;
  size: number;
  state: string;
  angle: number;
  rot: number;
};
export class Table {
  constructor(
    readonly page: Page,
    private cdp?: CDPSession,
  ) {}
  get short() {
    return this.page.viewportSize()?.height === 390;
  }
  get touch() {
    return !!this.cdp;
  }
  async click(id: string) {
    const el = this.page.getByTestId(id);
    if (this.cdp) await el.tap();
    else await el.click();
  }
  async upload(file = photo()) {
    await this.page.getByTestId("home.file").setInputFiles(file);
    await expect(this.page.getByTestId("confirm.break")).toBeVisible();
  }
  async start() {
    await this.click("confirm.break");
    await expect(this.page.getByTestId("play.left")).toBeVisible();
    await expect(this.page.locator("#mirror i")).toHaveCount(24);
  }
  async puzzle() {
    return this.page.evaluate(
      () =>
        new Promise<Puzzle>((resolve, reject) => {
          const request = indexedDB.open("passalong");
          request.onsuccess = () => {
            const db = request.result;
            const get = db
              .transaction("puzzles")
              .objectStore("puzzles")
              .get(location.hash.slice(1));
            get.onsuccess = () => resolve(get.result);
            get.onerror = () => reject(get.error);
            db.close();
          };
        }),
    );
  }
  async pieces() {
    return this.page.locator("#mirror i").evaluateAll((elements) =>
      elements.map((node) => {
        const el = node as HTMLElement,
          d = el.dataset;
        const [x, y] = String(d.home).split(",").map(Number);
        return {
          id: Number(d.testid?.split("-")[1]),
          home: { x, y },
          size: Number(d.size),
          state: String(d.state),
          x: parseFloat(el.style.left),
          y: parseFloat(el.style.top),
          angle: Number(d.angle),
          rot: Number(d.rot),
        };
      }),
    );
  }
  // Aim only once the table is drawn and nothing is moving; a slow machine may still be animating.
  async settled() {
    let last = "";
    await expect
      .poll(
        async () => {
          const pieces = await this.pieces();
          const now = JSON.stringify(pieces.map(({ x, y }) => [x, y]));
          const still = pieces.length > 0 && now === last;
          last = now;
          return still;
        },
        { intervals: [60], timeout: 10000 },
      )
      .toBe(true);
    return this.pieces();
  }
  async next() {
    const { width, height } = this.page.viewportSize() ?? { width: 0, height: 0 };
    const saved = await this.puzzle();
    const pieces = await this.settled();
    const piece = pieces.find(
      (p) =>
        !saved.pieces[p.id].seated &&
        p.state !== "placed" &&
        p.x > 18 &&
        p.x < width - 18 &&
        p.y > 18 &&
        p.y < height - 18,
    );
    if (!piece) throw new Error(`No loose pieces in view: ${JSON.stringify(pieces)}`);
    return piece;
  }
  private async pointer(type: "touchStart" | "touchMove" | "touchEnd", p: Point) {
    if (this.cdp) {
      await this.cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: p.x, y: p.y, id: 1 }],
      });
    } else if (type === "touchEnd") await this.page.mouse.up();
    else {
      await this.page.mouse.move(p.x, p.y);
      if (type === "touchStart") await this.page.mouse.down();
    }
  }
  async hold(p: Point) {
    await this.pointer("touchStart", p);
  }
  async move(p: Point) {
    await this.pointer("touchMove", p);
  }
  async release() {
    await this.pointer("touchEnd", { x: 0, y: 0 });
  }
  async touches(
    type: "touchStart" | "touchMove" | "touchEnd",
    touchPoints: (Point & { id: number })[],
  ) {
    if (!this.cdp) throw new Error("Touch session unavailable");
    await this.cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  }
  async tapPiece(p: Point, button: "left" | "right" = "left") {
    // Send both halves without waiting in between, so a slow machine still makes a quick tap.
    if (this.cdp) {
      await Promise.all([
        this.touches("touchStart", [{ x: p.x, y: p.y, id: 1 }]),
        this.touches("touchEnd", []),
      ]);
    } else {
      await this.page.mouse.move(p.x, p.y);
      await Promise.all([this.page.mouse.down({ button }), this.page.mouse.up({ button })]);
    }
  }
  async drag(p: VisiblePiece, to = p.home) {
    await this.hold(p);
    if (p.state === "rail")
      await this.move({ x: p.x - (this.short ? 20 : 0), y: p.y - (this.short ? 0 : 20) });
    for (let i = 1; i <= 4; i++)
      await this.move({ x: p.x + ((to.x - p.x) * i) / 4, y: p.y + ((to.y - p.y) * i) / 4 });
    await this.release();
  }
  async seat() {
    const p = await this.next();
    await this.drag(p);
    await expect
      .poll(async () => (await this.puzzle()).pieces[p.id].seated, {
        timeout: 2500,
        message: `piece ${p.id} at ${p.x},${p.y}`,
      })
      .toBe(true);
    await this.page.waitForFunction((id) => {
      const screen = document.getElementById("stage")?.dataset.screen;
      const piece = document.querySelector(`[data-testid="play.piece-${id}"]`);
      return (
        screen === "reveal" || screen === "recap" || piece?.getAttribute("data-state") === "placed"
      );
    }, p.id);
    return p.id;
  }
}
