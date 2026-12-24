import type { Puzzle } from "../game/model";
import type { Words } from "../i18n";
import type { ShelfEntry } from "../store/db";
import { button, escapeHtml, mark } from "./common";

function shelf(others: ShelfEntry[], t: Words) {
  if (!others.length) return "";
  const items = others
    .map(({ id, puzzle, thumb }, i) => {
      const done = puzzle?.status === "done";
      const state = !puzzle ? "invalid" : done ? "done" : "play";
      const caption = !puzzle
        ? t.type
        : done
          ? t.cFin
          : t.cLeft(puzzle.pieces.length - puzzle.log.length);
      const image = thumb ? `<img src="${escapeHtml(thumb)}" alt="">` : "";
      return button(
        `home.puzzle-${i + 1}`,
        "other",
        `<span class="pic">${image}</span><b>${caption}</b>`,
        "puz",
        `data-v="${escapeHtml(id)}" data-state="${state}"`,
      );
    })
    .join("");
  return `<div class="shelf"><p class="sub">${t.alsoOn}</p><div class="shelfrow" data-testid="home.shelf">${items}</div></div>`;
}
export function home(t: Words, sound: string, others: ShelfEntry[], puzzle?: Puzzle) {
  const header = mark("home", button("home.lang", "lang", "中 / EN", "tool") + sound);
  if (!puzzle) {
    const samples = ["bridge", "hill", "arch"]
      .map((key, i) =>
        button(
          `home.sample-${key}`,
          "sample",
          `<img src="/samples/${key}.jpg" alt="">`,
          "smp",
          `style="--r:${[-4, 3, -2][i]}deg" data-v="${key}" aria-label="${t.borrow}: ${key}"`,
        ),
      )
      .join("");
    return `${header}<div class="col home">
   <h1>${t.home1}</h1><p class="sub">${t.homeS}</p>
   <div class="pair">${button("home.choose", "choose", t.choose)}<span class="sub only-d" style="font-size:15px">${t.dropIt}</span></div>
   <div class="smps" role="group" aria-label="${t.borrow}">${samples}<span class="sub" style="font-size:14px">${t.borrow}</span></div>
   ${shelf(others, t)}</div>`;
  }
  const done = puzzle.status === "done",
    count = puzzle.pieces.length;
  return `${header}<div class="col home back">
  <h1 data-testid="home.status" data-state="${done ? "done" : "play"}">${done ? t.fin : t.yours}</h1>
  <p class="sub">${done ? t.done(count) : t.left(count - puzzle.log.length)}</p>
  <div class="pair">${button("home.continue", "resume", done ? t.seePic : t.keep)}${button("home.choose", "choose", t.another, "lnk")}</div>
  ${shelf(others, t)}</div>`;
}
