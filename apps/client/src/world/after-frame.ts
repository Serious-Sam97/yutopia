// What an edit costs spread over the frames after it (docs/plan/122): each job in a task of its own just after a
// frame's drawn, one a frame — the land's blocks marked to be made again, the Grounds' solids, a chunk of the land.
// Laid on the frame that first asked for them, or all after the one frame, they were a frame missed at every publish.
const jobs: [() => void, string][] = [];
let waiting = false;
/** (plan 161) what each job costs, by its queue's name — the long ones found (`__afterFrame` in the page) */
export const afterFrameStats = new Map<string, { n: number; ms: number; max: number }>();
(globalThis as { __afterFrame?: typeof afterFrameStats }).__afterFrame = afterFrameStats;
/** `f` after a frame, the jobs asked before it each after one of their own (a hidden page's: a moment apart — it
 *  draws none). */
export function afterFrame(f: () => void, name = "job") {
  jobs.push([f, name]);
  if (!waiting) next();
}
/** `step` run after the frames, a slice of `budget` ms of it each (a job of the queue's each), till it says it's done. */
export function afterFrameSteps(step: () => boolean, budget = 1.5, name = "steps") {
  const go = () => {
    const t = performance.now();
    do if (step()) return;
    while (performance.now() - t < budget);
    afterFrame(go, name);
  };
  afterFrame(go, name);
}
function next() {
  waiting = true;
  let ran = false;
  const run = () => {
    if (ran) return;
    ran = true;
    waiting = false;
    const job = jobs.shift();
    if (jobs.length) next();
    if (!job) return;
    const t = performance.now();
    job[0]();
    const ms = performance.now() - t;
    let s = afterFrameStats.get(job[1]);
    if (!s) {
      s = { n: 0, ms: 0, max: 0 };
      afterFrameStats.set(job[1], s);
    }
    s.n++;
    s.ms += ms;
    if (ms > s.max) s.max = ms;
  };
  const late = setTimeout(run, 250);
  requestAnimationFrame(() =>
    setTimeout(() => {
      clearTimeout(late);
      run();
    }, 0),
  );
}
