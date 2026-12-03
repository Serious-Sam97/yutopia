import type { CaseView } from "@yutopia/shared/cases";
import {
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  type MeshLambertMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import { stageName } from "../case-math";
import { litMaterial } from "../look/lit";
import type { ThirdPersonView } from "./view";

// (plan 155 phase 4) The War Room as a detective's room: the wall's case drawn on the real wall — a corkboard (a canvas
// texture, redrawn only when the case changes: its questions across the top, what's pinned below, the red strings) —
// and the meeting table's end dressed with case files and a desk lamp (its shade lit by emissive, no real light).
// Made by world/detective.ts while I'm in the room, let go when I leave.

type Rect = { x: number; y: number; w: number; h: number };
const BOARD_W = 2.6;
const BOARD_H = 1.5;
const CW = 1040;
const CH = 600;

export class WarWall {
  readonly root = new Group();
  private readonly cv = document.createElement("canvas");
  private readonly tex: CanvasTexture;
  private readonly boardMat: MeshLambertMaterial;
  private readonly frameMat: MeshLambertMaterial;
  private readonly paperMat: MeshLambertMaterial;
  private readonly folderMat: MeshLambertMaterial;
  private readonly metalMat: MeshLambertMaterial;
  private readonly shadeMat: MeshLambertMaterial;
  private readonly geos: (BoxGeometry | PlaneGeometry | CylinderGeometry | ConeGeometry)[] = [];
  private sig = "\u0000";
  private placed = "";
  private desk = new Group();

  constructor(tp: ThirdPersonView) {
    this.root.name = "war-wall";
    this.cv.width = CW;
    this.cv.height = CH;
    this.tex = new CanvasTexture(this.cv);
    this.tex.colorSpace = SRGBColorSpace;
    this.tex.anisotropy = 4;
    const lit = (o: Parameters<typeof litMaterial>[0]) => {
      const m = litMaterial(o);
      tp.light.patch(m);
      return m;
    };
    this.boardMat = lit({ map: this.tex, roughness: 0.9 });
    this.frameMat = lit({ color: 0x4a3322, roughness: 0.6 });
    this.paperMat = lit({ color: 0xf2ead6, roughness: 0.9 });
    this.folderMat = lit({ color: 0xc9a466, roughness: 0.85 });
    this.metalMat = lit({ color: 0x2c3a2e, roughness: 0.45, metalness: 0.4 });
    this.shadeMat = lit({ color: 0x2f5a3a, roughness: 0.4, emissive: 0xffd9a0, emissiveIntensity: 0.35 });
    tp.scene.add(this.root);
  }

  private geo<T extends BoxGeometry | PlaneGeometry | CylinderGeometry | ConeGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  /** Each tick: the room (its rect, its floor's height), the meeting table if there is one, the wall's case */
  frame(
    room: Rect,
    floorY: number,
    table: { x: number; y: number; yaw: number } | null,
    v: CaseView | null,
    pt: boolean,
  ): void {
    const where = `${room.x},${room.y},${room.w},${room.h},${floorY},${table ? `${table.x},${table.y},${table.yaw}` : ""}`;
    if (where !== this.placed) {
      this.placed = where;
      this.place(room, floorY, table);
    }
    const sig = v
      ? `${pt}|${v.id}|${v.stage}|${v.pins.join(",")}|${v.questions.map((q) => `${q.id}:${q.answered ?? ""}:${q.links.join("+")}`).join(";")}|${v.clues.filter((c) => c.found).length}`
      : `${pt}`;
    if (sig !== this.sig) {
      this.sig = sig;
      drawBoard(this.cv, v, pt);
      this.tex.needsUpdate = true;
    }
  }

  /** The board on the room's longer wall (its back: the north, or the west when the room's deep), the desk things */
  private place(room: Rect, floorY: number, table: { x: number; y: number; yaw: number } | null) {
    for (const c of [...this.root.children]) c.removeFromParent();
    this.desk = new Group();
    const board = new Group();
    const wide = room.w >= room.h;
    if (wide) {
      board.position.set(room.x + room.w / 2, floorY + 1.55, room.y + 0.08);
    } else {
      board.position.set(room.x + 0.08, floorY + 1.55, room.y + room.h / 2);
      board.rotation.y = Math.PI / 2;
    }
    const face = new Mesh(this.geo(new PlaneGeometry(BOARD_W, BOARD_H)), this.boardMat);
    face.position.z = 0.025;
    face.receiveShadow = true;
    face.name = "war-wall-board";
    board.add(face);
    const back = new Mesh(this.geo(new BoxGeometry(BOARD_W + 0.12, BOARD_H + 0.12, 0.04)), this.frameMat);
    back.position.z = 0.0;
    board.add(back);
    this.root.add(board);
    if (!table) return;
    // the table's end nearest the board: two case files, one open, a desk lamp
    const off = { x: 0.55, y: 1 };
    const c = Math.cos(table.yaw);
    const s = Math.sin(table.yaw);
    const tx = table.x + off.x * c - off.y * s;
    const tz = table.y + off.x * s + off.y * c;
    this.desk.position.set(tx, floorY + 0.745, tz);
    this.desk.rotation.y = -table.yaw;
    const fA = new Mesh(this.geo(new BoxGeometry(0.24, 0.012, 0.32)), this.folderMat);
    fA.position.set(0.15, 0.006, 0.1);
    fA.rotation.y = 0.12;
    const fB = new Mesh(this.geo(new BoxGeometry(0.24, 0.02, 0.32)), this.folderMat);
    fB.position.set(0.18, 0.022, 0.08);
    fB.rotation.y = -0.06;
    const open = new Mesh(this.geo(new BoxGeometry(0.46, 0.006, 0.31)), this.paperMat);
    open.position.set(0.55, 0.003, 0.05);
    open.rotation.y = 0.2;
    const base = new Mesh(this.geo(new CylinderGeometry(0.07, 0.08, 0.025, 14)), this.metalMat);
    base.position.set(-0.2, 0.012, -0.15);
    const arm = new Mesh(this.geo(new CylinderGeometry(0.01, 0.01, 0.36, 6)), this.metalMat);
    arm.position.set(-0.2, 0.2, -0.12);
    arm.rotation.x = 0.25;
    const shade = new Mesh(this.geo(new ConeGeometry(0.1, 0.12, 16, 1, true)), this.shadeMat);
    shade.position.set(-0.2, 0.37, -0.02);
    shade.rotation.x = 0.6;
    for (const m of [fA, fB, open, base, arm, shade]) {
      m.castShadow = true;
      this.desk.add(m);
    }
    this.root.add(this.desk);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const g of this.geos) g.dispose();
    this.tex.dispose();
    for (const m of [this.boardMat, this.frameMat, this.paperMat, this.folderMat, this.metalMat, this.shadeMat])
      m.dispose();
  }
}

/** The wall's picture: cork, the case's name, its four questions, the pins, the strings */
function drawBoard(cv: HTMLCanvasElement, v: CaseView | null, pt: boolean) {
  const g = cv.getContext("2d");
  if (!g) return;
  // cork
  g.fillStyle = "#a9794a";
  g.fillRect(0, 0, CW, CH);
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = rnd() < 0.5 ? "rgba(70,40,15,.22)" : "rgba(255,225,170,.14)";
    g.fillRect(rnd() * CW, rnd() * CH, 2 + rnd() * 2, 2 + rnd() * 2);
  }
  const pin = (x: number, y: number, col = "#b8322a") => {
    g.fillStyle = "rgba(0,0,0,.35)";
    g.beginPath();
    g.arc(x + 2, y + 3, 7, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    g.fill();
  };
  const card = (x: number, y: number, w: number, h: number, rot: number, lines: string[], dark = false) => {
    g.save();
    g.translate(x + w / 2, y + h / 2);
    g.rotate(rot);
    g.fillStyle = "rgba(0,0,0,.3)";
    g.fillRect(-w / 2 + 4, -h / 2 + 5, w, h);
    g.fillStyle = dark ? "#2a1f15" : "#f4ecd8";
    g.fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle = dark ? "#f1e7cf" : "#2a2117";
    g.font = "600 17px Georgia, serif";
    lines.forEach((t, i) => {
      g.fillText(t.length > 26 ? `${t.slice(0, 25)}…` : t, -w / 2 + 10, -h / 2 + 26 + i * 21, w - 20);
    });
    g.restore();
    pin(x + w / 2, y + 6);
  };
  if (!v) {
    card(CW / 2 - 140, CH / 2 - 40, 280, 70, -0.02, ["", pt ? "   — nada no mural —" : "   — nothing up —"]);
    return;
  }
  const L = pt ? 1 : 0;
  g.fillStyle = "rgba(20,14,9,.85)";
  g.fillRect(0, 0, CW, 46);
  g.fillStyle = "#f3d27a";
  g.font = "400 26px Georgia, serif";
  g.fillText(v.title[L], 18, 32, CW - 260);
  g.font = "600 15px sans-serif";
  g.fillStyle = "#f1e7cf";
  g.fillText(`${v.byName} · ${stageName(v.stage, pt)}`, CW - 230, 30, 220);
  const qW = CW / 4 - 24;
  const qAt = (i: number) => ({ x: 12 + i * (CW / 4), y: 66 });
  v.questions.forEach((q, i) => {
    const a = qAt(i);
    const ans = q.answered ? (q.options.find((o) => o.id === q.answered)?.name[L] ?? "") : "?";
    card(a.x, a.y, qW, 86, (i - 1.5) * 0.012, [q.q[L], ans], !q.answered);
  });
  const cols = 5;
  const pW = CW / cols - 24;
  const pinAt = (i: number) => ({ x: 12 + (i % cols) * (CW / cols), y: 250 + Math.floor(i / cols) * 110 });
  // strings first, under the cards
  g.strokeStyle = "#b8322a";
  g.lineWidth = 3;
  v.questions.forEach((q, qi) => {
    const a = qAt(qi);
    for (const id of q.links) {
      const i = v.pins.indexOf(id);
      if (i < 0) continue;
      const b = pinAt(i);
      const x1 = b.x + pW / 2;
      const y1 = b.y + 6;
      const x2 = a.x + qW / 2;
      const y2 = a.y + 6;
      g.beginPath();
      g.moveTo(x1, y1);
      g.quadraticCurveTo((x1 + x2) / 2, Math.max(y1, y2) + 30, x2, y2);
      g.stroke();
    }
  });
  v.pins.forEach((id, i) => {
    const b = pinAt(i);
    const c = v.clues.find((q) => q.id === id);
    let text = c?.name?.[L] ?? "";
    if (!c)
      for (const p of v.people) {
        const st = p.says.find((q) => q.id === id);
        if (st) text = `${p.name}: “${st.a?.[L] ?? "…"}”`;
      }
    const words = text.split(" ");
    const lines: string[] = [""];
    for (const w of words) {
      if ((lines[lines.length - 1] + w).length > 24 && lines.length < 3) lines.push("");
      lines[lines.length - 1] += `${w} `;
    }
    card(b.x, b.y, pW, 80, ((i * 37) % 9) / 100 - 0.04, lines.slice(0, 3));
  });
}
