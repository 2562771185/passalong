import { Board } from "./board/board";
import { thumbnail } from "./board/draw";
import { reduced } from "./board/motion";
import { Scene } from "./board/scene";
import { gridFor, type Point } from "./core/geometry";
import { canvas } from "./core/render";
import { Sound } from "./core/sound";
import { createPuzzle, type Placement, type Puzzle, spinPuzzle } from "./game/model";
import { decode, intake, maxBytes, type Picture } from "./photo/intake";
import { load, preferences, remember, shelf } from "./store/db";
import { Session } from "./store/session";
import type { Failure } from "./ui/confirm";
import { finishToy, positionHome, toy, toyRest } from "./ui/toy";
import { positionTip, renderUI, type Screen, type State } from "./ui/views";

export const sample = async (key: string) =>
  intake(await (await fetch(`/samples/${key}.jpg`)).blob());

// crypto.randomUUID is missing on plain http addresses, such as a phone testing over Wi-Fi.
export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");

export class App {
  readonly prefs = preferences();
  private sound = new Sound(this.prefs);
  private generation = 0;
  private board?: Board;
  private picture?: Picture;
  private session?: Session;
  private count = 24;
  readonly state: State = {
    screen: "home",
    others: [],
    error: "type",
    detail: "",
    zoomed: false,
    peek: false,
    spin: false,
    unsaved: false,
  };
  constructor(
    private stage: HTMLElement,
    private ui: HTMLElement,
    private surface: HTMLCanvasElement,
  ) {}
  private show(screen: Screen) {
    if (!this.board) return;
    const { scene } = this.board;
    this.state.screen = screen;
    this.state.zoomed = screen === "play" && this.board.zoomed;
    renderUI(this.stage, this.ui, scene, this.state);
    this.board.wake();
  }
  private link(id = "") {
    history.replaceState(null, "", location.pathname + location.search + (id ? `#${id}` : ""));
  }
  mount(puzzle: Puzzle, image: ImageBitmap | HTMLCanvasElement, picture?: Picture) {
    this.board?.dispose();
    this.picture = picture;
    const scene = new Scene(puzzle, image, this.prefs);
    this.state.unsaved = false;
    this.state.peek = false;
    const board = new Board(scene, this.surface, this.sound, {
      resume: () => this.resume(),
      burst: (p) => this.start(p),
      zoom: () => this.show("play"),
      turn: () => this.turned(),
      paint: () => positionTip(this.ui, scene),
      release: (result) => this.release(result),
    });
    this.board = board;
    this.session = new Session((failed) => {
      if (this.board !== board || this.state.unsaved === failed) return;
      this.state.unsaved = failed;
      this.show(this.state.screen);
    });
    return board;
  }
  async home(fresh = false) {
    const job = ++this.generation;
    this.link();
    const current = this.board?.scene;
    if (current && (this.state.screen === "play" || this.state.screen === "recap")) {
      await this.session?.write(current.puzzle, undefined, thumbnail(current));
      if (job !== this.generation || this.state.unsaved) {
        if (job === this.generation) this.link(current.puzzle.id);
        return;
      }
    }
    try {
      const all = fresh ? [] : await shelf();
      this.state.others = all;
      for (const entry of all) {
        if (!entry.puzzle) continue;
        const record = await load(entry.id);
        if (typeof record === "string") continue;
        const picture = await decode(record.photo).catch(() => null);
        if (job !== this.generation) return;
        if (!picture) continue;
        this.state.others = all.filter((item) => item !== entry);
        const board = this.mount(record.puzzle, picture.image, picture);
        this.show("home");
        positionHome(board, record.puzzle);
        return;
      }
      const bridge = await createImageBitmap(await (await fetch("/samples/bridge.jpg")).blob());
      if (job !== this.generation) return;
      const puzzle = toy(this.prefs.lang),
        board = this.mount(puzzle, bridge);
      this.show("home");
      positionHome(board, puzzle);
    } catch {
      if (job === this.generation) this.fail("read");
    }
  }
  async open(id: string) {
    const job = ++this.generation;
    try {
      const record = await load(id);
      if (job !== this.generation) return;
      if (typeof record === "string") return this.fail(record);
      const picture = await decode(record.photo).catch(() => null);
      if (job !== this.generation) return;
      if (!picture) return this.fail("gone");
      this.mount(record.puzzle, picture.image, picture);
      this.resume(false);
    } catch {
      if (job === this.generation) this.fail("read");
    }
  }
  resume(spill = true) {
    const board = this.board;
    if (!board) return;
    this.link(board.scene.puzzle.id);
    if (board.scene.puzzle.status === "done") {
      board.input.enabled = false;
      board.scene.layout.spring.set({});
      this.show("recap");
      board.frameScene("reveal");
    } else {
      board.play(spill);
      this.show("play");
    }
  }
  private blank(dead = false) {
    const [image, c] = canvas(dead ? 1015 : 980, 700);
    c.fillStyle = "#e9e7e2";
    c.fillRect(0, 0, image.width, image.height);
    const hue = this.board?.scene.hue;
    const board = this.mount(
      createPuzzle(gridFor(image.width, image.height, 24), 0, "blank", 0),
      image,
    );
    Object.assign(board.scene.hue, hue && hue.c >= 0.03 ? hue : { h: 255, c: 0.06 });
    Object.assign(board.scene.fades.values, { print: 1, develop: 0, tray: 0 });
    return board;
  }
  reading() {
    const board = this.blank();
    board.scene.reading = true;
    this.show("reading");
    board.frameScene("lay");
    board.scene.layout.spring.set({ k: 1.2 });
    board.scene.layout.spring.set({}, 0.42, 1);
  }
  fail(error: Failure | "dead", detail = "") {
    const board = this.blank(error === "dead");
    if (error === "dead") {
      this.show("dead");
      board.frameScene("dead");
      return;
    }
    this.state.error = error;
    this.state.detail = detail;
    this.show("error");
    board.frameScene("lay");
    board.scene.layout.spring.set({ r: -0.09 });
  }
  async choose(file: File) {
    const job = ++this.generation;
    const ext = file.name.split(".").pop()?.toUpperCase() ?? "";
    if (file.size > maxBytes) return this.fail("big", String(Math.round(file.size / 1048576)));
    if (file.type && !file.type.startsWith("image/")) return this.fail("type", ext);
    this.reading();
    try {
      const [picture] = await Promise.all([
        intake(file),
        new Promise((resolve) => setTimeout(resolve, 420)),
      ]);
      if (job === this.generation) this.confirm(picture, "reading");
    } catch {
      if (job === this.generation) this.fail("type", ext);
    }
  }
  async example(key: string) {
    const job = ++this.generation;
    try {
      const picture = await sample(key);
      if (job === this.generation) this.confirm(picture);
    } catch {
      if (job === this.generation) this.fail("gone");
    }
  }
  confirm(
    picture: Picture,
    source: "sample" | "reading" | "recut" = "sample",
    seed = Math.floor(Math.random() * 1e9),
  ) {
    this.link();
    if (source !== "recut") this.state.spin = false;
    const { image } = picture;
    const puzzle = createPuzzle(
      gridFor(image.width, image.height, this.count),
      seed,
      newId(),
      Date.now(),
    );
    const board = this.mount(puzzle, image, picture);
    const { fades, layout } = board.scene;
    fades.values.tray = 0;
    fades.values.print = 1;
    this.show("confirm");
    board.frameScene("lay");
    board.input.enabled = true;
    fades.to("seam", 1, source === "recut" ? 380 : 500);
    if (source === "reading") {
      fades.values.develop = 0;
      fades.to("develop", 1, 700);
    } else if (source === "sample" && !reduced()) {
      layout.spring.set({ k: 1.28, r: 0.07 });
      layout.spring.set({}, 0.46, 0.95);
      fades.values.print = 0;
      fades.to("print", 1, 160);
      setTimeout(() => {
        if (this.board === board && this.state.screen === "confirm") this.sound.play("drop", 0.4);
      }, 260);
    }
  }
  start(point?: Point) {
    const board = this.board;
    if (!board || this.state.screen !== "confirm" || !this.picture) return;
    const { scene } = board;
    if (this.state.spin) scene.puzzle = spinPuzzle(scene.puzzle);
    this.state.spin = false;
    this.show("burst");
    board.burst(point, () => this.show("play"));
    this.link(scene.puzzle.id);
    void this.session?.write(scene.puzzle, this.picture.photo, thumbnail(scene));
  }
  private seeSpin() {
    if (!this.board?.scene.puzzle.spin || this.prefs.spinSeen) return;
    this.prefs.spinSeen = true;
    remember(this.prefs);
    this.ui.querySelector(".tip")?.remove();
  }
  private turned() {
    const board = this.board;
    if (!board || this.state.screen !== "play") return;
    this.seeSpin();
    void this.session?.write(board.scene.puzzle);
  }
  private release(result?: Placement) {
    const board = this.board;
    if (!board) return;
    const { scene } = board;
    if (result) this.stage.dataset.fit = result.fit;
    if (this.state.screen === "home") {
      if (scene.puzzle.status === "done") {
        this.sound.done();
        finishToy(board);
      }
      return;
    }
    if (result?.fit === "turn" || result?.fit === "snap") this.seeSpin();
    void this.session?.write(scene.puzzle);
    if (scene.puzzle.status === "done") this.finish();
    else if (result?.fit === "snap") this.show("play");
  }
  finish() {
    const board = this.board;
    if (!board) return;
    this.state.peek = false;
    this.show("reveal");
    board.finish(() => {
      this.show("recap");
      // The portrait frame depends on the height of the final text column.
      board.scene.layout.frame("reveal", board.scene.puzzle);
      board.painter.sprites.sharpen();
    });
  }
  zoom(x: number, y: number, factor: number) {
    this.board?.zoom({ x, y }, factor);
  }
  resize() {
    const board = this.board;
    if (!board) return;
    board.input.cancel();
    const { layout, puzzle } = board.scene;
    layout.resize();
    this.show(this.state.screen);
    if (puzzle.id === "toy") toyRest(board.scene);
    board.frameScene(layout.phase);
    this.show(this.state.screen);
  }
  action(action: string, value: string) {
    const board = this.board;
    if (!board) return;
    const { scene } = board;
    switch (action) {
      case "home":
        void this.home();
        return;
      case "fresh":
        void this.home(true);
        return;
      case "other":
        void this.open(value);
        return;
      case "resume":
        this.resume();
        return;
      case "sample":
        void this.example(value);
        return;
      case "count":
        this.count = Number(value);
        if (this.picture) this.confirm(this.picture, "recut");
        return;
      case "spin":
        if (this.state.screen !== "confirm") return;
        this.state.spin = !this.state.spin;
        this.ui
          .querySelector('[data-testid="confirm.turn"]')
          ?.setAttribute("aria-checked", String(this.state.spin));
        return;
      case "break":
        this.start();
        return;
      case "retry":
        void this.session?.write(scene.puzzle, undefined, thumbnail(scene));
        return;
      case "lang":
        this.prefs.lang = this.prefs.lang === "en" ? "zh" : "en";
        remember(this.prefs);
        if (scene.puzzle.id === "toy") scene.puzzle.people = toy(this.prefs.lang).people;
        this.show("home");
        board.frameScene(scene.layout.phase);
        return;
      case "sound":
        this.prefs.sound = !this.prefs.sound;
        this.sound.apply();
        remember(this.prefs);
        break;
      case "easy":
        this.prefs.easy = !this.prefs.easy;
        remember(this.prefs);
        break;
      case "peek":
        this.state.peek = !this.state.peek;
        scene.fades.to("ghost", this.state.peek ? 1 : 0, 220);
        break;
      case "zin":
      case "zout":
        this.zoom(innerWidth / 2, innerHeight / 2, action === "zin" ? 1.5 : 1 / 1.5);
        return;
      case "fit":
        board.fit();
        return;
    }
    this.show(this.state.screen);
  }
}
