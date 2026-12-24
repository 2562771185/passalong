# Passalong

Offline jigsaw puzzles from photos. Read docs/architecture.md before changing code.

- No server and no requests to other hosts. Photos never leave the device.
- Never delete a user's puzzle automatically.
- Storage goes through `src/store/db.ts` only. Store photos as ArrayBuffer, not Blob: Safari rejects blobs in private browsing.
- Text lives in `src/i18n.ts`, in English and Chinese.
- Every change must pass `bash ci/check.sh`. If it affects interaction, also run `pnpm e2e`, WebKit included.
- Pictures in the repository must be original or freely licensed. The samples come from `scripts/samples.mjs`.
