/* biome-ignore-all lint/suspicious/noExplicitAny: a check reading the page's hooks */
// Plan 165 phase 9 — the proof that what the town's buildings hide (tp/horizon.ts, Culling.layHorizon) is hidden:
// NOTHING the cull leaves out would have put a pixel on screen.
//
// A tour of eyes round the town — each building from a few metres off one of its sides, four ways each. At each, one
// frame is drawn as the game draws it; when its opaque things are all down (the first see-through draw: the depth is
// the picture's from there) everything the horizon hid is drawn again, no colour written, with a samples count. A
// sample passed: that thing may have been seen — so it's painted magenta and drawn with nothing hidden: a pixel of
// the picture turning magenta, the check fails, saying whose it was (none: what's drawn after covered it).
// (Not a count round each draw as it's drawn: the frame is drawn a program at a time, not front to back — a far
// thing drawn before the wall in front of it passes samples and is covered after.)
//
// The same pass counts what was drawn for nothing (opaque, no sample passed over the finished depth): what's left to
// leave out, by any cause.
//
// Plan 166 — and what the picture's own depth hides (tp/occ-query.ts), asked of it a frame before: `asked` below.
// After each frame the game draws, what the queries left out of it is painted — each thing its own pink — and the
// frame drawn again with all of it in: a pixel of a pink is a hole in the picture, and whose. An answer's a frame
// late, two when the GPU's behind, so a thing may be missing that long as it comes into sight — turning — and no
// longer; with the camera still, nothing's missing at all, and nothing blinks (hidden, drawn, hidden…).
//   OCCQ: unset — both proofs; "only" — the queries' alone; "0" — the horizon's alone
//   LEVEL (0; with AT: an eye indoors, e.g. AT=20,20 LEVEL=3) VIEW (3p; 1p: first person)
//   URL (:3107) Q (low) SPOTS (all) AT (x,y: one eye instead of the tour) YAWS (-0.75,-0.25,0.25,0.75) PITCH FROM (with SPOTS: a stretch of the tour)
//   node --experimental-strip-types e2e/occlusion.mts
import { chromium, request } from "@playwright/test";

const base = process.env.URL ?? "http://localhost:3107";
const YAWS = (process.env.YAWS ?? "-0.75,-0.25,0.25,0.75").split(",").map(Number);
const ctx = await request.newContext();
const tok = (
  await (
    await ctx.post(`${process.env.YUTOPIA_E2E_API ?? "http://localhost:8100"}/api/login`, {
      data: { email: "bia@yutopia.test", password: "yutopia-demo" },
      headers: { Accept: "application/json" },
    })
  ).json()
).token;
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(
  ([t, q, v]) => {
    localStorage.setItem("yutopia:token", t as string);
    localStorage.setItem("yutopia:prefs", JSON.stringify({ quality: q, view: v, cam3p: "chase", maxFps: 60 }));
  },
  [tok, process.env.Q ?? "low", process.env.VIEW ?? "3p"] as const,
);
page.on("pageerror", (e) => console.log(`  (page error: ${e.message.slice(0, 200)})`));
await page.goto(`${base}/${process.env.QS ?? ""}`);
await page.waitForFunction(
  () => (window as any).__hud?.get().phase === "ready" && !(window as any).__hud.get().loading?.on,
  null,
  { timeout: 300_000 },
);
const go = async (x: number, y: number, wait: number) => {
  await page.evaluate((p) => (window as any).__yutopia.teleport(p), { x, y, level: Number(process.env.LEVEL ?? 0) });
  await page.waitForTimeout(wait);
};

/** One eye: the frame drawn, what the horizon hid drawn again over its depth. */
const proof = (yaw: number, pitch: number) =>
  page.evaluate(
    async ([yaw, pitch]) => {
      const c = (window as any).__yutopia;
      const tp = c.tp;
      tp.yaw = Math.PI * yaw;
      tp.pitch = pitch;
      c.updateNight = () => {};
      c.hour = 13;
      c.model.setClock(13);
      tp.setHour(13);
      c.activeAt = performance.now() + 1e9;
      await new Promise((r) => setTimeout(r, 500));
      const raf = () => new Promise((r) => requestAnimationFrame(r));
      const C = tp.culling;
      const R = tp.renderer;
      const gl: WebGL2RenderingContext = R.getContext();
      const orig = R.renderBufferDirect.bind(R);
      const whose = (o: any) => {
        const path: string[] = [];
        for (let p = o; p && path.length < 5; p = p.parent) path.push(p.name || p.type);
        return path
          .reverse()
          .join(">")
          .replace(/-?\d+(\.\d+)?/g, "N");
      };
      let state = 0;
      const hidRoots = new Set<any>();
      const drawn: any[] = [];
      let res: { a: any[]; b: any[]; roots: number } | null = null;
      const again = (cam: any, scene: any, list: any[]) => {
        const out: { q: WebGLQuery; obj: any }[] = [];
        for (const d of list) {
          const o = d.obj;
          o.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, o.matrixWorld);
          o.normalMatrix.getNormalMatrix(o.modelViewMatrix);
          o.onBeforeRender?.(R, scene, cam, d.geo, d.mat, d.group);
          const q = gl.createQuery() as WebGLQuery;
          gl.beginQuery(gl.ANY_SAMPLES_PASSED, q);
          orig(cam, scene, d.geo, d.mat, o, d.group);
          gl.endQuery(gl.ANY_SAMPLES_PASSED);
          out.push({ q, obj: o });
        }
        return out;
      };
      R.renderBufferDirect = (cam: any, scene: any, geo: any, mat: any, obj: any, group: any) => {
        if (state !== 1 || cam !== tp.camera || mat.isMeshDepthMaterial || mat.isMeshDistanceMaterial)
          return orig(cam, scene, geo, mat, obj, group);
        if (!mat.transparent) {
          if (obj.isMesh) drawn.push({ geo, mat, obj, group });
          return orig(cam, scene, geo, mat, obj, group);
        }
        state = 2;
        // what the horizon hid: its meshes, as they'd have been drawn
        const hidden: any[] = [];
        const walk = (o: any) => {
          if (o.isLOD) o.update(cam);
          if (o.isMesh) {
            const ms = Array.isArray(o.material) ? o.material : null;
            if (ms) {
              for (const g of o.geometry.groups) {
                const m = ms[g.materialIndex];
                if (m && !m.transparent && m.visible) hidden.push({ geo: o.geometry, mat: m, obj: o, group: g });
              }
            } else if (o.material?.visible && !o.material.transparent)
              hidden.push({ geo: o.geometry, mat: o.material, obj: o, group: null });
          }
          for (const ch of o.children) if (ch.visible) walk(ch);
        };
        const roots = [...new Set<any>(C.occlLog)];
        for (const r of roots) {
          r.updateWorldMatrix(true, true);
          walk(r);
        }
        gl.colorMask(false, false, false, false);
        const a = again(cam, scene, drawn);
        const b = again(cam, scene, hidden);
        gl.colorMask(true, true, true, true);
        for (const r of roots) hidRoots.add(r);
        res = { a, b, roots: roots.length };
        return orig(cam, scene, geo, mat, obj, group);
      };
      await raf();
      C.occlLog = [];
      await raf();
      C.occlLog.length = 0;
      state = 1;
      for (let i = 0; i < 20 && !res; i++) await raf();
      R.renderBufferDirect = orig;
      C.occlLog = null;
      if (!res) return { masses: C.horizon.laid, none: true };
      await new Promise((r) => setTimeout(r, 300));
      const got = res as { a: any[]; b: any[]; roots: number };
      const tally = (list: any[], want: boolean) => {
        const m = new Map<string, number>();
        let n = 0;
        for (const x of list) {
          const v = !!gl.getQueryParameter(x.q, gl.QUERY_RESULT);
          gl.deleteQuery(x.q);
          if (v !== want) continue;
          n++;
          m.set(whose(x.obj), (m.get(whose(x.obj)) ?? 0) + 1);
        }
        return { n, by: [...m].sort((p, q) => q[1] - p[1]).map(([k, v]) => `${v} ${k}`) };
      };
      const nothing = tally(got.a, false);
      // (whose a wrong one is, said in full: where it stands, what its top says of itself)
      const said: string[] = [];
      for (const x of got.b) {
        if (!gl.getQueryParameter(x.q, gl.QUERY_RESULT) || said.length >= 4) continue;
        let top = x.obj;
        while (top.parent && top.parent !== tp.scene) top = top.parent;
        const e = x.obj.matrixWorld.elements;
        // (the piece the horizon hid, and whether this mesh is in the box it was asked with)
        let piece = x.obj;
        while (piece.parent && !hidRoots.has(piece)) piece = piece.parent;
        const pb = C.stillBox(piece);
        let inBox = "no box";
        if (pb) {
          const mb = new pb.constructor().setFromObject(x.obj);
          inBox = pb.containsBox(mb)
            ? "in its box"
            : `OUT of its box (${[pb.min.x, pb.min.y, pb.min.z, pb.max.x, pb.max.y, pb.max.z].map((v: number) => v.toFixed(1)).join(" ")} vs ${[mb.min.x, mb.min.y, mb.min.z, mb.max.x, mb.max.y, mb.max.z].map((v: number) => v.toFixed(1)).join(" ")})`;
        }
        // (and the buildings between the eye and it: was each one drawn this frame, its rooms behind its glass?)
        const between: string[] = [];
        if (pb) {
          const E = C.eye;
          const brg = (px: number, pz: number) => Math.atan2(pz - E.z, px - E.x);
          const ref = brg((pb.min.x + pb.max.x) / 2, (pb.min.z + pb.max.z) / 2);
          const off = (a: number) => Math.atan2(Math.sin(a - ref), Math.cos(a - ref));
          const arc = [
            off(brg(pb.min.x, pb.min.z)),
            off(brg(pb.max.x, pb.min.z)),
            off(brg(pb.min.x, pb.max.z)),
            off(brg(pb.max.x, pb.max.z)),
          ];
          const lo = Math.min(...arc);
          const hi = Math.max(...arc);
          const far = Math.hypot((pb.min.x + pb.max.x) / 2 - E.x, (pb.min.z + pb.max.z) / 2 - E.z);
          const drawnSet = new Set(drawn.map((d) => d.obj));
          for (const part of tp.around.grounds.shownParts([])) {
            const m = part.root.matrixWorld.elements;
            for (const [key, oc] of part.occluders) {
              const cx = (oc.x0 + oc.x1) / 2 + m[12];
              const cz = (oc.z0 + oc.z1) / 2 + m[14];
              const d = Math.hypot(cx - E.x, cz - E.z);
              const a = off(brg(cx, cz));
              if (d > far || a < lo - 0.1 || a > hi + 0.1) continue;
              let drew = 0;
              let has = 0;
              oc.drawn.traverse((o: any) => {
                if (!o.isMesh) return;
                has++;
                if (drawnSet.has(o)) drew++;
              });
              const rooms = oc.rooms
                ? [...oc.rooms].map(([st, r]: [number, any]) => `${st}:${r.visible ? "on" : "off"}`).join(",")
                : "none";
              between.push(
                `${key} ${d.toFixed(0)}m drew ${drew}/${has} shown ${oc.drawn.visible && oc.drawn.parent === part.root} level ${oc.drawn.isLOD ? oc.drawn.getCurrentLevel() : "-"} rooms ${rooms} always ${oc.always} top ${(oc.o.masses[4] + oc.y0).toFixed(1)}`,
              );
            }
          }
          inBox += ` · asked again: ${C.horizon.hides(pb) ? "hidden" : "seen"} · box ${[pb.min.x, pb.min.y, pb.min.z, pb.max.x, pb.max.y, pb.max.z].map((v: number) => v.toFixed(1)).join(" ")} · kids ${piece.children.length} · between: ${between.join(" | ")}`;
        }
        const ball = top.userData.ball ? [...top.userData.ball].map((v: number) => v.toFixed(1)).join(" ") : "-";
        said.push(
          `${whose(x.obj)} at ${e[12].toFixed(1)} ${e[13].toFixed(1)} ${e[14].toFixed(1)} · top "${top.name}" [${Object.keys(top.userData).join(" ")}] ball ${ball} · mat ${x.obj.material?.name ?? x.obj.material?.type} · piece "${piece.name}" [${Object.keys(piece.userData).join(" ")}] ${inBox} · eye ${C.eye.x.toFixed(1)} ${C.eye.y.toFixed(1)} ${C.eye.z.toFixed(1)}`,
        );
      }
      // (a sample passed when the opaque things were down isn't yet a pixel in the picture — what's drawn after
      // covers some: the judge is the picture. What passed is painted magenta and drawn, nothing hidden; a pixel
      // that turns magenta: it was to be seen)
      const cands = got.b.filter((x) => gl.getQueryParameter(x.q, gl.QUERY_RESULT)).map((x) => x.obj);
      let shown = 0;
      if (cands.length) {
        const cv = document.createElement("canvas");
        cv.width = R.domElement.width;
        cv.height = R.domElement.height;
        const c2 = cv.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
        const grab = async () => {
          await raf();
          await raf();
          await raf();
          c2.drawImage(R.domElement, 0, 0);
          return c2.getImageData(0, 0, cv.width, cv.height).data;
        };
        const pink = (d: Uint8ClampedArray, i: number) => d[i] - d[i + 1] > 60 && d[i + 2] - d[i + 1] > 60;
        C.occlOff = true;
        // (and the queries: what's painted is to be drawn if anything lets it)
        if (tp.occq) tp.occq.off = true;
        const before = await grab();
        const was = cands.map((o) => o.material);
        for (const o of cands) {
          const base = Array.isArray(o.material) ? o.material[0] : o.material;
          const m = new base.constructor();
          m.color?.set(0xff00ff);
          if (m.emissive) {
            m.emissive.set(0xff00ff);
            m.emissiveIntensity = 5;
          }
          m.fog = false;
          m.toneMapped = false;
          o.material = m;
        }
        const after = await grab();
        for (let i = 0; i < after.length; i += 4) if (pink(after, i) && !pink(before, i)) shown++;
        cands.forEach((o, i) => {
          o.material.dispose();
          o.material = was[i];
        });
        C.occlOff = false;
        if (tp.occq) tp.occq.off = false;
      }
      const wrong = tally(got.b, true);
      return {
        masses: C.horizon.laid as number,
        drawn: got.a.length,
        forNothing: nothing.n,
        hidThings: got.roots,
        hidDraws: got.b.length,
        wrong: shown ? wrong.n : 0,
        covered: shown ? 0 : wrong.n,
        shown,
        wrongBy: [...wrong.by.slice(0, 8), ...said],
      };
    },
    [yaw, pitch] as const,
  );

/** (plan 166) One eye, the queries': still, turning, still — see the top. */
const asked = (yaw: number, pitch: number) =>
  page.evaluate(
    async ([yaw, pitch]) => {
      const c = (window as any).__yutopia;
      const tp = c.tp;
      const Q = tp.occq;
      if (!Q?.orig) return { none: true as const };
      const R = tp.renderer;
      const gl: WebGL2RenderingContext = R.getContext();
      const raf = () => new Promise((r) => requestAnimationFrame(r));
      const KEEP = 2;
      tp.yaw = Math.PI * yaw;
      tp.pitch = pitch;
      c.activeAt = performance.now() + 1e9;
      // (the camera come to rest: the same matrix three frames running)
      const camAt = new Float64Array(16);
      const moved = () => {
        const e = tp.camera.matrixWorld.elements;
        let d = 0;
        for (let i = 0; i < 16; i++) {
          d = Math.max(d, Math.abs(e[i] - camAt[i]));
          camAt[i] = e[i];
        }
        return d > 1e-5;
      };
      for (let i = 0, rest = 0; i < 120 && rest < 3; i++) {
        await raf();
        rest = moved() ? 0 : rest + 1;
      }
      let Basic: any = null;
      tp.scene.traverse((o: any) => {
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        if (!Basic && m?.type === "MeshBasicMaterial") Basic = m.constructor;
      });
      if (!Basic) return { none: true as const };
      const whose = (o: any) => {
        const path: string[] = [];
        for (let p = o; p && path.length < 5; p = p.parent) path.push(p.name || p.type);
        return path
          .reverse()
          .join(">")
          .replace(/-?\d+(\.\d+)?/g, "N");
      };
      // each thing left out its own pink: 14 reds × 14 blues, no green
      const ids = new Map<any, number>();
      const who: any[] = [];
      const paints = new Map<string, any>();
      const paint = (id: number, side: number) => {
        const k = `${id}:${side}`;
        let m = paints.get(k);
        if (!m) {
          m = new Basic();
          m.color.setRGB((200 + 4 * (id % 14)) / 255, 0, (200 + 4 * (((id / 14) | 0) % 14)) / 255, "srgb");
          m.fog = false;
          m.toneMapped = false;
          m.side = side;
          paints.set(k, m);
        }
        return m;
      };
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const A = new Uint8Array(w * h * 4);
      const B = new Uint8Array(w * h * 4);
      const pink = (d: Uint8Array, i: number) => d[i] - d[i + 1] > 60 && d[i + 2] - d[i + 1] > 60;
      const sm = R.shadowMap;
      const again = (into: Uint8Array) => {
        R.setRenderTarget(null);
        R.clear();
        R.render(tp.scene, tp.camera);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, into);
      };
      /** the frame the game just drew, drawn again with what was left out of it in, painted: pixels by whose */
      const shot = () => {
        const H: any[] = Q.hidden.slice();
        const per = new Map<number, number>();
        if (!H.length) return { n: 0, px: 0, per };
        const was: [any, any][] = [];
        for (const u of H) {
          let id = ids.get(u);
          if (id === undefined) {
            id = ids.size % 196;
            ids.set(u, id);
            who[id] = u.o;
          }
          const one = (o: any) => {
            if (!o.isMesh || !o.material) return;
            const base = Array.isArray(o.material) ? o.material[0] : o.material;
            was.push([o, o.material]);
            o.material = paint(id as number, base?.side ?? 0);
          };
          if (u.ball) u.o.traverse(one);
          else one(u.o);
        }
        const auto = sm.autoUpdate;
        sm.autoUpdate = false;
        again(B);
        for (const [o, m] of was) o.material = m;
        let px = 0;
        for (let i = 0; i < B.length; i += 4) if (pink(B, i)) px++;
        if (px) {
          // (pink of its own in the picture — a sign, a coat — isn't ours: the same frame, nothing painted)
          again(A);
          px = 0;
          for (let i = 0; i < B.length; i += 4) {
            if (!pink(B, i) || pink(A, i)) continue;
            px++;
            if (B[i + 1] > 2 || B[i] < 198 || B[i + 2] < 198) continue;
            const id = Math.round((B[i] - 200) / 4) + 14 * Math.round((B[i + 2] - 200) / 4);
            per.set(id, (per.get(id) ?? 0) + 1);
          }
        }
        sm.autoUpdate = auto;
        return { n: H.length, px, per };
      };
      const pxOf = new Map<number, number>();
      const streak = new Map<number, number>();
      const wrong = new Map<number, number>();
      let late = 0;
      let worst = 0;
      let hid = 0;
      let frames = 0;
      const step = () => {
        const s = shot();
        frames++;
        hid += s.n;
        if (s.px) late++;
        if (s.px > worst) worst = s.px;
        for (const [id, n] of s.per) {
          pxOf.set(id, (pxOf.get(id) ?? 0) + n);
          const k = (streak.get(id) ?? 0) + 1;
          streak.set(id, k);
          if (k > KEEP) wrong.set(id, Math.max(wrong.get(id) ?? 0, n));
        }
        for (const id of [...streak.keys()]) if (!s.per.has(id)) streak.delete(id);
        return s;
      };
      // still
      // (what moves by itself — someone walking out from behind a corner, a car — is a frame late too: a hole
      // that's there more than KEEP frames running, the camera still, is the fault)
      let stillPx = 0;
      let run = 0;
      let told = 0;
      let holes = 0;
      const stillWho = new Set<number>();
      for (let i = 0; i < 8; i++) {
        await raf();
        const s = step();
        holes += s.px;
        for (const n of s.per.values()) told += n;
        if (moved() || !s.px) {
          run = 0;
          continue;
        }
        if (++run > KEEP) {
          stillPx += s.px;
          for (const id of s.per.keys()) stillWho.add(id);
        }
      }
      // turning: a fast look round (3.6° a frame), and back to rest
      for (let i = 0; i < 20; i++) {
        tp.yaw += Math.PI * 0.02;
        await raf();
        const s = step();
        holes += s.px;
        for (const n of s.per.values()) told += n;
      }
      for (let i = 0; i < 4; i++) {
        await raf();
        step();
      }
      // still again: who's hidden, frame by frame — a thing in and out of it over and over is blinking
      const flips = new Map<any, number>();
      let prev = new Set<any>(Q.hidden.map((u: any) => u.o));
      for (let i = 0; i < 40; i++) {
        await raf();
        const now = new Set<any>(Q.hidden.map((u: any) => u.o));
        for (const o of now) if (!prev.has(o)) flips.set(o, (flips.get(o) ?? 0) + 1);
        for (const o of prev) if (!now.has(o)) flips.set(o, (flips.get(o) ?? 0) + 1);
        prev = now;
      }
      for (const m of paints.values()) m.dispose();
      const blink = [...flips].filter(([, n]) => n >= 8).map(([o, n]) => `${whose(o)} ×${n}`);
      return {
        none: false as const,
        hid: Math.round(hid / Math.max(1, frames)),
        frames,
        late,
        worst,
        stillPx,
        holes,
        told,
        stillWho: [...stillWho].map((id) => whose(who[id])),
        most: [...pxOf]
          .sort((x, y) => y[1] - x[1])
          .slice(0, 3)
          .map(([id, n]) => `${n} ${whose(who[id])}`),
        wrong: [...wrong].map(([id, n]) => {
          const e = who[id]?.matrixWorld.elements;
          return `${whose(who[id])} at ${e ? `${e[12].toFixed(1)} ${e[13].toFixed(1)} ${e[14].toFixed(1)}` : "?"}: ${n} pixels, more than ${KEEP} frames running`;
        }),
        blink,
      };
    },
    [yaw, pitch] as const,
  );
const OCCQ = process.env.OCCQ ?? "";

// the tour: each kit building that hides, from 7 m off one of its sides (a side each in turn)
let spots: { key: string; x: number; y: number }[];
if (process.env.AT) {
  const [x, y] = process.env.AT.split(",").map(Number);
  spots = [{ key: "at", x, y }];
} else {
  const [tx, ty] = (process.env.TOWN ?? "400,-405").split(",").map(Number);
  await go(tx, ty, 14_000);
  spots = await page.evaluate(() => {
    const G = (window as any).__yutopia.tp.around.grounds;
    const out: { key: string; x: number; y: number }[] = [];
    let i = 0;
    for (const p of G.shownParts([]))
      for (const [key, oc] of p.occluders) {
        const cx = (oc.x0 + oc.x1) / 2;
        const cz = (oc.z0 + oc.z1) / 2;
        const side = i++ % 4;
        out.push({
          key,
          x: side === 0 ? oc.x0 - 7 : side === 1 ? oc.x1 + 7 : cx,
          y: side === 2 ? oc.z0 - 7 : side === 3 ? oc.z1 + 7 : cz,
        });
      }
    return out;
  });
  spots = spots.filter((s) => Math.hypot(s.x - tx, s.y - ty) < Number(process.env.REACH ?? 260));
  if (process.env.SPOTS) spots = spots.slice(Number(process.env.FROM ?? 0), Number(process.env.SPOTS));
  // (plan 166: and where no building hides anything — the land and the trees do)
  else if (OCCQ !== "0")
    spots.push(
      { key: "the lot", x: -24, y: 18 },
      { key: "the lawn", x: -80, y: 22 },
      { key: "the woods", x: -180, y: 22 },
    );
}
console.log(`${spots.length} eyes × ${YAWS.length} ways`);
let bad = 0;
let eyes = 0;
let hid = 0;
let left = 0;
let covered = 0;
const q = { eyes: 0, frames: 0, late: 0, worst: 0, hid: 0, bad: 0, blink: 0, holes: 0, told: 0 };
let from = { x: Number.NaN, y: 0 };
for (const s of spots) {
  await go(s.x, s.y, process.env.AT || !(Math.hypot(s.x - from.x, s.y - from.y) < 300) ? 14_000 : 2500);
  from = s;
  const row: string[] = [];
  const qrow: string[] = [];
  for (const yaw of YAWS) {
    // (a camera looking a little down, and from over the roofs every other one)
    const pitch = process.env.PITCH ? Number(process.env.PITCH) : eyes % 2 ? 0.25 : 0.7;
    if (OCCQ !== "0") {
      let a = await asked(yaw, pitch);
      // (a thing that walked or drove into sight as it was looked at: once more before it counts)
      if (!a.none && (a.wrong.length || a.blink.length)) a = await asked(yaw, pitch);
      if (!a.none) {
        q.eyes++;
        q.frames += a.frames;
        q.late += a.late;
        q.hid += a.hid;
        q.holes += a.holes;
        q.told += a.told;
        if (a.worst > q.worst) q.worst = a.worst;
        qrow.push(`${a.hid}${a.late ? `(${a.late}·${a.worst}px)` : ""}`);
        if (process.env.WHO && a.most.length) console.log(`      yaw ${yaw}: ${a.most.join(" · ")}`);
        if (a.wrong.length || a.stillPx) {
          q.bad++;
          console.log(
            `  ✘ ${s.key} (${s.x.toFixed(0)}, ${s.y.toFixed(0)}) yaw ${yaw}: left out by the queries and seen — ${a.stillPx} pixels with the camera still, past its late frames`,
          );
          for (const w of a.wrong) console.log(`      ${w}`);
          if (a.stillWho.length) console.log(`      still: ${a.stillWho.slice(0, 6).join(" · ")}`);
        }
        if (a.blink.length) {
          q.blink++;
          console.log(`  ✘ ${s.key} yaw ${yaw}: blinking — ${a.blink.slice(0, 6).join(" · ")}`);
        }
      }
    }
    if (OCCQ === "only") {
      eyes++;
      continue;
    }
    let r = await proof(yaw, pitch);
    // (a thing that moved between the frame's cull and its draw — a car, a person —: once more before it counts)
    if (!r.none && r.wrong) r = await proof(yaw, pitch);
    eyes++;
    if (r.none) {
      row.push("—");
      continue;
    }
    hid += r.hidDraws ?? 0;
    covered += r.covered ?? 0;
    left += r.forNothing ?? 0;
    row.push(`${r.hidDraws}/${r.forNothing}`);
    if (r.wrong) {
      bad++;
      console.log(
        `  ✘ ${s.key} (${s.x.toFixed(0)}, ${s.y.toFixed(0)}) yaw ${yaw}: ${r.wrong} draws hidden that are seen (${r.shown} pixels)`,
      );
      for (const w of r.wrongBy ?? []) console.log(`      ${w}`);
    }
  }
  if (OCCQ !== "only") console.log(`  ${s.key.padEnd(16)} hid/left for nothing: ${row.join("  ")}`);
  if (qrow.length) console.log(`  ${s.key.padEnd(16)} asked — left out (late frames·worst): ${qrow.join("  ")}`);
}
if (q.eyes) {
  console.log(
    `${q.eyes} eyes asked: ${(q.hid / q.eyes).toFixed(0)} things left out a frame; a hole in ${q.late} of ${q.frames} frames (still, turning 3.6° a frame, still), the worst ${q.worst} pixels of ${1440 * 900}; whose, told for ${q.told} of ${q.holes} hole pixels`,
  );
  console.log(
    q.bad || q.blink
      ? `✘ ${q.bad} eyes where a thing left out was seen past its late frames, ${q.blink} where something blinked`
      : "✔ nothing left out is seen past its late frames; nothing blinks",
  );
  bad += q.bad + q.blink;
}
if (OCCQ === "only") {
  await browser.close();
  process.exit(bad ? 1 : 0);
}
console.log(
  `${eyes} eyes: the horizon hid ${hid} draws (${(hid / eyes).toFixed(0)} an eye); ${left} more drawn for nothing (${(left / eyes).toFixed(0)} an eye)`,
);
if (covered)
  console.log(
    `(${covered} hidden draws passed a sample when the opaque things were down and put no pixel in the picture: covered by what's drawn after)`,
  );
console.log(
  bad ? `✘ ${bad} eyes where something hidden would have been seen` : "✔ nothing hidden would have been seen",
);
await browser.close();
process.exit(bad ? 1 : 0);
