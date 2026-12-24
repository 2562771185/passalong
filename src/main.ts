import "./ui/style.css";
import "./ui/phone.css";
import "./ui/landscape.css";
import "./ui/desktop.css";
import { App } from "./app";
import { felt } from "./board/material";
import { clamp } from "./board/motion";

function element<T extends HTMLElement = HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}
const stage = element("stage"),
  ui = element("ui"),
  file = element<HTMLInputElement>("file");
const app = new App(stage, ui, element<HTMLCanvasElement>("cv"));
felt(element("felt"));
ui.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>("button[data-act]");
  if (!button?.dataset.act) return;
  if (button.dataset.act === "choose") file.click();
  else app.action(button.dataset.act, button.dataset.v ?? "");
});
file.addEventListener("change", () => {
  const photo = file.files?.[0];
  file.value = "";
  if (photo) void app.choose(photo);
});
let depth = 0;
window.addEventListener("dragenter", (e) => {
  e.preventDefault();
  if (app.state.screen === "home") {
    depth++;
    stage.dataset.drop = "true";
  }
});
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("dragleave", () => {
  if (--depth <= 0) {
    depth = 0;
    stage.dataset.drop = "false";
  }
});
window.addEventListener("drop", (e) => {
  e.preventDefault();
  depth = 0;
  stage.dataset.drop = "false";
  const photo = e.dataTransfer?.files[0];
  if (photo && app.state.screen === "home") void app.choose(photo);
});
stage.addEventListener(
  "wheel",
  (e) => {
    if (app.state.screen !== "play") return;
    e.preventDefault();
    app.zoom(
      e.clientX,
      e.clientY,
      Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.012 : 0.0022)),
    );
  },
  { passive: false },
);
for (const event of ["gesturestart", "gesturechange"])
  document.addEventListener(event, (e) => e.preventDefault());
window.addEventListener("keydown", (e) => {
  if (app.state.screen !== "play") return;
  if (e.key === "=" || e.key === "+") app.action("zin", "");
  if (e.key === "-") app.action("zout", "");
  if (e.key === "0") app.action("fit", "");
});
let resizeTimer: number;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => app.resize(), 60);
});
function route() {
  const id = location.hash.slice(1);
  return id ? app.open(id) : app.home();
}
window.addEventListener("hashchange", route);
async function start() {
  await route();
  if (import.meta.env.DEV) {
    const { install } = await import("./testing");
    install(app);
  }
}
void start();
