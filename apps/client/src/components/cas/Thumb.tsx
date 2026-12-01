"use client";

import { useEffect, useState } from "react";
import { asset } from "@/lib/asset";

// Plan 138 F8a: the options' pictures, baked offline in the game's own renderer (e2e/cas-thumbs.mts → public/life/cas):
// a sheet a body and a slot, its index in public/life/cas/index.json. A tile shows its cell of the sheet; an option the
// sheets don't have (or before they're in) shows its name.

export interface SheetIndex {
  size: number;
  sheets: Record<string, { url: string; cols: number; items: string[] }>;
}
let index: SheetIndex | null = null;
let loading: Promise<SheetIndex | null> | null = null;
function loadIndex(): Promise<SheetIndex | null> {
  loading ??= fetch(asset("/life/cas/index.json"))
    .then((r) => (r.ok ? (r.json() as Promise<SheetIndex>) : null))
    .then((j) => {
      index = j;
      return j;
    })
    .catch(() => null);
  return loading;
}

/** The sheets' index, once it's in. */
export function useSheets(): SheetIndex | null {
  const [s, set] = useState(index);
  useEffect(() => {
    if (!index) void loadIndex().then(set);
  }, []);
  return s;
}

/** An option's picture: `sheet` "man|hair" and the like, `item` its option; `px` the tile's size. */
export function Thumb({
  sheets,
  sheet,
  item,
  px,
}: {
  sheets: SheetIndex | null;
  sheet: string;
  item: string;
  px: number;
}) {
  const s = sheets?.sheets[sheet];
  const i = s ? s.items.indexOf(item) : -1;
  if (!s || i < 0) return null;
  const rows = Math.ceil(s.items.length / s.cols);
  const col = i % s.cols;
  const row = Math.floor(i / s.cols);
  // (in shares of the box, whatever its size: the sheet as many boxes wide and tall as it has cells, moved to this one)
  const at = (k: number, n: number) => (n > 1 ? (k / (n - 1)) * 100 : 0);
  return (
    <span
      aria-hidden
      className="absolute inset-0"
      style={{
        backgroundImage: `url(${asset(`/life/cas/${s.url}`)})`,
        backgroundSize: `${s.cols * 100}% ${rows * 100}%`,
        backgroundPosition: `${at(col, s.cols)}% ${at(row, rows)}%`,
        backgroundRepeat: "no-repeat",
      }}
      data-px={px}
    />
  );
}
