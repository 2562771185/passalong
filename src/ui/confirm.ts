import type { Words } from "../i18n";
import { button, escapeHtml, mark } from "./common";

export type Failure = "big" | "type" | "gone" | "invalid" | "read";
export function failure(t: Words, key: Failure, value: string) {
  const title = key === "invalid" || key === "read" ? t.type : t[key];
  const message =
    key === "big" ? t.bigS(value) : key === "type" ? t.typeS(value) : key === "gone" ? t.goneS : "";
  return `${mark("error")}<div class="col" role="alert">
 <h1 data-testid="error.title" data-state="${key}">${title}</h1>
 ${message ? `<p class="sub">${escapeHtml(message)}</p>` : ""}
 ${key === "read" ? button("error.retry", "home", t.retry) : ""}
 ${button("error.choose", "choose", t.other, "btn wide")}</div>`;
}
export function confirm(t: Words, width: number, height: number, n: number, spin: boolean) {
  const warning =
    Math.max(width, height) < 1000
      ? `<p class="bad" style="background:oklch(calc(var(--L) - .13) var(--C) var(--h))" data-testid="confirm.low-res" role="status">${t.soft(width, height)}</p>`
      : "";
  const options = [24, 48, 96]
    .map((count) =>
      button(
        `confirm.count-${count}`,
        "count",
        String(count),
        "",
        `role="radio" aria-checked="${count === n}" data-v="${count}"`,
      ),
    )
    .join("");
  const turn = button(
    "confirm.turn",
    "spin",
    `<span>${t.spin}</span><i></i>`,
    "sw",
    `role="switch" aria-checked="${spin}"`,
  );
  return `${mark("confirm")}<div class="col"><h1>${t.howmany}</h1>${warning}
  <div class="seg" role="radiogroup">${options}</div>
  ${turn}
  <div class="pair">${button("confirm.break", "break", t.brk)}${button("confirm.other", "choose", t.other, "lnk")}</div></div>`;
}
