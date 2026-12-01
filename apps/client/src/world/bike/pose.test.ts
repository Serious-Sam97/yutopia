// Plan 137 phase 12 — the bike rider's contract (plan 101's riderAct had none): on every bike, round the cranks, sat
// and stood on the pedals, her feet go round with the pedals, her hands are on the grips, her hips over the saddle —
// today's rider and with the captured life over it (vehicles137.ts riderLife) alike.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DEFAULT_AVATAR } from "@yutopia/shared";
import { BIKE_SPECS, type BikeKind } from "@yutopia/shared/bike";
import { Group, Vector3 } from "three";
import * as A from "../chars/anim/acts";
import { setActsPack } from "../chars/anim/acts137";
import { decodePack } from "../chars/anim/mocap";
import { riderLife } from "../chars/anim/vehicles137";
import { CharFactory, PersonModel } from "../chars/model";
import type { BikeModel } from "../tp/bike/model";
import { type RiderNow, riderAct, riderHands, riderRoot } from "./pose";

setActsPack(
  decodePack(JSON.parse(readFileSync(join(import.meta.dirname, "../../../public/life/anim/mocap.json"), "utf8"))),
);
const MANIFEST = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../../public/life/bikes/manifest.json"), "utf8"),
);

/** A bike's rider-facing parts from its manifest (as the model makes them: nose −x, +z left), the cranks at `crank`. */
function stub(name: string) {
  const e = MANIFEST.bikes[name];
  const M = (p?: number[]) => (p ? new Vector3(-p[0], p[1], -p[2]) : null);
  const P = (k: string) => M(e.points[k]);
  const bike = {
    saddle: P("saddle") as Vector3,
    grips: [P("grip_l") as Vector3, P("grip_r") as Vector3] as [Vector3, Vector3],
    drops: null,
    bb: P("bb") as Vector3,
    crank: e.crank || 0.17,
    pegs: [],
    standFoot: null,
    wheelR: [e.wheel.f.r, e.wheel.r.r] as [number, number],
    gyro: false,
  };
  const s = { crank: 0 };
  const m = {
    bike,
    root: new Group(),
    // (each pedal at the crank's end: the right arm ahead at 0 — the nose's −x —, the left half a turn round)
    pedalAt(i: 0 | 1, out: Vector3) {
      const a = s.crank + (i === 0 ? Math.PI : 0);
      return out
        .copy(bike.bb)
        .add(new Vector3(-Math.cos(a) * bike.crank, -Math.sin(a) * bike.crank, i === 0 ? 0.1 : -0.1));
    },
    gripAt(i: 0 | 1, out: Vector3) {
      return out.copy(bike.grips[i]);
    },
  };
  return { m: m as unknown as BikeModel, s };
}
/** (bent over the bars as the game has her: by the bike's kind — upright on a town bike, low on a racer) */
const rider = (crank: number, stand: number, kind: BikeKind): RiderNow =>
  ({
    crank,
    effort: 0.5,
    stand,
    charge: 0,
    foot: 0,
    trick: null,
    trickT: 0,
    steer: 0,
    brake: 0,
    bend: (BIKE_SPECS[kind] as { bike?: { bend: number } }).bike?.bend ?? 0.3,
    air: false,
  }) as never;

test("on every bike, round the cranks, sat and stood: feet with the pedals, hands on the grips, hips over the saddle", () => {
  const f = new CharFactory();
  const p = new PersonModel(f, DEFAULT_AVATAR, 2);
  p.update();
  f.pump(1000);
  assert.ok(p.update());
  const hipY = p.leg?.().hipY ?? 0.863;
  for (const name of Object.keys(MANIFEST.bikes))
    for (const life of [false, true])
      for (const stand of [0, 1]) {
        const { m, s } = stub(name);
        const off: Vector3[][] = [[], []];
        for (let k = 0; k < 8; k++) {
          s.crank = (k / 8) * Math.PI * 2;
          const r = rider(s.crank, stand, MANIFEST.bikes[name].kind);
          const root = riderRoot(m, r, new Vector3(), hipY);
          let act = riderAct(A, m, r, root, hipY, k * 0.4).act;
          if (life) act = riderLife(act, k * 0.4, 3, r.effort * 0.6 + stand);
          p.root.position.copy(root);
          p.root.rotation.set(0, -Math.PI / 2, 0);
          p.setPose(act.pose, act.lift ?? [0, 0, 0]);
          p.root.updateMatrixWorld(true);
          riderHands(p, m, r, 1);
          p.root.updateMatrixWorld(true);
          const who = `${name}${life ? " (life)" : ""} ${stand ? "stood" : "sat"} crank ${k}/8`;
          for (const [i, S] of [
            [0, "L"],
            [1, "R"],
          ] as const) {
            const w = p.root.localToWorld(p.jointPosition(`wrist${S}`));
            const g = m.gripAt(i, new Vector3());
            assert.ok(
              w.distanceTo(g) < 0.03,
              `${who}: the ${S} wrist ${(w.distanceTo(g) * 100).toFixed(1)} cm off its grip`,
            );
            const a = p.root.localToWorld(p.jointPosition(`ankle${S}`));
            const ped = m.pedalAt(i, new Vector3());
            assert.ok(
              a.distanceTo(ped) < 0.2,
              `${who}: the ${S} ankle ${(a.distanceTo(ped) * 100).toFixed(1)} cm from its pedal`,
            );
            off[i].push(a.clone().sub(ped));
            if (process.env.BIKE_LOG && stand && !life && name === "town-classic")
              console.log(
                k,
                S,
                a.distanceTo(ped).toFixed(3),
                a
                  .clone()
                  .sub(ped)
                  .toArray()
                  .map((v) => v.toFixed(3))
                  .join(","),
              );
          }
          if (!stand) {
            // (her joints are in her own space: the scene's through her root)
            const h = p.root.localToWorld(p.jointPosition("thighL").add(p.jointPosition("thighR")).multiplyScalar(0.5));
            assert.ok(
              Math.abs(h.y - (m.bike.saddle.y + 0.085)) < 0.12,
              `${who}: the hips at ${h.y.toFixed(2)} over a ${m.bike.saddle.y} saddle`,
            );
          }
        }
        // (the foot goes round with its pedal: where the ankle is from it varies but little round the turn)
        for (const i of [0, 1]) {
          const mid = off[i].reduce((a, v) => a.add(v), new Vector3()).multiplyScalar(1 / off[i].length);
          const most = Math.max(...off[i].map((v) => v.distanceTo(mid)));
          assert.ok(
            most < 0.06,
            `${name} ${stand ? "stood" : "sat"}: foot ${i} wanders ${(most * 100).toFixed(1)} cm off its pedal round the turn`,
          );
        }
      }
  p.dispose();
  f.dispose();
});
