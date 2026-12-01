"use client";

import { type AvatarLayers, DEFAULT_AVATAR, FACE_AXES, FACE_AXES_V1, faceCode, faceGenes } from "@yutopia/shared";
import { FACE_PARTS, type FacePart, premadeFace, premadeFaces } from "@yutopia/shared/face-parts";
import { notFound } from "next/navigation";
import { useEffect, useState } from "react";
import { optionsOf } from "@/components/cas/catalog";
import { loadChars } from "@/world/art/chars-load";

// Plan 138 F8a: the look screen's option pictures, baked in the game's own renderer (the HUD's pictures: the same people,
// the same clothes) — every option of a slot on the man and the woman in plain colours, as sprite sheets. The script
// e2e/cas-thumbs.mts calls window.__casThumbs and writes public/life/cas. Dev only (or NEXT_PUBLIC_YUTOPIA_SHOTS=1).
//   /dev/cas-thumbs

const CELL = 160;
const COLS = 6;
/** Each slot's sheet: what's put on, framed where. */
const SLOTS: { key: keyof AvatarLayers; focus: "head" | "chest" | "legs" | "feet" }[] = [
  { key: "hair", focus: "head" },
  { key: "beard", focus: "head" },
  { key: "top", focus: "chest" },
  { key: "outer", focus: "chest" },
  { key: "bottom", focus: "legs" },
  { key: "shoes", focus: "feet" },
  { key: "accessory", focus: "head" },
  { key: "eyewear", focus: "head" },
  { key: "extra", focus: "chest" },
];
/** (plan 139) how each part of the face is framed: turned (radians), how near, where (m from the eyes, the head.s own space) */
const PART_FRAME: Record<FacePart, [number, { zoom?: number; at?: [number, number, number] }]> = {
  head: [0.38, { at: [0, -0.055, 0] }],
  eyes: [0.3, { zoom: 2.6, at: [0, 0, 0.01] }],
  brows: [0.3, { zoom: 2.4, at: [0, 0.02, 0.01] }],
  nose: [0.5, { zoom: 2.2, at: [0, -0.035, 0.06] }],
  mouth: [0.38, { zoom: 2.4, at: [0, -0.08, 0.02] }],
  jaw: [0.7, { zoom: 1.3, at: [0, -0.1, -0.02] }],
  ears: [1.35, { zoom: 2, at: [-0.075, -0.03, -0.09] }],
};
/** A plain look to show each option on (soft greys and blues: the colours are picked on the screen). */
function plain(gender: "man" | "woman"): AvatarLayers {
  return {
    ...DEFAULT_AVATAR,
    gender: gender === "woman" ? "feminine" : "masculine",
    hair: gender === "woman" ? "bob" : "short",
    hairColor: "#3b2a20",
    skin: "#c68a5e",
    top: "tee",
    topColor: "#9aa9ba",
    bottom: "jeans",
    bottomColor: "#56657a",
    shoes: "sneakers",
    shoesColor: "#e9e5dd",
    shoesColor2: "#f4f1ea",
    accessory: "none",
    accessoryColor: "#7d6c5c",
    eyewear: "none",
    eyewearColor: "#2a2420",
    extra: "none",
    extraColor: "#8a6a50",
    outer: "none",
    outerColor: "#6d7f72",
    face: faceCode({ ...faceGenes(7), old: 0.05, muscle: 0.1 }),
  };
}

async function bake(gender: "man" | "woman"): Promise<Record<string, { url: string; cols: number; items: string[] }>> {
  const C = await loadChars();
  const pics = C.pictures();
  await pics.ready();
  const out: Record<string, { url: string; cols: number; items: string[] }> = {};
  const sheet = async (
    name: string,
    items: string[],
    lookOf: (v: string) => AvatarLayers,
    focus: "face" | (typeof SLOTS)[0]["focus"],
    yaw?: number,
    near?: { zoom?: number; at?: [number, number, number] },
  ) => {
    const rows = Math.ceil(items.length / COLS);
    const c = document.createElement("canvas");
    c.width = COLS * CELL;
    c.height = rows * CELL;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    for (let i = 0; i < items.length; i++) {
      if (items[i] === "none") continue;
      const a = lookOf(items[i]);
      await pics.whenReady(a);
      let url: string | null = null;
      for (let k = 0; k < 20 && !url; k++) {
        url = pics.thumb(a, focus, CELL, yaw, near);
        if (!url) await new Promise((r) => setTimeout(r, 100));
      }
      if (!url) continue;
      const img = new Image();
      img.src = url;
      await img.decode();
      g.drawImage(img, (i % COLS) * CELL, Math.floor(i / COLS) * CELL, CELL, CELL);
    }
    out[`${gender}|${name}`] = { url: c.toDataURL("image/webp", 0.86), cols: COLS, items };
  };
  const base = plain(gender);
  for (const s of SLOTS) {
    const items = [...optionsOf(s.key)];
    await sheet(
      String(s.key),
      items,
      (v) => {
        const a = { ...base, [s.key]: v };
        // (a beard on a short crop, glasses and hats on a plain head, a layer over a tee)
        if (s.key === "beard") a.hair = "crew";
        if (s.key === "accessory" || s.key === "eyewear") a.hair = gender === "woman" ? "bob" : "short";
        return a;
      },
      s.focus,
    );
  }
  // the face's premades (and "from my name": the plain look's own face)
  await sheet(
    "face",
    ["own", ...Object.keys(premadeFaces(gender))],
    (k) => ({
      ...base,
      face: k === "own" ? base.face : faceCode(premadeFace(premadeFaces(gender)[k] ?? {}, { old: 0.05, muscle: 0.1 })),
    }),
    "face",
  );
  // (plan 139) each part's shapes on a plain face, framed on that part
  for (const [region, shapes] of Object.entries(FACE_PARTS)) {
    const [yaw, near] = PART_FRAME[region as FacePart];
    await sheet(
      `face-${region}`,
      Object.keys(shapes),
      (k) => ({
        ...base,
        // (the ears seen: the woman's bob over them — her hair up in a bun for these)
        ...(region === "ears" && gender === "woman" ? { hair: "bun" } : {}),
        face: faceCode(premadeFace(shapes[k] ?? {}, { old: 0.05, muscle: 0.1 })),
      }),
      "face",
      yaw,
      near,
    );
  }
  return out;
}

export default function CasThumbs() {
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_YUTOPIA_SHOTS !== "1") notFound();
  const [said, setSaid] = useState("ready: window.__casThumbs('man' | 'woman')");
  useEffect(() => {
    Object.assign(window, {
      // (one face up close: premades tried out — plan 138)
      __casFace: async (
        g: "man" | "woman",
        genes: Record<string, number>,
        px = 320,
        over: Partial<AvatarLayers> = {},
      ) => {
        const C = await loadChars();
        const pics = C.pictures();
        await pics.ready();
        // (`raw`: the code written as given, not through faceCode — faceOf still keeps each axis to FACE_REACH: raise that
        // there to try a shape past it)
        const raw = (genes as { raw?: number }).raw;
        const code = raw
          ? [
              ...FACE_AXES.slice(0, FACE_AXES_V1).map((k) => Math.round((genes[k] ?? 0) / 0.15)),
              Math.round((genes.old ?? 0) * 9),
              0,
              ...FACE_AXES.slice(FACE_AXES_V1).map((k) => Math.round((genes[k] ?? 0) / 0.15)),
            ].join(",")
          : faceCode(genes);
        const a = { ...plain(g), ...over, face: code };
        await pics.whenReady(a);
        let url: string | null = null;
        for (let k = 0; k < 20 && !url; k++) {
          const G = genes as { yaw?: number; zoom?: number; at?: [number, number, number] };
          url = pics.thumb(a, "face", px, G.yaw, { zoom: G.zoom, at: G.at });
          if (!url) await new Promise((r) => setTimeout(r, 100));
        }
        return url;
      },
      __casThumbs: async (g: "man" | "woman") => {
        setSaid(`baking ${g}…`);
        const r = await bake(g);
        setSaid(`${g}: ${Object.keys(r).length} sheets`);
        return r;
      },
    });
  }, []);
  return <main style={{ padding: 24, fontFamily: "system-ui" }}>{said}</main>;
}
