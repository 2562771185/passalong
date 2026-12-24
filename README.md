<div align="center">

# Passalong

Turn a photo into a jigsaw puzzle that looks and feels like cardboard.

[![CI](https://github.com/2562771185/passalong/actions/workflows/ci.yml/badge.svg)](https://github.com/2562771185/passalong/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

English · [简体中文](README.zh-CN.md)

<img src="docs/images/play-desktop.jpg" width="820" alt="A half-finished puzzle of a red bridge on a blue table, with loose pieces around the tray">

</div>

Pick a photo, watch it burst into pieces, and put it back together with a mouse or a finger. There is no server and no account: the photo and your progress stay in your browser.

Passalong is at an early stage. You can already play a full puzzle on your own. Passing a half-finished puzzle to someone else, the idea behind the name, is [next on the roadmap](#roadmap).

<p align="center">
  <img src="docs/images/confirm-phone.jpg" width="230" alt="Choosing 24, 48 or 96 pieces on a phone">
  <img src="docs/images/play-phone.jpg" width="230" alt="Playing on a phone, with loose pieces in a rail at the bottom">
  <img src="docs/images/finished-phone.jpg" width="230" alt="The finished picture on a phone">
</p>

## Features

- **Sharp at any zoom.** Pieces are cut from the photo at the resolution of your screen, up to 4096 px on the long side, and wide-gamut colors are kept.
- **Pieces that behave like pieces.** They have thickness, shadows and a cardboard sound. A near miss catches on the edge instead of jumping into place. Turn on *Easy fit* if you prefer more help.
- **24, 48 or 96 pieces**, with optional rotation for a harder puzzle.
- **Phone and desktop.** Portrait, landscape and large screens each have their own layout.
- **Saved on every move.** Close the tab at any time and carry on later, with as many puzzles on the go as you like.
- **Works offline** after the first visit, and can be installed to the home screen.
- **Private.** Photos are never uploaded. Location and other EXIF data are removed before a photo is stored.
- English and Simplified Chinese.

## Getting started

You need [Node.js](https://nodejs.org) 22.13 or later and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/2562771185/passalong.git
cd passalong
pnpm install
pnpm dev
```

Then open the address that Vite prints.

To host it yourself, run `pnpm build` and serve `dist/` from the root of any static host. Offline mode and installation need HTTPS (or localhost).

## Controls

| Action | Touch | Mouse and keyboard |
| --- | --- | --- |
| Move a piece | Drag | Drag |
| Turn a piece 90° | Tap it, or tap with a second finger while dragging | Click or right-click it, or press <kbd>R</kbd> while dragging |
| Zoom | Pinch | Wheel, <kbd>+</kbd> and <kbd>-</kbd> |
| See the whole table | *Whole table* button | <kbd>0</kbd> |

Turning only applies when *Turn the pieces too* was switched on before the puzzle started.

## Good to know

- Progress lives in this browser on this device. Clearing site data deletes it, and Safari may clear it after seven days of browser use without a visit to the site.
- Photos can be up to 40 MB. JPEG and PNG work everywhere; other formats depend on the browser.
- Automated tests cover Chromium and WebKit. Testing on physical phones is still to be done, so reports are welcome.

## Roadmap

- [x] Photo to puzzle, autosave, offline play
- [x] Piece rotation
- [ ] Take turns on one device, then reveal who placed which piece
- [ ] Export a puzzle in progress to a file, and carry on from it on another device
- [ ] Backup reminders and deleting puzzles

## Development

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the dev server |
| `pnpm build` | Build to `dist/` |
| `bash ci/check.sh` | Type check, lint, unit tests and build |
| `pnpm e2e` | Play through the app in Chromium and WebKit |

The app is TypeScript, Canvas 2D and plain DOM, with no runtime dependencies. [docs/architecture.md](docs/architecture.md) explains how it fits together.

## Contributing

Bug reports, ideas and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[MIT](LICENSE). The sample pictures are drawn by [`scripts/samples.mjs`](scripts/samples.mjs) and are covered by the same license.
