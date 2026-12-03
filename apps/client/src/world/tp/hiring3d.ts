import { JOB_IDS, JOBS, type JobId } from "@yutopia/shared/jobs";
import { CanvasTexture, Group, Mesh, type MeshLambertMaterial, PlaneGeometry, SRGBColorSpace } from "three";
import { litMaterial } from "../look/lit";
import { G } from "./campus";

// (docs/plan/150-jobs-core-quality.md, phase 4) A "now hiring" sign at each job's place (shared jobs.ts JOBS.place):
// indoors a plaque hung on two chains over the spot (2.3 m up: clear of every desk and head), out on the land a sign
// on a post beside it. Its words in both languages, the job's colour (the name tags' glyphs). Decor only, nothing
// solid; one per job, made once — the view lifts each to its floor (view.ts hiringFrame).

const COLOR: Record<JobId, string> = {
  transport: "#d8963a",
  police: "#4f7fd0",
  criminal: "#5a5148",
  builder: "#d0703a",
  detective: "#8a6cc8",
};

function face(job: JobId): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 160;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "#efe7d4";
    g.fillRect(0, 0, 256, 160);
    g.fillStyle = COLOR[job];
    g.fillRect(0, 0, 256, 52);
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    // (the criminal's contact doesn't put up a sign that says so)
    const crook = job === "criminal";
    g.font = "700 28px Georgia, serif";
    g.fillText(crook ? "ASK INSIDE" : "NOW HIRING", 128, 28);
    g.fillStyle = "#2a2420";
    g.font = "600 30px Georgia, serif";
    g.fillText(crook ? "Back room" : JOBS[job].name[0], 128, 86);
    g.font = "italic 22px Georgia, serif";
    g.fillStyle = "#5a5148";
    g.fillText(crook ? "Sala dos fundos" : `Contrata-se · ${JOBS[job].name[1]}`, 128, 126);
    g.strokeStyle = "#5a4636";
    g.lineWidth = 6;
    g.strokeRect(3, 3, 250, 154);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** One job's sign: hung (indoors) or on a post (out on the land), its origin at the spot's floor. */
export function hiringSign(job: JobId, land: boolean): Group {
  const root = new Group();
  root.name = `hiring-${job}`;
  const W = 0.62;
  const H = 0.39;
  const g = new G();
  const wood = 0x6a4b33;
  const y = land ? 1.45 : 2.3;
  // the board's frame, back to back faces
  g.color(wood).box(-W / 2 - 0.03, y - H / 2 - 0.03, -0.025, W / 2 + 0.03, y + H / 2 + 0.03, 0.025);
  if (land) g.color(0x4a3524).box(-0.04, 0, -0.04, 0.04, y - H / 2, 0.04);
  else
    for (const s of [-1, 1])
      g.color(0x8a8f94).box(
        s * (W / 2 - 0.06) - 0.006,
        y + H / 2 + 0.03,
        -0.006,
        s * (W / 2 - 0.06) + 0.006,
        2.95,
        0.006,
      );
  const frame = new Mesh(g.build(), litMaterial({ vertexColors: true }));
  root.add(frame);
  const m = litMaterial({ map: face(job) }) as MeshLambertMaterial;
  for (const r of [0, Math.PI]) {
    const p = new Mesh(new PlaneGeometry(W, H).rotateY(r).translate(0, y, r ? -0.027 : 0.027), m);
    root.add(p);
  }
  return root;
}

/** Every job with a place: where its sign goes (beside the spot on the land, over it inside) — but Transport's: every
 *  depot's office says so itself (plan 157: its lit "DESPACHO" box and the "drivers wanted" poster on its hatch). */
export const HIRING = JOB_IDS.filter((id) => !!JOBS[id].place && id !== "transport");
