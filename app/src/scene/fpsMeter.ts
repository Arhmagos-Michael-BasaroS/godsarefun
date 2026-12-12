/** Averages real frame times. (The motion step is capped at 50 ms, so it cannot be used to measure speed.) */
export class FpsMeter {
  private seconds = 0;
  private frames = 0;
  private readonly windowSec: number;

  constructor(windowSec = 0.4) {
    this.windowSec = windowSec;
  }

  /** Feed one uncapped frame time; gives back the fps when the window is full, otherwise null. */
  frame(rawDtSec: number): number | null {
    this.seconds += rawDtSec;
    this.frames++;
    if (this.seconds < this.windowSec) return null;
    const fps = Math.max(1, Math.round(this.frames / this.seconds));
    this.seconds = 0;
    this.frames = 0;
    return fps;
  }
}
