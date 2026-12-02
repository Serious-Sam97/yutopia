import { ANIM, faceByte } from "@yutopia/shared";
import { nightness } from "@yutopia/shared/dark";
import { along, GUARD_ROUND } from "@yutopia/shared/grounds";
import { linesFor, TALK_EVERY } from "@yutopia/shared/npc";
import { type Cast, dress, wire } from "../cast.ts";
import { Npc } from "../schema.ts";
import type { WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// Life on the Grounds (docs/plan/27-the-grounds.md, phase 6), driven here so everyone sees the same: a night guard
// walks the fence and says nothing. (Plan 143: the visitor's car, the shuttle and the plough that drove themselves are
// gone — whatever moves on the roads now has a cast NPC at its wheel: features/npc-life.ts with npc-drive.ts.)
// Positions are the building's coords (shared grounds.ts); people's too (plan 72's one frame).

// (YUTOPIA_LIFE_FAST: the tests' — his walk in seconds, not minutes)
const FAST = process.env.YUTOPIA_LIFE_FAST === "1";
const GUARD_V = FAST ? 40 : 1.25;
registerFeature((room: WorldRoom) => {
  const guard = new Npc();
  guard.id = "guard";
  guard.kind = "guard";
  guard.level = 0;
  // (plan 120: in the world while the cast has him — his rounds go on either way —, dressed as it says; his pace ×
  // his own, his lines (none of his own: he says nothing) now and then to someone near)
  let gPace = 1;
  let gLines: string[] = [];
  let gTalk = 1;
  let gSayAt = Date.now() + 60_000;
  const castGuard = (_c: Cast) => {
    const d = room.castFree("guard");
    if (!d) {
      room.state.npcs.delete("guard");
      return;
    }
    dress(guard, d);
    gPace = d.behaviour.pace ?? 1;
    gLines = linesFor(d);
    gTalk = TALK_EVERY[d.behaviour.talk];
    if (!room.state.npcs.has("guard")) room.state.npcs.set("guard", guard);
  };
  castGuard(room.cast);
  let gS = 0;
  let gPause = 0;
  // his shift (docs/plan/33-the-look.md): by day at his post in the gatehouse; as it gets dark he
  // comes out of its door and walks to the fence, and does his rounds; as it gets light he walks
  // back the shorter way round, in at the door, to his post. Never popping in or out.
  const POST = { x: -31.5, z: -364 }; // at the desk, by its glass
  const DOOR = { x: -36, z: -364 }; // just outside its door (west)
  const GATE = { x: -36, z: GUARD_ROUND.pts[0][1] }; // where his round passes it
  const gateS = GATE.x - GUARD_ROUND.pts[0][0]; // (the round starts at its north-west corner, east)
  let shift: "post" | "out" | "round" | "home" | "in" = "post";
  let leg: { x: number; z: number }[] = [];
  let homeDir: 1 | -1 = 1;
  Object.assign(guard, { x: POST.x, y: POST.z, a: ANIM.idle });
  // walks him towards the next point of `leg` (true: there)
  const walkLeg = (dt: number): boolean => {
    const t = leg[0];
    if (!t) return true;
    const gx = guard.x;
    const gz = guard.y;
    const d = Math.hypot(t.x - gx, t.z - gz);
    const step = GUARD_V * gPace * dt;
    guard.a = ANIM.walk;
    if (d <= step) {
      guard.x = t.x;
      guard.y = t.z;
      leg.shift();
      return leg.length === 0;
    }
    guard.x += ((t.x - gx) / d) * step;
    guard.y += ((t.z - gz) / d) * step;
    guard.yaw = faceByte((t.x - gx) / d, (t.z - gz) / d, guard.yaw);
    return false;
  };

  return {
    tick(dt, now) {
      // (a line now and then, to someone near — plan 120: only if the cast gave him any)
      if (now >= gSayAt) {
        gSayAt = now + (60_000 + Math.random() * 60_000) * (Number.isFinite(gTalk) ? gTalk : 1);
        const near = [...room.state.players.values()].some(
          (p) => p.level === 0 && Math.hypot(p.x - guard.x, p.y - guard.y) < 10,
        );
        if (gLines.length && Number.isFinite(gTalk) && near && room.state.npcs.has("guard")) {
          guard.say = wire(gLines[Math.floor(Math.random() * gLines.length)]);
          guard.sayAt = now;
        }
      }
      const night = nightness(room.state.hour);
      if (shift === "post" && night > 0.3) {
        shift = "out";
        leg = [{ ...DOOR }, { ...GATE }];
      } else if (shift === "round" && night < 0.2) {
        shift = "home";
        const ahead = (gateS - gS + GUARD_ROUND.len) % GUARD_ROUND.len;
        homeDir = ahead <= GUARD_ROUND.len / 2 ? 1 : -1;
      }
      if (shift === "post") {
        guard.a = ANIM.idle;
        guard.yaw = faceByte(-1, 0, guard.yaw); // looking out at the road
      } else if (shift === "out") {
        if (walkLeg(dt)) {
          shift = "round";
          gS = gateS;
        }
      } else if (shift === "in") {
        if (walkLeg(dt)) {
          shift = "post";
          guard.a = ANIM.idle;
        }
      } else {
        if (gPause > 0 && shift === "round") {
          gPause -= dt;
          guard.a = ANIM.idle;
        } else {
          const dir = shift === "home" ? homeDir : 1;
          const before = gS;
          gS = (gS + dir * GUARD_V * gPace * dt + GUARD_ROUND.len) % GUARD_ROUND.len;
          guard.a = ANIM.walk;
          if (shift === "round" && Math.random() < dt / 150) gPause = 6 + Math.random() * 6;
          // home: past the gate's point this step — off the round, in at the door
          const passed =
            (dir > 0
              ? (gateS - before + GUARD_ROUND.len) % GUARD_ROUND.len
              : (before - gateS + GUARD_ROUND.len) % GUARD_ROUND.len) <=
            GUARD_V * gPace * dt + 1e-6;
          if (shift === "home" && passed) {
            gS = gateS;
            shift = "in";
            leg = [{ ...DOOR }, { ...POST }];
          }
        }
        if (shift === "round" || shift === "home") {
          const g = along(GUARD_ROUND, gS);
          guard.x = g.x;
          guard.y = g.z;
          const k = shift === "home" ? homeDir : 1;
          guard.yaw = faceByte(Math.cos(g.a) * k, Math.sin(g.a) * k, guard.yaw);
        }
      }
    },
    cast(c) {
      castGuard(c);
    },
  };
});
