/* biome-ignore-all lint/suspicious/noExplicitAny: a bench reading the page's hooks and the browser's trace */
// The frame budget's bench (docs/plan/161-the-frame-budget.md, phase 0): every setting at every place, against the
// budgets in src/perf/budgets.ts — a table of numbers and what broke. On a PROD build (`NEXT_DIST_DIR=.next-prod pnpm
// build`, `next start -p 3107`; or the source-mapped one: `YUTOPIA_SOURCEMAPS=1 NEXT_DIST_DIR=.next-prof pnpm build`,
// :3110 — then the long frames read as files and lines), as Bia, the dev world as it is.
//
//   node --experimental-strip-types e2e/frame-budget.mts
//
// Each setting (SETTINGS: high, m1, medium120 — see budgets.ts) in its own browser, uncapped by the browser and
// capped by the game (its own maxFps: 60 or 120, as a player has it). At each place (PLACES):
//   lot, lawn, woods, town   still SECS s, then walking SECS s (a small square round where I landed)
//   crowd                    20 people (dev-world bots) stood round me at the car park, still
//   drive                    the long road at 120 km/h (teleports every 100 ms: the stream reads it as speed)
// a window: fps, the main thread's frame (median, p95), the GPU process's ms a frame (browser trace), frames over
// 50 ms, draws (every pass), objects, programs (and new ones), heap; tp.frame's own laps (tp:people, tp:cloth…).
// Then (high only, TOUR=0 to skip) the tour: every place in turn, as a player goes, each frame over 50 ms with the
// scripts in it (long-animation-frame); and (IDLE=0 to skip) idle: no input for 12 s — the cap it drops to, the GPU.
//
//   URL (http://localhost:3107) DIST (.next-prod: where the build's chunks and maps are) SETTINGS (high,m1,medium120)
//   PLACES (lot,lawn,woods,town,crowd,drive) SECS (3) TOUR (1) IDLE (1) OUT (/tmp/frame-budget) LABEL (a name for
//   this run: the JSON's file name) CROWD (20) RING (2,1: the crowd's nearest ring and the step to the next, m) SETTLE (8000: ms landed before a window — longer lets storeys and land stream in
//   first, which on the M1 proxy can still be running at 8 s)
// Writes OUT/<LABEL>.json; prints the table and the breaks. A few minutes a setting.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { type Browser, type CDPSession, chromium, type Page, request } from "@playwright/test";
import { SPINE } from "@yutopia/shared/longroad";
import { Client, type Room } from "colyseus.js";
import {
  type Break,
  BUDGETS,
  check,
  IDLE,
  LOAD,
  type Measure,
  SETTINGS,
  type Setting,
  said,
} from "../src/perf/budgets.ts";

const base = process.env.URL ?? "http://localhost:3107";
const API = process.env.YUTOPIA_E2E_API ?? "http://localhost:8100";
const WORLD = process.env.YUTOPIA_WORLD_WS ?? "ws://localhost:2567";
const DIST = process.env.DIST ?? ".next-prod";
const SECS = Number(process.env.SECS ?? 3);
const SETTLE = Number(process.env.SETTLE ?? 8000);
const OUT = process.env.OUT ?? "/tmp/frame-budget";
const LABEL = process.env.LABEL ?? new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
/** (plan 162 phase 10) SHOTS=1: the view at each place saved after its window, OUT/<LABEL>-<setting>-<place>.png — two
 *  builds' runs side by side */
const SHOTS = process.env.SHOTS === "1";
/** (plan 165) the way the camera faces at the still places, in half turns (the old look: -0.75) */
const YAW = Number(process.env.YAW ?? -0.75);
const shot = async (page: Page, s: string, place: string) => {
  if (SHOTS) await page.screenshot({ path: `${OUT}/${LABEL}-${s}-${place}.png` }).catch(() => {});
};
/** (plan 162) a kind of mesh not drawn — its geometry's draw range emptied, again every 200 ms for what arrives. Three's
 *  per-draw work on the CPU stays: what it measures is the GPU's. */
const knock = (test: string): [string, string] => [
  `(() => { const w = window; const sc = __yutopia.tp.scene; w.__kn = new Set(); const t = (o) => { ${test} };
    const f = () => sc.traverse((o) => { if (o.isMesh && t(o) && o.geometry.drawRange.count !== 0) { w.__kn.add(o.geometry); o.geometry.setDrawRange(0, 0); } });
    f(); w.__knT = setInterval(f, 200); })()`,
  `(() => { const w = window; clearInterval(w.__knT); for (const g of w.__kn) g.setDrawRange(0, Infinity); })()`,
];
const underCar = "for (let p = o; p; p = p.parent) if (/^car:/.test(p.name)) return true; return false;";
/** (plan 163) a mesh's census name: its top-level scene group's name (or type), then the next level's, "a/b" */
const groupOf = `const tp0 = __yutopia.tp; const L = (window.__gl ??= (() => { const L = new Map();
    const tops = new Set(tp0.scene.children); const see = (o, k) => { if (o && o.isObject3D && tops.has(o) && !L.has(o)) L.set(o, k); };
    for (const k of Object.keys(tp0)) { let v; try { v = tp0[k]; } catch { continue; } see(v, k); see(v?.root, k); }
    for (const k of Object.keys(tp0)) { let v; try { v = tp0[k]; } catch { continue; } if (!v || typeof v !== "object") continue;
      see(v, k); if (v.isObject3D) continue; for (const k2 of Object.keys(v)) { let w; try { w = v[k2]; } catch { continue; }
        see(w, k2 === "root" ? k : k + "." + k2); if (w && typeof w === "object" && !w.isObject3D && !Array.isArray(w)) see(w.root, k + "." + k2); } }
    return L; })());
  const nm = (p) => (p.name || p.type).replace(/[:#@].*$/, "").replace(/-?[0-9]+$/, "");
  const g = (o) => { const ch = []; for (let p = o; p && p.parent; p = p.parent) ch.push(p); ch.reverse(); if (!ch.length) return "?";
    const top = L.get(ch[0]) ?? nm(ch[0]); const sub = ch.slice(1).find((p) => p.name); const mt = Array.isArray(o.material) ? o.material[0] : o.material; const fl = (mt?.map ? "+map" : "") + (mt?.vertexColors ? "+vc" : "") + (o.isInstancedMesh ? "+inst" : "") + (mt?.alphaTest ? "+cut" : "") + (mt?.transparent ? "+clear" : "") + (o.userData?.pool ? "+pool" : "") + (o.userData?.card ? "+card" : "");
    return top + "/" + (sub ? nm(sub) : "m:" + (mt?.name || mt?.type || "-").replace(/[0-9]+/g, "").replace(/^Mesh|Material$/g, "") + fl); };`;
/** (TRY=census, plan 163) every draw in the window counted by group, main and shadow passes apart: draws, triangles
 *  (instances and draw range counted) and materials, printed as `census {...}` when the window ends */
const census: [string, string] = [
  `(() => { const r = __yutopia.tp.renderer; ${groupOf} const C = (window.__cs = { frames: 0, by: {} });
    const raf = () => { C.frames++; C.raf = requestAnimationFrame(raf); }; raf();
    r.__rbd = r.renderBufferDirect; r.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) {
      const rt = r.getRenderTarget(); const pass = rt && rt.depthTexture == null && cam.isOrthographicCamera ? "shadow" : rt && /shadow/i.test(rt.texture?.name ?? "") ? "shadow" : (mat.isMeshDepthMaterial || mat.isMeshDistanceMaterial || /depth|shadow/i.test(mat.name ?? "")) ? "shadow" : "main";
      const k = g(obj) + " " + pass; const e = (C.by[k] ??= { draws: 0, tris: 0, mats: new Set() });
      const ix = geo.index ? geo.index.count : geo.attributes.position?.count ?? 0;
      const n = Math.min(ix, geo.drawRange.count) / 3; const inst = obj.isInstancedMesh ? obj.count : geo.isInstancedBufferGeometry ? geo.instanceCount : 1;
      e.draws++; e.tris += n * (grp ? 1 : inst); e.mats.add(mat.uuid);
      return r.__rbd.call(this, cam, sc, geo, mat, obj, grp); }; })()`,
  `(() => { const r = __yutopia.tp.renderer; r.renderBufferDirect = r.__rbd; const C = window.__cs; cancelAnimationFrame(C.raf);
    const out = Object.entries(C.by).map(([k, e]) => [k, Math.round(e.draws / C.frames), Math.round(e.tris / C.frames), e.mats.size])
      .sort((a, b) => b[2] - a[2]).slice(0, 60);
    return "census " + JSON.stringify({ frames: C.frames, out }); })()`,
];
/** (TRY) a part of the frame switched off, and back on: [on, off] as page scripts. Plan 162's knock-outs (no…: a kind
 *  of asset not drawn) at the still places and the crowd; `none` a plain window between them —
 *  TRY=none,noshoes,none,nohair,none,nogarments,none,nopeople,none,nocars */
const TRIES: Record<string, [string, string]> = {
  none: ["0", "0"],
  noshoes: knock("return /^life-wear-shoes-/.test(o.name);"),
  nohair: knock("return /^life-wear-hair-/.test(o.name);"),
  nohats: knock("return /^life-wear-hat-/.test(o.name);"),
  nogarments: knock("return /^life-wear-(top|bottom|outer)-/.test(o.name);"),
  nopeople: knock("return /^life-/.test(o.name);"),
  nocars: knock(underCar),
  noshadow: ["__yutopia.tp.renderer.shadowMap.enabled = false", "__yutopia.tp.renderer.shadowMap.enabled = true"],
  shadowkept: [
    "__yutopia.tp.renderer.shadowMap.autoUpdate = false",
    "__yutopia.tp.renderer.shadowMap.autoUpdate = true",
  ],
  ratio1: [
    "(() => { const tp = __yutopia.tp; tp.ratioNow = () => 1; tp.resize(); })()",
    "(() => { const tp = __yutopia.tp; delete tp.ratioNow; tp.resize(); })()",
  ],
  cap120: [
    "(() => { const q = __yutopia.quality; q._cap = q.fpsCap; q.fpsCap = () => 120; })()",
    "(() => { const q = __yutopia.quality; q.fpsCap = q._cap; })()",
  ],
  cap0: [
    "(() => { const q = __yutopia.quality; q._cap = q.fpsCap; q.fpsCap = () => 0; })()",
    "(() => { const q = __yutopia.quality; q.fpsCap = q._cap; })()",
  ],
  gap: [
    "window.__gaps = []; (function g(t0){ requestAnimationFrame((t) => { window.__gaps.push(Math.round(t - t0)); if (window.__gaps.length < 400) g(t); }); })(performance.now())",
    "console.log('gaps', JSON.stringify(window.__gaps.slice(0, 80)), 'rafGap', __yutopia.rafGap)",
  ],
  nopost: [
    "(() => { const tp = __yutopia.tp; tp._post = tp.post; tp.post = null; })()",
    "__yutopia.tp.post = __yutopia.tp._post",
  ],
  census: [census[0], census[1]],
  // (plan 165) the bound of leaving out what's hidden: two frames with a samples-passed count round every one of the
  // view's draws, and what put no pixel on screen in either is not drawn for the view from then on (shown again for
  // the shadow pass and after the frame, as the view's own hiding is) — a still only: it is this eye's hidden set
  occluded: [
    `(async () => { const tp = __yutopia.tp, R = tp.renderer, gl = R.getContext(), orig = R.renderBufferDirect.bind(R);
      const raf = () => new Promise((r) => requestAnimationFrame(r)); const seen = new Map();
      for (let k = 0; k < 2; k++) { const rec = [];
        R.renderBufferDirect = (cam, scene, geo, mat, obj, group) => {
          if (cam !== tp.camera || mat.isMeshDepthMaterial || mat.isMeshDistanceMaterial) return orig(cam, scene, geo, mat, obj, group);
          const q = gl.createQuery(); gl.beginQuery(gl.ANY_SAMPLES_PASSED, q); orig(cam, scene, geo, mat, obj, group); gl.endQuery(gl.ANY_SAMPLES_PASSED);
          rec.push([q, obj]); };
        await raf(); rec.length = 0; await raf(); await raf(); R.renderBufferDirect = orig;
        await new Promise((r) => setTimeout(r, 400));
        for (const [q, o] of rec) { const v = gl.getQueryParameter(q, gl.QUERY_RESULT); gl.deleteQuery(q); const t = seen.get(o) ?? [0, 0]; t[0]++; if (v) t[1]++; seen.set(o, t); } }
      const hid = []; let draws = 0; for (const [o, t] of seen) { draws += t[0] / 2; if (!t[1]) hid.push(o); }
      const w = window; w.__occ = { hid, draws: Math.round(draws), was: tp.scene.onBeforeRender };
      tp.scene.onBeforeRender = function (r, s, cam, rt) { w.__occ.was.call(this, r, s, cam, rt);
        if (cam !== tp.camera) return; for (const o of hid) if (o.visible) { o.visible = false; tp.culling.viewHid.push(o); } }; })()`,
    "(() => { const o = window.__occ; __yutopia.tp.scene.onBeforeRender = o.was; return 'occluded: ' + o.hid.length + ' things of ~' + o.draws + ' draws not drawn'; })()",
  ],
  // (plan 166 phase 0) the try of asking the picture: every drawn opaque thing with a box of its own asked of the
  // frame's finished depth (at its first see-through draw: its box drawn, nothing written, an occlusion query) —
  // one seen, every 8th frame; one hidden, every frame, eight to a query — the answers read the frame after, and what
  // passed nothing not drawn for my view (shown for the shadow pass, as the view's own hiding is). No answer: drawn.
  occq: [
    `(() => { const w = window, tp = __yutopia.tp, R = tp.renderer, gl = R.getContext(), C = tp.culling;
      const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); return x; };
      const v0 = gl.getParameter(gl.VERTEX_ARRAY_BINDING), b0 = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, "#version 300 es\\nin vec3 p; uniform mat4 m; void main() { gl_Position = m * vec4(p, 1.0); }"));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, "#version 300 es\\nprecision lowp float; out vec4 o; void main() { o = vec4(1.0); }"));
      gl.bindAttribLocation(prog, 0, "p"); gl.linkProgram(prog); const um = gl.getUniformLocation(prog, "m");
      const q8 = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]], f6 = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]], tri = [];
      for (const [a, b, c, d] of f6) for (const i of [a, c, b, a, d, c]) tri.push(...q8[i]);
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tri), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(v0); gl.bindBuffer(gl.ARRAY_BUFFER, b0);
      const MODE = gl.ANY_SAMPLES_PASSED_CONSERVATIVE, pool = [], VP = new Float64Array(16), M = new Float32Array(16);
      const st = { frames: 0, queries: 0, hid: 0, late: 0, reveals: 0, asked: 0, askMs: 0, readMs: 0 };
      const o = w.__oq = { st, orig: R.renderBufferDirect.bind(R), was: tp.scene.onBeforeRender, units: [], marked: [] };
      let frame = 0, main = false, asked = false, pending = null; const drawnNow = []; let hidden = [];
      const box = (u) => { const ob = u.o; if (u.ball) { const b = ob.userData.ball, r = b ? b[3] : 0; u.at = frame;
          if (!(r > 0)) { u.x0 = u.y0 = u.z0 = -1e9; u.x1 = u.y1 = u.z1 = 1e9; return true; }
          u.x0 = b[0] - r; u.y0 = b[1] - r; u.z0 = b[2] - r; u.x1 = b[0] + r; u.y1 = b[1] + r; u.z1 = b[2] + r; return true; }
        const bb = ob.isInstancedMesh ? (ob.boundingBox ?? (ob.computeBoundingBox(), ob.boundingBox)) : (ob.geometry.boundingBox ?? (ob.geometry.computeBoundingBox(), ob.geometry.boundingBox));
        if (!bb || bb.isEmpty()) return false; const m = ob.matrixWorld.elements; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
        for (let i = 0; i < 8; i++) { const x = i & 1 ? bb.max.x : bb.min.x, y = i & 2 ? bb.max.y : bb.min.y, z = i & 4 ? bb.max.z : bb.min.z;
          const wx = m[0] * x + m[4] * y + m[8] * z + m[12], wy = m[1] * x + m[5] * y + m[9] * z + m[13], wz = m[2] * x + m[6] * y + m[10] * z + m[14];
          if (wx < x0) x0 = wx; if (wx > x1) x1 = wx; if (wy < y0) y0 = wy; if (wy > y1) y1 = wy; if (wz < z0) z0 = wz; if (wz > z1) z1 = wz; }
        const px = 0.05 + (x1 - x0) * 0.01, py = 0.05 + (y1 - y0) * 0.01, pz = 0.05 + (z1 - z0) * 0.01;
        u.x0 = x0 - px; u.y0 = y0 - py; u.z0 = z0 - pz; u.x1 = x1 + px; u.y1 = y1 + py; u.z1 = z1 + pz; u.mx = m[12]; u.my = m[13]; u.mz = m[14]; u.at = frame; return true; };
      const make = (ob) => { if (!ob.isMesh) return null;
        // (a person, an animal: the ball its root gave this frame — plan 165's — asked for all of it)
        if (ob.isSkinnedMesh) { let r = ob.parent; while (r && !r.userData.ball) r = r.parent; if (!r) return null;
          if (!r.__u) { r.__u = { o: r, ball: true, due: (Math.random() * 8) | 0, hid: false, ans: 0, at: 0, f: 0, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, mx: 0, my: 0, mz: 0 }; o.units.push(r.__u); o.marked.push(r); }
          return r.__u; }
        if (!ob.frustumCulled) return null;
        const u = { o: ob, ball: false, due: (Math.random() * 8) | 0, hid: false, ans: 0, at: 0, f: 0, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, mx: 0, my: 0, mz: 0 }; if (!box(u)) return null; o.units.push(u); return u; };
      const fresh = (u) => { if (u.ball) return box(u); const m = u.o.matrixWorld.elements; if (m[12] !== u.mx || m[13] !== u.my || m[14] !== u.mz || frame - u.at > 90) box(u); };
      const draw = (u) => { const sx = u.x1 - u.x0, sy = u.y1 - u.y0, sz = u.z1 - u.z0;
        for (let r = 0; r < 4; r++) { M[r] = VP[r] * sx; M[4 + r] = VP[4 + r] * sy; M[8 + r] = VP[8 + r] * sz; M[12 + r] = VP[r] * u.x0 + VP[4 + r] * u.y0 + VP[8 + r] * u.z0 + VP[12 + r]; }
        gl.uniformMatrix4fv(um, false, M); gl.drawArrays(gl.TRIANGLES, 0, 36); };
      const ask = (cam) => { const t0 = performance.now(); const E = cam.matrixWorld.elements, ex = E[12], ey = E[13], ez = E[14];
        const P = cam.projectionMatrix.elements, V = cam.matrixWorldInverse.elements;
        for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) VP[c * 4 + r] = P[r] * V[c * 4] + P[4 + r] * V[c * 4 + 1] + P[8 + r] * V[c * 4 + 2] + P[12 + r] * V[c * 4 + 3];
        const near = (u) => ex > u.x0 - 1 && ex < u.x1 + 1 && ey > u.y0 - 1 && ey < u.y1 + 1 && ez > u.z0 - 1 && ez < u.z1 + 1;
        const batch = { q: [], who: [], frame };
        // the seen whose turn it is, one by one
        const one = []; for (const u of drawnNow) { if (((frame + u.due) & 7) !== 0 && u.ans !== -1) continue; fresh(u); if (near(u)) { u.ans = 0; continue; } one.push(u); }
        // the hidden, eight to a query (one the eye has come to: seen)
        const groups = []; let g = null; for (const u of hidden) { fresh(u); if (near(u)) continue; if (!g || g.length === 8) groups.push(g = []); g.push(u); }
        if (!one.length && !groups.length) { pending = batch; st.askMs += performance.now() - t0; return; }
        const pv = gl.getParameter(gl.VERTEX_ARRAY_BINDING), pp = gl.getParameter(gl.CURRENT_PROGRAM);
        R.state.buffers.color.setMask(false); R.state.buffers.depth.setMask(false); R.state.buffers.depth.setTest(true); R.state.buffers.depth.setFunc(3); R.state.disable(gl.CULL_FACE); R.state.setPolygonOffset(false);
        gl.useProgram(prog); gl.bindVertexArray(vao);
        for (const u of one) { const q = pool.pop() ?? gl.createQuery(); gl.beginQuery(MODE, q); draw(u); gl.endQuery(MODE); batch.q.push(q); batch.who.push(u); }
        for (const gr of groups) { const q = pool.pop() ?? gl.createQuery(); gl.beginQuery(MODE, q); for (const u of gr) draw(u); gl.endQuery(MODE); batch.q.push(q); batch.who.push(gr); }
        gl.bindVertexArray(pv); gl.useProgram(pp);
        pending = batch; st.queries += batch.q.length; st.asked += one.length; st.askMs += performance.now() - t0; };
      // the answers of the frame before: who's hidden for this one
      const read = () => { const t0 = performance.now(); const b = pending; pending = null; const next = [];
        if (b && b.q.length) { const ok = b.frame === frame - 1 && gl.getQueryParameter(b.q[b.q.length - 1], gl.QUERY_RESULT_AVAILABLE);
          if (!ok) st.late++;
          for (let i = 0; i < b.q.length; i++) { const seen = !ok || gl.getQueryParameter(b.q[i], gl.QUERY_RESULT); pool.push(b.q[i]); const x = b.who[i];
            if (Array.isArray(x)) { for (const u of x) { if (seen) { u.hid = false; u.ans = -1; st.reveals++; } else next.push(u); } }
            else if (seen) { x.hid = false; x.ans = 0; } else { x.hid = true; x.ans = 1; next.push(x); } } }
        // (a hidden one not asked again — the eye came to it — is seen)
        hidden = next; st.readMs += performance.now() - t0; };
      tp.scene.onBeforeRender = function (r, s, cam, rt) { o.was.call(this, r, s, cam, rt);
        main = cam === tp.camera && !tp.mainEnd; if (!main) return;
        frame++; asked = false; drawnNow.length = 0; read(); st.frames++;
        for (const u of hidden) { const ob = u.o; if (ob.visible && ob.parent) { ob.visible = false; C.viewHid.push(ob); st.hid++; } } };
      R.renderBufferDirect = (cam, scene, geo, mat, ob, group) => {
        if (main && cam === tp.camera && !mat.isMeshDepthMaterial && !mat.isMeshDistanceMaterial) {
          if (!mat.transparent) { if (ob.__f !== frame) { ob.__f = frame; let u = ob.__u; if (u === undefined) { u = ob.__u = make(ob); o.marked.push(ob); } if (u && u.f !== frame) { u.f = frame; drawnNow.push(u); } } }
          else if (!asked) { asked = true; ask(cam); } }
        return o.orig(cam, scene, geo, mat, ob, group); }; })()`,
    "(() => { const o = window.__oq, tp = __yutopia.tp, s = o.st, f = Math.max(1, s.frames); tp.scene.onBeforeRender = o.was; tp.renderer.renderBufferDirect = o.orig; for (const ob of o.marked) delete ob.__u; return 'occq: ' + (s.hid / f).toFixed(0) + ' things hidden a frame, ' + (s.queries / f).toFixed(0) + ' queries a frame (' + (s.asked / f).toFixed(0) + ' of them one seen thing), ' + (s.reveals / f).toFixed(1) + ' shown again a frame, answers late ' + s.late + ' of ' + s.frames + ' frames; asking ' + (s.askMs / f).toFixed(2) + ' ms, reading ' + (s.readMs / f).toFixed(2) + ' ms a frame'; })()",
  ],
};
/** (TRY=no@<re>) every mesh under a top-level scene group whose census name matches <re> not drawn */
for (const k of (process.env.TRY ?? "").split(",")) {
  // (hide@<re>: the same meshes made invisible — three's per-draw work on the CPU gone too, what the M1's main thread pays)
  if (k.startsWith("hide@"))
    TRIES[k] = [
      `(() => { ${groupOf} const re = new RegExp(${JSON.stringify(k.slice(5))}); const w = window; w.__hd = new Set();
      const f = () => __yutopia.tp.scene.traverse((o) => { if (o.isMesh && o.visible && re.test(g(o))) { w.__hd.add(o); o.visible = false; } });
      f(); w.__hdT = setInterval(f, 200); })()`,
      "(() => { clearInterval(window.__hdT); for (const o of window.__hd) o.visible = true; })()",
    ];
  if (k.startsWith("no@")) TRIES[k] = knock(`${groupOf} return new RegExp(${JSON.stringify(k.slice(3))}).test(g(o));`);
}
const TRY = (process.env.TRY ?? "").split(",").filter((k) => k in TRIES);
const RUN = (process.env.SETTINGS ?? "high,m1,medium120").split(",").filter((s) => s in SETTINGS) as Setting[];
const SPOTS: Record<string, { x: number; y: number; level: number }> = {
  lot: { x: -24, y: 18, level: 0 }, // the car park, outdoors
  lawn: { x: -80, y: 22, level: 0 },
  woods: { x: -180, y: 22, level: 0 },
  town: { x: 400, y: -405, level: 0 }, // Main Street, parked cars both sides
};
const PLACES = (process.env.PLACES ?? "lot,lawn,woods,town,crowd,drive").split(",");
const GPU = ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-precise-memory-info"];
const UNCAPPED = ["--disable-gpu-vsync", "--disable-frame-rate-limit"];
mkdirSync(OUT, { recursive: true });
// (the crowd's bots decode the room as colyseus.js does — its "refId not found" on a removed NPC is theirs, not ours)
const said0 = console.error;
console.error = (...a: unknown[]) => {
  if (!/refId/.test(String(a[0]))) said0(...a);
};

// ── the world
let tok = "";
async function login() {
  if (tok) return tok;
  const ctx = await request.newContext();
  const r = await ctx.post(`${API}/api/login`, {
    data: { email: "bia@yutopia.test", password: "yutopia-demo" },
    headers: { Accept: "application/json" },
  });
  tok = (await r.json()).token;
  return tok;
}

async function open(browser: Browser, s: Setting) {
  const t = await login();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  page.on("pageerror", (e) => {
    if (!/read only property/.test(e.message)) console.log(`  (page error: ${e.message.slice(0, 160)})`);
  });
  await page.addInitScript(
    ([t, q, f]) => {
      localStorage.setItem("yutopia:token", t as string);
      localStorage.setItem("yutopia:prefs", JSON.stringify({ quality: q, view: "3p", cam3p: "chase", maxFps: f }));
    },
    [t, SETTINGS[s].quality, SETTINGS[s].cap] as const,
  );
  // (SERVE_FROM=<a public/ dir> SERVE_RE=<regex>: the matching files served from there instead — another build's
  // assets under this build's code, to tell which change a frame's cost is)
  if (process.env.SERVE_FROM && process.env.SERVE_RE) {
    const re = new RegExp(process.env.SERVE_RE);
    await page.route(
      (u) => re.test(u.pathname),
      (r) => {
        const f = join(process.env.SERVE_FROM as string, new URL(r.request().url()).pathname);
        return existsSync(f)
          ? r.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(f) })
          : r.continue();
      },
    );
  }
  const cdp = await page.context().newCDPSession(page);
  const t0 = Date.now();
  await page.goto(`${base}/${process.env.QS ?? ""}`);
  await page.waitForFunction(
    () => (window as any).__hud?.get().phase === "ready" && !(window as any).__hud.get().loading?.on,
    null,
    { timeout: 300_000 },
  );
  const readyMs = Date.now() - t0;
  // (the CPU slowed after the load: the load's own time is the machine's, the play's the proxy's)
  if (SETTINGS[s].cpu !== 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: SETTINGS[s].cpu });
  return { page, cdp, readyMs };
}

/** There, landed, the clock at 13:00 (the same light every run), the game told I'm active (no idle cap). */
async function goTo(page: Page, at: { x: number; y: number; level: number }, settle = SETTLE) {
  await page.evaluate((p) => (window as any).__yutopia.teleport(p), at);
  await page
    .waitForFunction(
      (p) => {
        const t = (window as any).__yutopia.meAt();
        return Math.hypot(t.x - p.x, t.y - p.y) < 2;
      },
      at,
      { timeout: 20_000 },
    )
    .catch(() => console.log("  (never arrived)"));
  await page.waitForTimeout(settle);
  await noon(page);
  await aim(page);
}
/** (plan 161 phase 3) the camera the same way every run — the iso's old look, a little down — : where it faced last
 *  run to run, a place's draws were 500 one run and 1,700 the next */
const aim = (page: Page) =>
  page.evaluate((yaw) => {
    const tp = (window as any).__yutopia.tp;
    if (!tp) return;
    tp.yaw = Math.PI * yaw;
    tp.pitch = 0.25;
  }, YAW);
const noon = (page: Page) =>
  page.evaluate(() => {
    const c = (window as any).__yutopia;
    c.updateNight = () => {};
    c.hour = 13;
    c.model.setClock(13);
    c.tp?.setHour(13);
    c.activeAt = performance.now() + 1e9;
  });

async function pace(page: Page) {
  await page.evaluate(() => {
    const c = (window as any).__yutopia;
    const from = c.meAt();
    const pts = [
      { x: from.x + 10, y: from.y },
      { x: from.x + 10, y: from.y + 8 },
      { x: from.x - 6, y: from.y + 8 },
      from,
    ];
    let i = 0;
    c.walkTo(pts[0]);
    (window as any).__pace = setInterval(() => {
      if (!c.path?.length) {
        i = (i + 1) % pts.length;
        c.walkTo(pts[i]);
      }
    }, 250);
  });
}
const stopPace = (page: Page) => page.evaluate(() => clearInterval((window as any).__pace));

// 20 people round me (the dev world-server's `bot:` tokens), a ring 2–6 m out — (plan 164) CROWD=<n>, RING=<nearest m>,<step m>
// (four rings: RING=6,1.7 is 6–11 m, where people stand in a street or a match)
const CROWD = Number(process.env.CROWD ?? 20);
const [RING0, RING_STEP] = (process.env.RING ?? "2,1").split(",").map(Number);
async function crowd(page: Page, n: number): Promise<Room[]> {
  const me = await page.evaluate(() => {
    const c = (window as any).__yutopia;
    const p = c.room.state.players.get(c.room.sessionId);
    return { x: p.x, y: p.y, z: p.z, l: p.level };
  });
  const from = 940_000 + Math.floor(Math.random() * 50_000);
  const rooms: Room[] = [];
  for (let i = 0; i < n; i++) {
    const r = await new Client(WORLD).joinOrCreate("world", { token: `bot:${from + i}:Bench ${i}` });
    r.onMessage("*", () => {});
    const a = (i / n) * Math.PI * 2;
    const d = RING0 + (i % 4) * RING_STEP;
    let seq = 0;
    const put = () =>
      r.send("pos", {
        x: me.x + Math.cos(a) * d,
        y: me.y + Math.sin(a) * d,
        z: me.z,
        l: me.l,
        a: 0,
        seq: ++seq,
        mv: 0,
        yaw: Math.round(((a + Math.PI) / (Math.PI * 2)) * 256) & 255,
        pitch: 0,
        mt: Date.now() >>> 0,
      });
    put();
    setTimeout(put, 600);
    rooms.push(r);
  }
  return rooms;
}

// the long road by length
const cum = [0];
for (let i = 1; i < SPINE.length; i++)
  cum.push(cum[i - 1] + Math.hypot(SPINE[i][0] - SPINE[i - 1][0], SPINE[i][1] - SPINE[i - 1][1]));
const ROAD_M = cum[cum.length - 1];
function along(m: number) {
  const t = Math.max(0, Math.min(ROAD_M, m));
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= t) lo = mid;
    else hi = mid;
  }
  const f = (t - cum[lo]) / (cum[hi] - cum[lo] || 1);
  return { x: SPINE[lo][0] + (SPINE[hi][0] - SPINE[lo][0]) * f, y: SPINE[lo][1] + (SPINE[hi][1] - SPINE[lo][1]) * f };
}
/** Along the long road at `kmh` from `from` m, while `on()`. */
async function driving(page: Page, kmh: number, from: number, on: () => boolean) {
  const t0 = Date.now();
  while (on()) {
    const m = from + (kmh / 3.6) * ((Date.now() - t0) / 1000);
    await page.evaluate((p) => (window as any).__yutopia.teleport(p), { ...along(m), level: 0 });
    await page.waitForTimeout(100);
  }
}

// ── one window measured
interface Window extends Measure {
  laps: Record<string, number>;
  gpuBusy: number;
}

/** `ms` of play: the page's own count (frames, the frame timer's stages, draws, the scene) and the GPU process's
 *  busy time from a light browser trace over the same window. */
async function measure(bcdp: CDPSession, page: Page, ms: number, during?: (on: () => boolean) => Promise<void>) {
  const events: any[] = [];
  const got = (d: any) => events.push(...d.value);
  bcdp.on("Tracing.dataCollected", got);
  const done = new Promise<void>((ok) => bcdp.once("Tracing.tracingComplete", () => ok()));
  await bcdp.send("Tracing.start", {
    traceConfig: { includedCategories: ["toplevel", "__metadata"] },
    transferMode: "ReportEvents",
  } as any);
  let going = true;
  const side = during?.(() => going);
  const r = await page.evaluate(async (ms) => {
    const c = (window as any).__yutopia;
    const tp = c.tp;
    const R = tp.renderer;
    await c.perf(true);
    const p0 = R.info.programs?.length ?? 0;
    let n = 0;
    let over = 0;
    let draws = 0;
    let last = performance.now();
    let on = true;
    const t0 = last;
    // (the game's drawn frames — each a new `lastFrame` — not the screen's: a rAF the cap skips draws nothing, and
    // without vsync they come back in a millisecond)
    let seen = c.lastFrame;
    const f = () => {
      if (c.lastFrame !== seen) {
        seen = c.lastFrame;
        const t = performance.now();
        if (t - last > 50) over++;
        last = t;
        n++;
      }
      if (tp.drawsLast > draws) draws = tp.drawsLast;
      if (on) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
    await new Promise((r) => setTimeout(r, ms));
    on = false;
    const p = await c.perf();
    let objects = 0;
    tp.scene.traverse(() => objects++);
    const laps: Record<string, number> = {};
    for (const [k, v] of Object.entries(p.stages as Record<string, { avg: number }>))
      if (k.startsWith("tp:") || k === "tp.frame" || k === "logic") laps[k] = v.avg;
    return {
      fps: +((n * 1000) / (performance.now() - t0)).toFixed(1),
      mainMs: p.frame.med,
      mainP95: p.frame.p95,
      over50: over,
      draws,
      objects,
      programs: R.info.programs?.length ?? 0,
      newPrograms: (R.info.programs?.length ?? 0) - p0,
      heapMB: Math.round(((performance as any).memory?.usedJSHeapSize ?? 0) / 1048576),
      // (plan 161 phase 7: dynamic resolution — the scale drawn at, the GPU's own timed ms a frame)
      scale: tp.dynRes?.scale ?? 1,
      gpuTimed: +(tp.dynRes?.gpuMs ?? 0).toFixed(2),
      laps,
    };
  }, ms);
  going = false;
  await side;
  await bcdp.send("Tracing.end");
  await done;
  bcdp.off("Tracing.dataCollected", got);
  const gpuPid = events.find((e) => e.name === "process_name" && e.args?.name === "GPU Process")?.pid;
  let busy = 0;
  let t0 = Number.POSITIVE_INFINITY;
  let t1 = 0;
  for (const e of events) {
    if (e.ph !== "X" || !e.dur) continue;
    if (e.ts < t0) t0 = e.ts;
    if (e.ts + e.dur > t1) t1 = e.ts + e.dur;
    if (e.pid === gpuPid && (e.name === "ThreadControllerImpl::RunTask" || e.name === "RunTask")) busy += e.dur;
  }
  const frames = Math.max(1, (r.fps * (t1 - t0)) / 1e6);
  return {
    ...r,
    gpuMs: +(busy / 1000 / frames).toFixed(2),
    gpuBusy: +((busy / Math.max(1, t1 - t0)) * 100).toFixed(0),
  } as Window;
}

// ── the long frames, as files and lines (when the build has its maps)
const require = createRequire(import.meta.url);
let SMC: any = null;
try {
  SMC =
    require("../../../node_modules/.pnpm/source-map-js@1.2.2/node_modules/source-map-js/source-map.js").SourceMapConsumer;
} catch {}
const maps = new Map<string, { js: string; c: any } | null>();
function where(url: string, char: number): string {
  const short = `${url.split("/").pop()}:${char}`;
  const m = url.match(/\/_next\/static\/(.+\.js)$/);
  if (!m || !SMC || char < 0) return short;
  if (!maps.has(url)) {
    let v: { js: string; c: any } | null = null;
    try {
      const js = readFileSync(join(DIST, "static", m[1]), "utf8");
      const mm = js.slice(-300).match(/sourceMappingURL=(\S+)/);
      const dir = m[1].split("/").slice(0, -1).join("/");
      const mp = join(DIST, "static", dir, mm ? mm[1] : `${m[1].split("/").pop()}.map`);
      if (existsSync(mp)) v = { js, c: new SMC(JSON.parse(readFileSync(mp, "utf8"))) };
    } catch {}
    maps.set(url, v);
  }
  const v = maps.get(url);
  if (!v) return short;
  let line = 1;
  let col = 0;
  for (let i = 0; i < char && i < v.js.length; i++) {
    if (v.js.charCodeAt(i) === 10) {
      line++;
      col = 0;
    } else col++;
  }
  const p = v.c.originalPositionFor({ line, column: col });
  if (!p?.source) return short;
  const src = String(p.source)
    .replace(/^.*\[project\]\//, "")
    .replace(/^turbopack:\/\/\//, "")
    .replace(/^.*node_modules\/\.pnpm\/[^/]+\/node_modules\//, "nm/")
    .replace(/\?.*$/, "");
  return `${src}:${p.line}${p.name ? ` ${p.name}` : ""}`;
}

/** The tour as a player goes (each place, arriving and walking): every frame over 50 ms (long-animation-frame),
 *  and for the long ones the game's own frame was in, that frame's stages (the frame timer's laps — tp:cloth,
 *  tp:floors…); scripts outside the game's frame (a message, a worker's answer, a timer) by file and line. */
async function tour(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    w.__loaf = [];
    w.__slow = [];
    w.__loafObs?.disconnect();
    w.__loafObs = new PerformanceObserver((l) => {
      for (const e of l.getEntries() as any[])
        if (e.duration > 50)
          w.__loaf.push({
            ms: Math.round(e.duration),
            at: w.__tourAt,
            scripts: (e.scripts ?? [])
              .filter((x: any) => x.invokerType !== "user-callback" || !/FrameRequestCallback/.test(x.invoker))
              .sort((a: any, b: any) => b.duration - a.duration)
              .slice(0, 3)
              .map((x: any) => ({
                ms: Math.round(x.duration),
                fn: x.sourceFunctionName || x.invoker || "",
                url: x.sourceURL || "",
                char: x.sourceCharPosition ?? -1,
              })),
          });
    });
    w.__loafObs.observe({ type: "long-animation-frame", buffered: false });
    // the game's frame timer, its stages a frame (as telemetry.ts counts them)
    const perf = w.__yutopia.framePerf;
    const own = { begin: perf.begin, lap: perf.lap, add: perf.add, end: perf.end };
    const cur = new Map<string, number>();
    let t0 = 0;
    perf.begin = function (this: any) {
      cur.clear();
      t0 = performance.now();
      return own.begin.call(this);
    };
    perf.lap = function (this: any, k: string, from: number) {
      const t = own.lap.call(this, k, from);
      cur.set(k, (cur.get(k) ?? 0) + t - from);
      return t;
    };
    perf.add = function (this: any, k: string, ms: number) {
      own.add.call(this, k, ms);
      cur.set(k, (cur.get(k) ?? 0) + ms);
    };
    perf.end = function (this: any) {
      own.end.call(this);
      const ms = performance.now() - t0;
      if (ms > 40) w.__slow.push({ ms: Math.round(ms), at: w.__tourAt, stages: Object.fromEntries(cur) });
    };
    w.__unwrapPerf = () => Object.assign(perf, own);
  });
  for (const s of Object.keys(SPOTS)) {
    await page.evaluate((s) => {
      (window as any).__tourAt = `arriving ${s}`;
    }, s);
    await goTo(page, SPOTS[s], 5000);
    await page.evaluate((s) => {
      (window as any).__tourAt = `walking ${s}`;
    }, s);
    await pace(page);
    await page.waitForTimeout(8000);
    await stopPace(page);
  }
  const got: { loaf: any[]; slow: any[] } = await page.evaluate(() => {
    const w = window as any;
    w.__loafObs?.disconnect();
    w.__unwrapPerf?.();
    return { loaf: w.__loaf, slow: w.__slow };
  });
  return {
    frames: got.loaf.map((f) => ({
      ms: f.ms,
      at: f.at,
      outside: f.scripts.map((x: any) => `${x.ms}ms ${x.fn} ${where(x.url, x.char)}`),
    })),
    slowFrames: got.slow,
  };
}

// ── the run
const fmt = (w: Window) =>
  `${String(w.fps).padStart(6)} fps  main ${w.mainMs.toFixed(1).padStart(5)} (p95 ${w.mainP95.toFixed(1).padStart(5)})  gpu ${w.gpuMs.toFixed(1).padStart(5)} ms (${String(w.gpuBusy).padStart(3)}%)  >50 ${String(w.over50).padStart(2)}  draws ${String(w.draws).padStart(5)}  objects ${String(w.objects).padStart(6)}  programs ${w.programs} (+${w.newPrograms})  heap ${w.heapMB}${(w as any).scale !== undefined && (w as any).scale !== 1 ? `  scale ${(w as any).scale}` : ""}${(w as any).gpuTimed ? `  timed ${(w as any).gpuTimed}` : ""}`;
const topLaps = (w: Window) =>
  Object.entries(w.laps)
    .filter(([k]) => k.startsWith("tp:"))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([k, v]) => `${k.slice(3)} ${v.toFixed(1)}`)
    .join(" · ");

const out: any = { label: LABEL, url: base, at: new Date().toISOString(), settings: {} };
const breaks: string[] = [];
for (const s of RUN) {
  const browser = await chromium.launch({ args: [...GPU, ...UNCAPPED] });
  const bcdp = await browser.newBrowserCDPSession();
  const { page, cdp, readyMs } = await open(browser, s);
  // (PROFILE=1: a CPU profile of each still place's window, OUT/<LABEL>-<setting>-<place>.cpuprofile — two builds' to
  // diff by function)
  const profiled = async <T,>(place: string, f: () => Promise<T>): Promise<T> => {
    if (process.env.PROFILE !== "1") return f();
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
    const r = await f();
    const { profile } = (await cdp.send("Profiler.stop")) as any;
    writeFileSync(`${OUT}/${LABEL}-${s}-${place}.cpuprofile`, JSON.stringify(profile));
    return r;
  };
  const res: any = { label: SETTINGS[s].label, readyMs, places: {} };
  out.settings[s] = res;
  console.log(`\n== ${SETTINGS[s].label}  (ready ${(readyMs / 1000).toFixed(1)} s)`);
  if (s === "high" && readyMs > LOAD.readyMs) breaks.push(`${s} · load: readyMs ${readyMs} > ${LOAD.readyMs}`);
  const note = (place: string, w: Window) => {
    console.log(`  ${place.padEnd(12)} ${fmt(w)}\n  ${"".padEnd(12)} ${topLaps(w)}`);
    const b: Break[] = check(w, BUDGETS[s]);
    for (const x of b) breaks.push(`${s} · ${place}: ${said(x)}`);
    return { ...w, breaks: b.map(said) };
  };
  for (const place of PLACES) {
    if (SPOTS[place]) {
      await goTo(page, SPOTS[place]);
      res.places[`${place} still`] = note(
        `${place} still`,
        await profiled(place, () => measure(bcdp, page, SECS * 1000)),
      );
      await shot(page, s, place);
      // (TRY=a,b: the same still with each of TRIES on — what each part of the frame costs)
      for (const k of TRY) {
        await page.evaluate(TRIES[k][0]);
        await page.waitForTimeout(2000);
        res.places[`${place} still ${k}`] = note(`  · ${k}`, await measure(bcdp, page, SECS * 1000));
        const said = await page.evaluate(TRIES[k][1]);
        if (typeof said === "string") console.log(said);
        await page.waitForTimeout(1000);
      }
      await pace(page);
      await page.waitForTimeout(800);
      res.places[`${place} walk`] = note(`${place} walk`, await measure(bcdp, page, SECS * 1000));
      await stopPace(page);
    } else if (place === "crowd") {
      await goTo(page, SPOTS.lot);
      const bots = await crowd(page, CROWD);
      await page.waitForTimeout(10_000); // (their looks made: the build queue's, not the window's)
      await noon(page);
      await aim(page);
      res.places.crowd = note("crowd", await measure(bcdp, page, SECS * 1000));
      await shot(page, s, "crowd");
      for (const k of TRY) {
        await page.evaluate(TRIES[k][0]);
        await page.waitForTimeout(2000);
        res.places[`crowd ${k}`] = note(`  · ${k}`, await measure(bcdp, page, SECS * 1000));
        const said = await page.evaluate(TRIES[k][1]);
        if (typeof said === "string") console.log(said);
        await page.waitForTimeout(1500);
      }
      for (const b of bots) await b.leave().catch(() => {});
    } else if (place === "drive") {
      await goTo(page, { ...along(400), level: 0 }, 5000);
      const w = await profiled("drive", () =>
        measure(bcdp, page, SECS * 1000 + 2000, (on) => driving(page, 120, 400, on)),
      );
      res.places.drive = note("drive 120", w);
      await shot(page, s, "drive");
    }
  }
  if (s === "high" && process.env.TOUR !== "0") {
    const t = await tour(page);
    const longs = t.frames;
    res.tour = { over50: longs.length, worst: Math.max(0, ...longs.map((f) => f.ms)), ...t };
    console.log(`  tour: ${longs.length} frames over 50 ms (worst ${res.tour.worst} ms)`);
    const by = new Map<string, number>();
    for (const f of longs) by.set(f.at, (by.get(f.at) ?? 0) + 1);
    console.log(`    by place: ${[...by].map(([k, v]) => `${k} ${v}`).join(" · ")}`);
    // the game's own slow frames (> 40 ms): their time by stage, summed — what made them slow
    const st = new Map<string, number>();
    for (const f of t.slowFrames)
      for (const [k, v] of Object.entries(f.stages as Record<string, number>))
        if (k !== "tp.frame") st.set(k, (st.get(k) ?? 0) + v);
    console.log(
      `    the game's frames over 40 ms: ${t.slowFrames.length}; their time by stage: ${[...st]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([k, v]) => `${k} ${Math.round(v)}`)
        .join(" · ")}`,
    );
    const fns = new Map<string, { n: number; ms: number }>();
    for (const f of longs)
      for (const x of f.outside) {
        const k = x.replace(/^\d+ms /, "");
        const e = fns.get(k) ?? { n: 0, ms: 0 };
        e.n++;
        e.ms += Number(x.match(/^(\d+)ms/)?.[1] ?? 0);
        fns.set(k, e);
      }
    if (fns.size) console.log("    outside the game's frame:");
    for (const [k, v] of [...fns].sort((a, b) => b[1].ms - a[1].ms).slice(0, 10))
      console.log(`    ${String(v.ms).padStart(6)} ms ×${v.n}  ${k}`);
    // (plan 161: the after-frame queues' jobs, by name — the long tasks between the frames)
    const af = await page.evaluate(() =>
      [...((globalThis as any).__afterFrame ?? new Map())].map(([k, v]: [string, any]) => ({ k, ...v })),
    );
    if (af.length) console.log("    after the frames:");
    for (const r of af.sort((a: any, b: any) => b.ms - a.ms))
      console.log(`    ${String(Math.round(r.ms)).padStart(6)} ms ×${r.n}  max ${Math.round(r.max)}  ${r.k}`);
    res.tour.afterFrame = af;
    // (plan 161 phase 3: people's looks made in the frames — chars/model.ts lookStats)
    const looks = await page.evaluate(() => (globalThis as any).__looks ?? null);
    if (looks?.n)
      console.log(
        `    people's looks made: ${looks.n}, ${Math.round(looks.ms)} ms, max ${Math.round(looks.max)} ms` +
          (looks.parts
            ? ` (${Object.entries(looks.parts as Record<string, number>)
                .map(([k, v]) => `${k} ${Math.round(v)}`)
                .join(" · ")})`
            : ""),
      );
    for (const x of looks?.slow ?? [])
      console.log(`      ${String(x.ms).padStart(5)} ms at ${(x.at / 1000).toFixed(1)} s  ${x.what}`);
    res.tour.looks = looks;
    if (longs.length) breaks.push(`${s} · tour: ${longs.length} frames over 50 ms (worst ${res.tour.worst})`);
  }
  if (process.env.IDLE !== "0") {
    await goTo(page, SPOTS.lot, 4000);
    await page.evaluate(() => {
      const c = (window as any).__yutopia;
      c.activeAt = performance.now() - 60_000;
      if (c.tp) c.tp.activeAt = 0;
    });
    await page.waitForTimeout(12_000);
    const w = await measure(bcdp, page, SECS * 1000);
    const why = await page.evaluate(() => {
      const c = (window as any).__yutopia;
      const now = performance.now();
      return { cap: c.quality?.fpsCap?.(now), modelActiveAgo: Math.round(now - (c.model?.activeAt ?? 0)) };
    });
    res.idle = { fps: w.fps, gpuBusy: w.gpuBusy, ...why };
    console.log(
      `  idle 12 s     ${w.fps} fps  gpu busy ${w.gpuBusy}%  (cap ${why.cap}; the world's last activity ${why.modelActiveAgo} ms ago)`,
    );
    if (w.fps > IDLE.fpsMax) breaks.push(`${s} · idle: fps ${w.fps} > ${IDLE.fpsMax} (cap ${why.cap})`);
    if (w.gpuBusy > IDLE.gpuBusyMax) breaks.push(`${s} · idle: gpu busy ${w.gpuBusy}% > ${IDLE.gpuBusyMax}%`);
  }
  await browser.close();
}
out.breaks = breaks;
const file = join(OUT, `${LABEL}.json`);
writeFileSync(file, JSON.stringify(out, null, 1));
console.log(`\n${breaks.length} over budget${breaks.length ? ":" : ""}`);
for (const b of breaks) console.log(`  ✘ ${b}`);
console.log(`\n→ ${file}`);
process.exit(0);
