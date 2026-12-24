import { type App, newId, sample } from "./app";
import { thumbnail } from "./board/draw";
import { Scene } from "./board/scene";
import { gridFor } from "./core/geometry";
import { createPuzzle, spinPuzzle } from "./game/model";
import { remember, save } from "./store/db";
import { fill } from "./ui/toy";

// Loaded only from the dev entry point. The caller supplies a fresh browser context.
export function install(app: App) {
  async function jump(state: string, key = "bridge", n = 24) {
    if (state === "home0") return app.home(true);
    if (state === "reading") return app.reading();
    if (state === "big") return app.fail("big", "64");
    if (state === "type") return app.fail("type", "HEIC");
    if (state === "read" || state === "gone" || state === "dead" || state === "invalid")
      return app.fail(state);
    const picture = await sample(key);
    if (state === "soft") {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 480;
      canvas.getContext("2d")?.drawImage(picture.image, 0, 0, 640, 480);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
      if (blob) return app.choose(new File([blob], "small.png", { type: blob.type }));
      return;
    }
    if (state === "confirm" || state === "burst") {
      app.confirm(picture, "sample", 20261);
      if (state === "burst") app.start();
      return;
    }
    async function seed(count: number, upto: number, photo = picture, spin = false) {
      const { image } = photo;
      let puzzle = createPuzzle(
        gridFor(image.width, image.height, count),
        20261,
        newId(),
        Date.now(),
      );
      if (spin) puzzle = spinPuzzle(puzzle);
      const scene = new Scene(puzzle, image, app.prefs);
      fill(scene, upto);
      if (upto === count) puzzle.status = "done";
      scene.layout.frame("play", puzzle);
      scene.layout.deal(puzzle);
      await save(puzzle, photo.photo, thumbnail(scene));
      return puzzle;
    }
    if (state === "many") {
      for (const [photo, count, upto] of [
        ["bridge", 24, 9],
        ["hill", 48, 20],
        ["arch", 24, 24],
        ["hill", 24, 5],
        ["bridge", 96, 40],
        ["arch", 48, 31],
      ] as const) {
        await seed(count, upto, await sample(photo));
      }
      return app.home();
    }
    if (state === "spin") {
      app.prefs.spinSeen = false;
      remember(app.prefs);
    }
    const upto =
      state === "p0"
        ? 0
        : state === "p1"
          ? n - 1
          : state === "spin"
            ? Math.round(n / 4)
            : state === "recap" || state === "reveal"
              ? n
              : state === "home1"
                ? Math.round(0.4 * n)
                : n / 2;
    const puzzle = await seed(n, upto, picture, state === "spin");
    if (state === "home1") return app.home();
    const board = app.mount(puzzle, picture.image, picture);
    if (state === "reveal") {
      board.play();
      return app.finish();
    }
    app.state.unsaved = state === "nosave";
    app.resume(false);
    if (state === "peek") app.action("peek", "");
    if (state === "zoom") app.action("zin", "");
  }
  Object.assign(window, { passalongTest: { jump } });
}
