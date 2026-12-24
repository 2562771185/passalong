import { type Point, rng } from "../core/geometry";
import type { Sound } from "../core/sound";
import type { Placement } from "../game/model";
import { burst } from "./burst";
import { Painter } from "./draw";
import { Input } from "./input";
import type { Phase } from "./layout";
import { clamp, Fades, reduced } from "./motion";
import { Reveal } from "./reveal";
import type { Scene } from "./scene";

export type Events = {
  resume: () => void;
  burst: (point: Point) => void;
  zoom: () => void;
  turn: () => void;
  paint?: () => void;
  release: (result?: Placement) => void;
};
export class Board {
  readonly painter: Painter;
  readonly input: Input;
  private frame = 0;
  private previous = 0;
  private tick?: (now: number) => boolean;
  private stopped = false;
  constructor(
    readonly scene: Scene,
    surface: HTMLCanvasElement,
    private sound: Sound,
    private events: Events,
  ) {
    this.painter = new Painter(scene, surface);
    this.painter.sprites.refresh = () => this.wake();
    this.input = new Input(scene, this.painter.context, sound, {
      ...events,
      wake: () => this.schedule(),
      zoom: (point, k) => this.zoom(point, k),
    });
  }
  dispose() {
    this.stopped = true;
    this.input.dispose();
    this.painter.sprites.stop();
    cancelAnimationFrame(this.frame);
  }
  get zoomed() {
    const { layout } = this.scene;
    return (layout.transition?.to.s ?? layout.camera.s) > layout.fit * 1.03;
  }
  zoom(point: Point, factor: number) {
    const { layout } = this.scene;
    if (layout.phase !== "play" || !this.input.enabled) return;
    const was = this.zoomed;
    layout.zoom(point, factor);
    if (was !== this.zoomed) this.events.zoom();
    this.painter.sprites.sharpen();
    this.wake();
  }
  fit() {
    this.scene.layout.frame("play", this.scene.puzzle, 260, false);
    this.painter.sprites.sharpen(260);
    this.events.zoom();
    this.wake();
  }
  frameScene(phase: Phase) {
    const { layout, puzzle } = this.scene;
    layout.frame(phase, puzzle);
    if (phase === "play") layout.deal(puzzle);
    if (phase === "still" || phase === "toy") layout.spring.set({ r: layout.region(phase).r });
    this.painter.resize();
    this.painter.sprites.sharpen();
    this.wake();
  }
  play(spill = false) {
    const { scene } = this,
      now = performance.now();
    const old = spill ? scene.tiles.map((p) => p.pose(now)) : null;
    scene.fades = new Fades();
    scene.fades.values.rim = scene.puzzle.log.length;
    scene.fades.values.last = scene.loose.length === 1 ? 1 : 0;
    scene.layout.spring.set({});
    this.frameScene("play");
    if (old) {
      const random = rng(3);
      for (const p of scene.loose) {
        const ms = 420 + random() * 180,
          delay = random() * 120;
        p.tween = {
          from: old[p.i],
          start: now + (reduced() ? 0 : delay),
          ms: reduced() ? 160 : ms,
          arc: 0.35,
          fade: true,
        };
      }
    }
    this.input.enabled = true;
  }
  burst(point: Point | undefined, complete: () => void) {
    this.input.cancel();
    this.input.enabled = false;
    // Persist the final deal before starting the animation. Closing during the
    // crack or flight must reopen the same puzzle and piece arrangement.
    const { layout, puzzle } = this.scene;
    layout.phase = "play";
    layout.deal(puzzle);
    layout.phase = "lay";
    this.tick = burst(this.scene, this.painter.sprites, this.sound, point, () => {
      this.painter.sprites.sharpen();
      this.input.enabled = true;
      complete();
    });
    this.wake();
  }
  finish(complete: () => void) {
    const { scene } = this,
      { layout, puzzle } = scene;
    this.input.enabled = false;
    scene.fades = new Fades();
    scene.fades.values.rim = puzzle.log.length;
    this.sound.done();
    if (reduced()) {
      layout.frame("reveal", puzzle);
      scene.fades.values.opacity = 0;
      scene.fades.to("opacity", 1, 160);
      const end = performance.now() + 160;
      this.tick = (now) => {
        if (now < end) return true;
        complete();
        return false;
      };
    } else {
      const reveal = new Reveal(scene);
      scene.reveal = reveal;
      layout.spring.set({ k: 1.012 }, 0.5, 1);
      if (this.zoomed) layout.frame("play", puzzle, 300, false);
      this.tick = (now) => {
        if (now < reveal.end) return true;
        if (layout.phase !== "reveal") {
          layout.frame("reveal", puzzle, 650);
          this.painter.sprites.sharpen(650);
          layout.spring.set({}, 0.7, 1);
        }
        if (now < reveal.end + 700) return true;
        complete();
        return false;
      };
    }
    this.wake();
  }
  wake() {
    this.painter.invalidate();
    this.schedule();
  }
  private schedule() {
    if (this.frame || this.stopped) return;
    this.previous = performance.now();
    this.frame = requestAnimationFrame(this.loop);
  }
  private loop = (now: number) => {
    const { scene } = this,
      dt = clamp((now - this.previous) / 1000, 0, 0.032);
    this.previous = now;
    let live = scene.layout.step(now, dt);
    live = scene.fades.step(now) || live;
    live = this.input.step(now) || live;
    if (this.tick) {
      if (!this.tick(now)) this.tick = undefined;
      live = true;
    }
    scene.seams = scene.seams.filter((s) => now - s.start < 190);
    live =
      live ||
      scene.tiles.some((p) => p.tween) ||
      !!scene.seams.length ||
      (!!scene.reveal && now < scene.reveal.done) ||
      (scene.reading && !reduced());
    this.painter.draw(now, !live && scene.fades.values.last < 0.01);
    this.events.paint?.();
    if (!live || scene.drag || !scene.tiles.some((p) => p.tween)) this.mirror(now);
    this.frame = live || scene.drag ? requestAnimationFrame(this.loop) : 0;
  };
  private mirror(now: number) {
    const mirror = document.getElementById("mirror");
    if (!mirror) return;
    const { puzzle, tiles, cut, layout } = this.scene;
    if (layout.phase !== "play" && layout.phase !== "toy") {
      if (mirror.childElementCount) mirror.replaceChildren();
      return;
    }
    if (mirror.childElementCount !== tiles.length)
      mirror.replaceChildren(...tiles.map(() => document.createElement("i")));
    for (const p of tiles) {
      if (this.scene.drag && !p.held) continue;
      const pose = p.pose(now),
        home = p.home,
        el = mirror.children[p.i] as HTMLElement;
      const data: Record<string, string> = {};
      data.testid = `play.piece-${p.i}`;
      data.state = p.state.seated
        ? "placed"
        : p.railed
          ? "rail"
          : p.members.length > 1
            ? "joined"
            : "loose";
      data.rot = String(p.state.q * 90);
      data.by = puzzle.log.find((entry) => entry.piece === p.i)?.by ?? "";
      data.home = `${home.x.toFixed(1)},${home.y.toFixed(1)}`;
      data.size = (cut.s * pose.s).toFixed(1);
      data.angle = String(pose.r);
      for (const key in data) if (el.dataset[key] !== data[key]) el.dataset[key] = data[key];
      el.style.left = `${pose.x.toFixed(1)}px`;
      el.style.top = `${pose.y.toFixed(1)}px`;
    }
  }
}
