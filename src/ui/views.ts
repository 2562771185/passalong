import { clamp } from "../board/motion";
import type { Scene } from "../board/scene";
import { type Words, words } from "../i18n";
import type { ShelfEntry } from "../store/db";
import { button, escapeHtml, mark, tool } from "./common";
import { confirm, type Failure, failure } from "./confirm";
import { home } from "./home";

export type Screen =
  "home" | "confirm" | "reading" | "error" | "dead" | "burst" | "play" | "reveal" | "recap";
export type State = {
  screen: Screen;
  others: ShelfEntry[];
  error: Failure;
  detail: string;
  zoomed: boolean;
  peek: boolean;
  spin: boolean;
  unsaved: boolean;
};
function play(scene: Scene, t: Words, sound: string, state: State) {
  const phone = scene.layout.form !== "desktop",
    remaining = scene.loose.length;
  const header = mark(
    "play",
    sound +
      tool("play.easy", "easy", t.easy, scene.prefs.easy) +
      tool("play.photo", "peek", t.photo, state.peek),
  );
  const fit = state.zoomed ? button("play.fit", "fit", t.fitV, "tool") : "";
  const left =
    remaining === 1 ? t.last : t.left(Math.max(1, scene.tiles.length - scene.puzzle.log.length));
  const controls = `<div class="act" data-avoid><span class="left" data-testid="play.left" data-state="${remaining === 1 ? "last" : ""}" aria-live="polite">${left}</span>${phone ? fit : ""}</div>`;
  const tip =
    scene.puzzle.spin && !scene.prefs.spinSeen
      ? `<p class="tip" role="status" data-testid="play.turn-hint">${t.spinTip}</p>`
      : "";
  const zoom = phone
    ? ""
    : `<div class="zoom" data-avoid>${button("play.zoom-out", "zout", "−", "tool", 'aria-label="Zoom out"')}${button("play.zoom-in", "zin", "+", "tool", 'aria-label="Zoom in"')}${fit}</div>`;
  return header + controls + tip + zoom;
}
export function positionTip(ui: HTMLElement, scene: Scene) {
  const tip = ui.querySelector<HTMLElement>(".tip");
  if (!tip) return;
  const { layout, cut } = scene,
    open = layout.open,
    anchor = layout.screen(cut.w / 2, cut.h),
    half = tip.offsetWidth / 2 + 12,
    left = layout.form === "short" ? 158 : 0;
  const ceiling = layout.avoid
    .filter((r) => r.y > layout.height * 0.5 && r.x < open.w * 0.7)
    .reduce((min, r) => Math.min(min, r.y), open.h);
  const x = Math.round(clamp(anchor.x, left + half, open.w - half) - half + 12);
  const y = Math.round(
    Math.min(anchor.y, layout.form === "phone" ? ceiling : open.h) - tip.offsetHeight - 14,
  );
  tip.style.transform = `translate(${x}px,${y}px)`;
}
function view(scene: Scene, state: State, t: Words) {
  const { screen } = state,
    { puzzle, image, prefs } = scene;
  const sound = tool(`${screen}.sound`, "sound", t.sound(prefs.sound), prefs.sound);
  switch (screen) {
    case "home":
      return home(t, sound, state.others, puzzle.id === "toy" ? undefined : puzzle);
    case "reading":
      return `${mark(screen)}<div class="col" role="status"><h1>${t.reading}</h1>${button("reading.cancel", "home", t.cancel, "lnk", 'style="align-self:flex-start"')}</div>`;
    case "error":
      return failure(t, state.error, state.detail);
    case "dead":
      return `${mark(screen)}<div class="col"><h1>${t.deadH}</h1>${button("dead.own", "fresh", t.own, "btn wide")}</div>`;
    case "confirm":
      return confirm(t, image.width, image.height, scene.tiles.length, state.spin);
    case "play":
      return play(scene, t, sound, state);
    case "recap": {
      const name = scene.person(puzzle.log.at(-1)?.by ?? puzzle.holder).name || t.you;
      return `${mark(screen, sound)}<div class="col rec"><h1>${t.done(scene.tiles.length)}</h1>
    <p class="sub">${t.lastBy(escapeHtml(name))}</p><div class="pair">${button("recap.new", "fresh", t.newp, "lnk")}</div></div>`;
    }
    default:
      return "";
  }
}
export function renderUI(stage: HTMLElement, ui: HTMLElement, scene: Scene, state: State) {
  const { layout, prefs, hue } = scene,
    { screen } = state;
  const t = words[prefs.lang];
  const same =
    stage.dataset.screen === screen &&
    stage.lang === prefs.lang &&
    stage.classList.contains(layout.form);
  stage.className = layout.form + (layout.tight ? " tight" : "") + (state.zoomed ? " zoomed" : "");
  stage.dataset.screen = screen;
  stage.lang = document.documentElement.lang = prefs.lang;
  const done = screen === "reveal" || screen === "recap",
    last = screen === "play" && scene.loose.length === 1;
  stage.style.setProperty("--h", String(hue.h));
  stage.style.setProperty("--C", String(hue.c));
  stage.style.setProperty(
    "--glow",
    scene.puzzle.id === "toy"
      ? ".62"
      : done
        ? "1"
        : last
          ? ".12"
          : (0.34 + (0.4 * scene.puzzle.log.length) / scene.tiles.length).toFixed(2),
  );
  stage.style.setProperty("--L", done ? ".47" : last ? ".30" : ".40");
  const alert =
    state.unsaved && (screen === "play" || screen === "recap")
      ? `<div class="strip" role="alert" data-testid="play.save-error"><p>${t.nosave}</p>${button("play.save-retry", "retry", t.retry, "")}</div>`
      : "";
  ui.innerHTML = view(scene, state, t) + alert;
  if (same)
    for (const col of ui.querySelectorAll<HTMLElement>(".col")) col.style.animation = "none";
  layout.avoid =
    screen === "play"
      ? Array.from(ui.querySelectorAll("[data-avoid],.top .tool,.top .mark"), (node) => {
          const { x, y, width: w, height: h } = node.getBoundingClientRect();
          return { x, y, w, h };
        })
      : [];
  positionTip(ui, scene);
}
