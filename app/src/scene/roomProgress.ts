/** The pieces' share of the way; the rest is the graphics card's. */
const PIECES = 0.7;

/**
 * How far a room is on its way: counts what it waits for, and says once when all of it is here. A room may ask for more
 * while the first pieces arrive, so "all here" counts only when it has held for a moment. When the pieces are here, the
 * graphics card still has to learn how to draw them: that is the last part of the way.
 */
export class RoomProgress {
  private asked = 0;
  private here = 0;
  private learnt = 0;
  private quietSince = 0;
  private completeSince = 0;
  private lastFrame = 0;
  private firstFrame?: number;
  private done = false;
  private readonly report: (share: number, ready: boolean) => void;

  constructor(report: (share: number, ready: boolean) => void) {
    this.report = report;
  }

  /** Counts a promise in; gives it back unchanged. A failed piece counts as arrived: the room stands without it. */
  wait<T>(piece: Promise<T>): Promise<T> {
    this.asked += 1;
    const arrived = () => {
      this.here += 1;
      this.quietSince = this.completeSince = 0;
      this.say();
    };
    piece.then(arrived, arrived);
    return piece;
  }

  /** Resolves when no piece is missing, or after `patienceMs`: what is still on its way then joins the room later. */
  async pieces(patienceMs: number): Promise<void> {
    const until = performance.now() + patienceMs;
    while (this.here < this.asked && performance.now() < until) await new Promise((r) => setTimeout(r, 40));
  }

  /** How much of the drawing the graphics card has learnt, 0 to 1. */
  learning(part: number): void {
    this.learnt = part;
    this.say();
  }

  private say(): void {
    if (!this.done) this.report(PIECES * (this.here / Math.max(1, this.asked)) + (1 - PIECES) * this.learnt, false);
  }

  /**
   * Called after each drawn frame. The room is ready when nothing has been missing for `calmMs` and the picture runs: the
   * first few frames after new pieces are slow. Nobody waits forever: from the first picture on, 6 s at most for a piece
   * that is still missing, and 2 s for quick frames, which a slow machine never gets.
   */
  drawn(nowMs: number, calmMs = 350): void {
    if (this.done || this.asked === 0) return;
    const hitch = nowMs - this.lastFrame > 120;
    this.lastFrame = nowMs;
    this.firstFrame ??= nowMs;
    if (this.here < this.asked && nowMs - this.firstFrame < 6_000) {
      this.quietSince = this.completeSince = 0;
      return;
    }
    this.completeSince ||= nowMs;
    if (this.quietSince === 0 || hitch) this.quietSince = nowMs;
    if (nowMs - this.quietSince < calmMs && nowMs - this.completeSince < 2_000) return;
    this.done = true;
    this.report(1, true);
  }
}
