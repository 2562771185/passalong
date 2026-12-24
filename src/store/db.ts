import type { Puzzle } from "../game/model";
import type { Photo } from "../photo/intake";
import { validPhoto, validPuzzle } from "./validate";

export type Preferences = { lang: "en" | "zh"; easy: boolean; sound: boolean; spinSeen: boolean };
const prefsKey = "passalong.prefs";
export function preferences(): Preferences {
  const defaults: Preferences = { lang: "en", easy: false, sound: true, spinSeen: false };
  try {
    const p = JSON.parse(localStorage.getItem(prefsKey) ?? "{}");
    return {
      lang: p.lang === "zh" ? "zh" : "en",
      easy: p.easy === true,
      sound: p.sound !== false,
      spinSeen: p.spinSeen === true,
    };
  } catch {
    return defaults;
  }
}
export function remember(prefs: Preferences) {
  try {
    localStorage.setItem(prefsKey, JSON.stringify(prefs));
  } catch {
    /* Preferences remain in memory. */
  }
}

export type ShelfEntry = { id: string; puzzle: Puzzle | null; thumb?: string };
let connection: Promise<IDBDatabase> | undefined;
function database() {
  if (connection) return connection;
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("passalong", 1);
    request.onupgradeneeded = () => {
      for (const name of ["puzzles", "photos", "thumbs"]) request.result.createObjectStore(name);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        connection = undefined;
      };
      db.onclose = () => {
        connection = undefined;
      };
      resolve(db);
    };
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function shelf(): Promise<ShelfEntry[]> {
  const db = await database();
  const tx = db.transaction(["puzzles", "thumbs"]);
  const entries = tx.objectStore("puzzles");
  const thumbs = tx.objectStore("thumbs");
  const [keys, records, thumbKeys, images] = await Promise.all([
    read(entries.getAllKeys()),
    read(entries.getAll()),
    read(thumbs.getAllKeys()),
    read(thumbs.getAll()),
  ]);
  const previews = new Map(thumbKeys.map((key, i) => [key, images[i]]));
  return keys
    .map((key, i) => {
      const id = String(key),
        value: unknown = records[i],
        image = previews.get(key);
      const puzzle = validPuzzle(value, id) ? value : null;
      const thumb =
        typeof image === "string" && image.startsWith("data:image/jpeg;base64,")
          ? image
          : undefined;
      return { id, puzzle, thumb };
    })
    .sort((a, b) => (b.puzzle?.updatedAt ?? 0) - (a.puzzle?.updatedAt ?? 0));
}

export async function load(id: string) {
  const db = await database();
  const tx = db.transaction(["puzzles", "photos"]);
  const [puzzle, photo]: unknown[] = await Promise.all([
    read(tx.objectStore("puzzles").get(id)),
    read(tx.objectStore("photos").get(id)),
  ]);
  if (puzzle === undefined) return "dead";
  if (!validPuzzle(puzzle, id) || puzzle.status === "handing") return "invalid";
  if (!validPhoto(photo)) return "gone";
  return { puzzle, photo };
}

// Issue every put in the same task. Only transaction completion confirms durability.
export async function save(puzzle: Puzzle, photo?: Photo, thumb?: string) {
  const db = await database();
  const stores = ["puzzles"];
  if (photo) stores.push("photos");
  if (thumb) stores.push("thumbs");
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(stores, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    try {
      tx.objectStore("puzzles").put(puzzle, puzzle.id);
      if (photo) tx.objectStore("photos").put(photo, puzzle.id);
      if (thumb) tx.objectStore("thumbs").put(thumb, puzzle.id);
      // Queue the commit before a tab close can interrupt automatic commit.
      tx.commit();
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}
