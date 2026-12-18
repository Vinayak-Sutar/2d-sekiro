/**
 * Fixed-timestep loop: simulation always advances in 1/60 s steps (frame-exact combat windows),
 * rendering interpolates between steps so motion stays smooth on 120/144 Hz displays.
 * `timeScale()` lets slow motion stretch real time without changing the step size.
 */
export const STEP = 1 / 60;

export function runLoop(opts: {
  timeScale: (realDt: number) => number;
  step: () => void;
  render: (alpha: number, realDt: number) => void;
}) {
  let last = performance.now();
  let acc = 0;
  const frame = (now: number) => {
    const realDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += realDt * opts.timeScale(realDt);
    let steps = 0;
    while (acc >= STEP && steps < 6) {
      opts.step();
      acc -= STEP;
      steps++;
    }
    if (steps >= 6) acc = 0;
    opts.render(acc / STEP, realDt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
