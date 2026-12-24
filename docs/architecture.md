# Architecture

Passalong is a static page. Everything on the table is drawn on one canvas; buttons and text are ordinary DOM on top of it.

## Layout of the code

| Path | Responsibility |
| --- | --- |
| `src/core` | Cutting the grid, rendering pieces and shadows, synthesizing sounds |
| `src/game` | The `Puzzle` type and its rules: placing, joining, turning, credit. Pure functions, no DOM |
| `src/board` | The table: camera, piece rail, input, animation, drawing |
| `src/photo` | Reading, resizing and re-encoding a photo |
| `src/store` | IndexedDB and preferences. Nothing else touches storage |
| `src/ui` | Screens as DOM, plus styles per layout |
| `src/app.ts` | Moves between screens and connects the parts |
| `src/testing.ts` | Shortcuts to any screen, in the dev build only |

## Data

A `Puzzle` (`src/game/model.ts`) stores a seed, not shapes: the cut can always be worked out again from `seed`, `cols` and `rows`. Each piece records its offset from its correct position, its quarter turn, the group it is joined to, and whether it is seated in the tray or still on the rail.

`log` lists pieces in the order they first fitted and who fitted them. It is the only source for credit.

The database is called `passalong` and has three stores, all keyed by puzzle id: `puzzles`, `photos` and `thumbs`. Every puzzle carries a format version `v`. A record that can't be read is reported, never deleted.

## Decisions worth knowing

- **Photos are stored as `ArrayBuffer`, not `Blob`.** Safari refuses to store blobs in private browsing.
- **Every release is written at once, without debouncing.** A closing page has no time to catch up.
- **Photos are re-encoded** to at most 4096 px on the long side, in Display P3. That stays within the canvas limit on iOS and drops EXIF. WebKit adds an EXIF block of its own when encoding, so `src/photo/intake.ts` strips that too.
- **Pieces are sampled from an image pyramid** at display size times pixel ratio, and again after zooming. A lifted piece is not enlarged, because scaling would blur it.
- **Snap tolerance is deliberately small** (7% in `src/game/feel.ts`, 20% for *Easy fit*). A near miss nudges and clicks, but doesn't move the piece for you.
- **Ids come from `crypto.getRandomValues`.** `crypto.randomUUID` is missing on plain HTTP, which is how a phone reaches a dev machine over Wi-Fi.

## Tests

Unit tests sit next to the code (`src/**/*.test.ts`). The Playwright tests in `e2e/` play with real pointer and touch events in four setups: phone portrait, phone landscape, desktop Chromium and desktop WebKit. They also fail on console errors and on requests to another host.
