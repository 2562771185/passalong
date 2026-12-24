# Contributing

Thanks for helping. Issues and pull requests in English or Chinese are both fine.

## Reporting a bug

Open an issue with the browser and device, what you did, what you expected and what happened. A short screen recording helps a lot with anything about dragging or snapping. Please don't attach private photos.

## Suggesting a feature

Open an issue before writing code for anything larger than a small fix, so we can agree on how it should work. Passalong has no server, sends nothing to other hosts and never deletes a puzzle on its own. Changes should keep it that way.

## Setting up

```bash
pnpm install
pnpm exec playwright install chromium webkit
pnpm dev
```

In the dev build, `passalongTest.jump("confirm")` in the browser console opens a screen directly. It saves a sample puzzle in that browser. The state names are in `src/testing.ts`.

## Before opening a pull request

1. Run `bash ci/check.sh`. `pnpm exec biome check --write .` fixes most formatting problems.
2. If you changed anything people touch or see, run `pnpm e2e`. It takes about six minutes. CI has no GPU and skips WebKit and the rotation tests, so your local run is the only one that covers them.
3. Add a test that fails without your change.
4. Put new text in both languages in `src/i18n.ts`.
5. Give new controls a `data-testid` and a touch target of at least 44 px.

Keep each pull request to one change. Commit titles follow [Conventional Commits](https://www.conventionalcommits.org), for example `fix(board): keep loose pieces in view after rotation`.

By contributing you agree that your work is released under the [MIT License](LICENSE).
