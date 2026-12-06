"use client";

import { notFound } from "next/navigation";
import { useEffect, useState } from "react";
import { SHOTS } from "./fixtures";

// Dev-only review sheet of the phone (docs/plan/173-the-phone.md phase 0): every screen of every
// app, each a real phone in its own frame (/dev/phone/one — its own page, so its own phone).
//   /dev/phone                     every screen, dark and light
//   /dev/phone?theme=dark          one theme
//   /dev/phone?only=home,thread    some screens
//   /dev/phone?text=large          the text size setting
// A screen that needs the world (Maps, Bank, Jobs) draws what it can here.

const W = 1280; // each frame's page: a desktop window (under 640 px the phone is the touch sheet)
const H = 820;
const AT_ONCE = 4;

type Rect = { x: number; y: number; w: number; h: number } | null;

function Frame({
  id,
  label,
  theme,
  text,
  rect,
  load,
}: {
  id: string;
  label: string;
  theme: string;
  text: string;
  rect: Rect | undefined;
  load: boolean;
}) {
  const pad = 10;
  // the phone itself, or (the camera: the whole screen) the window at a quarter
  const box =
    rect === null
      ? { w: W / 4, h: H / 4, k: 0.25, x: 0, y: 0 }
      : rect
        ? { w: rect.w + pad * 2, h: rect.h + pad * 2, k: 1, x: rect.x - pad, y: rect.y - pad }
        : { w: 230, h: 450, k: 1, x: W - 250, y: H - 540 };
  return (
    <figure style={{ margin: 0 }} data-dev-frame={`${id}|${theme}`} data-ready={rect !== undefined || undefined}>
      <div style={{ width: box.w, height: box.h, overflow: "hidden", position: "relative", borderRadius: 10 }}>
        {load && (
          <iframe
            title={label}
            src={`/dev/phone/one?s=${id}&theme=${theme}&text=${text}`}
            width={W}
            height={H}
            style={{
              position: "absolute",
              left: -box.x * box.k,
              top: -box.y * box.k,
              border: 0,
              transform: `scale(${box.k})`,
              transformOrigin: "0 0",
            }}
          />
        )}
      </div>
      <figcaption style={{ marginTop: 6, opacity: 0.8 }}>
        {label} · {theme}
      </figcaption>
    </figure>
  );
}

export default function PhoneSheet() {
  if (process.env.NODE_ENV === "production") notFound();
  const [q, setQ] = useState<URLSearchParams | null>(null);
  useEffect(() => setQ(new URLSearchParams(location.search)), []);
  // where each frame's phone is (it says so); a few frames load at a time (the dev server chokes on 70)
  const [rects, setRects] = useState<Record<string, Rect>>({});
  useEffect(() => {
    const on = (e: MessageEvent) => {
      const d = e.data as { devPhone?: string; rect?: Rect; theme?: string };
      if (d?.devPhone) setRects((r) => ({ ...r, [`${d.devPhone}|${d.theme}`]: d.rect ?? null }));
    };
    addEventListener("message", on);
    return () => removeEventListener("message", on);
  }, []);
  if (!q) return null;
  const themes = q.get("theme") ? [q.get("theme") as string] : ["dark", "light"];
  const only = q.get("only")?.split(",");
  const text = q.get("text") ?? "normal";
  const shots = SHOTS.filter((s) => !only || only.includes(s.id));
  return (
    <main
      style={{
        padding: 16,
        background: "#1a1410",
        color: "#efe4cc",
        font: "12px ui-monospace, monospace",
        minHeight: "100vh",
      }}
    >
      <h1 style={{ fontSize: 14, margin: "0 0 12px" }}>
        Vortex Mobile — {shots.length} screens × {themes.join(" + ")} · text {text}
      </h1>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 18, alignItems: "flex-start" }}>
        {shots
          .flatMap((s) => themes.map((th) => ({ s, th })))
          .map(({ s, th }, i) => (
            <Frame
              key={`${s.id}|${th}`}
              id={s.id}
              label={s.label}
              theme={th}
              text={text}
              rect={rects[`${s.id}|${th}`]}
              load={i < Object.keys(rects).length + AT_ONCE}
            />
          ))}
      </div>
    </main>
  );
}
