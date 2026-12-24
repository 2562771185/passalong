import type { Credit, Puzzle } from "../game/model";
import type { Photo } from "../photo/intake";

export function validPuzzle(value: unknown, key: string): value is Puzzle {
  if (!value || typeof value !== "object") return false;
  const p = value as Puzzle;
  if (
    p.v !== 1 ||
    !key ||
    p.id !== key ||
    !Number.isFinite(p.createdAt) ||
    !Number.isFinite(p.updatedAt) ||
    !Number.isInteger(p.seed) ||
    typeof p.spin !== "boolean" ||
    !Number.isInteger(p.cols) ||
    p.cols < 1 ||
    !Number.isInteger(p.rows) ||
    p.rows < 1 ||
    !Array.isArray(p.pieces) ||
    p.cols * p.rows !== p.pieces.length ||
    ![24, 48, 96].includes(p.pieces.length) ||
    !Array.isArray(p.people) ||
    !Array.isArray(p.log) ||
    !["playing", "handing", "done"].includes(p.status)
  )
    return false;
  const ids = new Set<string>();
  for (const person of p.people) {
    if (
      !person ||
      typeof person.id !== "string" ||
      !person.id ||
      ids.has(person.id) ||
      typeof person.name !== "string" ||
      !Number.isInteger(person.ink) ||
      person.ink < 0
    )
      return false;
    ids.add(person.id);
  }
  const index = (i: number) => Number.isInteger(i) && i >= 0 && i < p.pieces.length;
  const validCredit = (c: Credit) => c && index(c.piece) && ids.has(c.by);
  if (!ids.has(p.holder) || (p.saved !== null && !validCredit(p.saved))) return false;
  const seen = new Set<number>();
  for (const entry of p.log) {
    if (!validCredit(entry) || seen.has(entry.piece)) return false;
    seen.add(entry.piece);
  }
  for (const [i, s] of p.pieces.entries()) {
    if (
      !s ||
      !Number.isFinite(s.x) ||
      !Number.isFinite(s.y) ||
      !Number.isFinite(s.tilt) ||
      !index(s.group) ||
      ![0, 1, 2, 3].includes(s.q) ||
      typeof s.seated !== "boolean" ||
      typeof s.onRail !== "boolean" ||
      (s.seated && (!seen.has(i) || s.onRail || s.q !== 0 || s.x !== 0 || s.y !== 0))
    )
      return false;
  }
  return (p.status === "done") === p.pieces.every((s) => s.seated);
}
export function validPhoto(value: unknown): value is Photo {
  const p = value as Photo;
  return (
    p?.type === "image/jpeg" &&
    p.bytes instanceof ArrayBuffer &&
    p.bytes.byteLength > 0 &&
    [p.width, p.height].every((n) => Number.isInteger(n) && n > 0 && n <= 4096)
  );
}
