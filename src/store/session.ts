import type { Puzzle } from "../game/model";
import type { Photo } from "../photo/intake";
import { save } from "./db";

// Keep the photo until the first successful transaction, including failures
// followed by more moves. Stale callbacks must not clear a newer error.
export class Session {
  private revision = 0;
  private pendingPhoto?: Photo;
  private pendingThumb?: string;
  constructor(private report: (failed: boolean) => void) {}
  async write(puzzle: Puzzle, photo?: Photo, thumb?: string) {
    const revision = ++this.revision;
    if (photo) this.pendingPhoto = photo;
    if (thumb) this.pendingThumb = thumb;
    puzzle.updatedAt = Date.now();
    try {
      await save(puzzle, this.pendingPhoto, this.pendingThumb);
      if (revision === this.revision) {
        this.pendingPhoto = undefined;
        this.pendingThumb = undefined;
        this.report(false);
      }
    } catch {
      if (revision === this.revision) this.report(true);
    }
  }
}
