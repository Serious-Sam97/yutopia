// The frame's stages, live, in a corner (docs/plan/38-the-lag.md): loaded while Settings →
// Graphics → Show frame stats is on (WorldView, prefs.perfStats), never shown otherwise.
import { assetsOver, watchAssets } from "@/perf/asset-watch";
import { MemoryCount, type Obj } from "@/perf/memory";
import type { WorldController } from "./controller";
import { PERF_N } from "./perf";
import { report } from "./perf-report";

export function mountPerfOverlay(c: WorldController): () => void {
  const box = document.createElement("pre");
  box.setAttribute("data-perf-overlay", "");
  Object.assign(box.style, {
    position: "fixed",
    left: "8px",
    bottom: "8px",
    zIndex: "2147483000",
    margin: "0",
    padding: "6px 8px",
    font: "11px/1.35 ui-monospace, Menlo, monospace",
    color: "#e8f0e8",
    background: "rgba(10,12,14,0.78)",
    borderRadius: "6px",
    pointerEvents: "none",
    whiteSpace: "pre",
  });
  document.body.appendChild(box);
  // (plan 161 phase 9: what's over a budget — a kind's memory, a file loaded — in red under the rest)
  const text = document.createElement("div");
  const red = document.createElement("div");
  red.style.color = "#ff7a6b";
  box.append(text, red);
  watchAssets();
  // (plan 161 phase 8: the arrays held, by kind, against their budgets — a walk of everything: every 5 s)
  let mem = "";
  let memAt = 0;
  let held: typeof import("./look/life-people") | null = null;
  void import("./look/life-people").then((m) => {
    held = m;
  });
  const memory = () => {
    const tp = c.tp;
    if (!tp) return "";
    const n = new MemoryCount();
    n.tree("storeys", tp.world.root as unknown as Obj);
    for (const f of tp.floors.values()) n.tree("storeys", f.world.root as unknown as Obj);
    n.tree("outdoors", tp.around.root as unknown as Obj);
    for (const p of tp.people3.values()) n.tree("people", p.root as unknown as Obj);
    n.tree("cars", c.cars?.root as unknown as Obj);
    held?.eachHeldPart((p) => {
      n.geometry("templates", p.geometry as unknown as Obj["geometry"]);
      n.material("templates", p.material);
    });
    n.tree("other", tp.scene as unknown as Obj);
    return `MB ${n.line()}`;
  };
  const show = () => {
    const r = report(c.framePerf);
    const row = ([k, v]: [string, (typeof r.stages)[string]]) =>
      `${k.padEnd(11)} ${v.med.toFixed(2).padStart(6)} ${v.p95.toFixed(2).padStart(6)} ${v.worst.toFixed(1).padStart(6)}`;
    const all = Object.entries(r.stages).sort((a, b) => b[1].avg - a[1].avg);
    // (plan 161: tp.frame's own laps under it, ` ·` in front — they're inside it, not beside it)
    const rows = all.filter(([k]) => !k.startsWith("tp:")).map(row);
    const subs = all.filter(([k]) => k.startsWith("tp:")).map(([k, v]) => row([` · ${k.slice(3)}`, v]));
    // the draws (every pass of the last frame), what the scene holds, the programs; a count of the scene's objects
    // each half second (a walk of it: only while this is shown)
    const tp = c.tp;
    let objs = 0;
    let seen = 0;
    tp?.scene.traverse((o) => {
      objs++;
      if (o.visible) seen++;
    });
    const R = tp?.renderer;
    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    // (fps now: the frames of the last second — the ring's 600 are 10 s at 60 fps, 30 s at 20: the loading's slow
    // frames read low for that long after it lifted, the number crawling up — the user, 2026-11-15)
    const g = c.framePerf.gap;
    let ms = 0;
    let n = 0;
    for (let k = 1; k <= g.n && ms < 1000; k++) {
      ms += g.v[(g.i - k + PERF_N) % PERF_N];
      n++;
    }
    const fps = ms > 0 ? (n * 1000) / ms : 0;
    const now = performance.now();
    if (now - memAt > 5000) {
      memAt = now;
      mem = memory();
    }
    const a = assetsOver();
    const worst = a.over[0];
    const memOver = mem.includes("!")
      ? mem
          .split("  ")
          .filter((x) => x.endsWith("!"))
          .map((x) => x.replace(/^MB /, ""))
          .join("  ")
      : "";
    red.textContent = [
      memOver ? `memory over: ${memOver}` : "",
      a.over.length
        ? `assets over budget: ${a.over.length} of ${a.checked} loaded — ${worst.url.replace(/^.*\/life\//, "")}: ${worst.breaks.join(", ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    text.textContent = [
      `${fps.toFixed(0)} fps  gap p95 ${r.gap.p95} worst ${r.gap.worst}`,
      `frame ${r.frame.med} / ${r.frame.p95} / ${r.frame.worst} ms`,
      `long tasks ${r.longTasks.n} (worst ${r.longTasks.worst} ms)`,
      tp
        ? `draws ${tp.drawsLast}  objects ${objs} (${seen} visible)  programs ${R?.info.programs?.length ?? 0}  geo ${R?.info.memory.geometries ?? 0}  tex ${R?.info.memory.textures ?? 0}`
        : "",
      heap ? `heap ${Math.round(heap / 1048576)} MB` : "",
      mem,
      `${"stage".padEnd(11)}    med    p95  worst`,
      ...rows,
      ...subs,
    ]
      .filter(Boolean)
      .join("\n");
  };
  const timer = setInterval(show, 500);
  return () => {
    clearInterval(timer);
    box.remove();
  };
}
