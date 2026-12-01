// Plan 137 — the clip packs' encoding, decoded: base64 little-endian Int16 (tools/art/anim: the people's pack, the
// skate's). Its own small module, nothing imported: the skate's chunk reads its clips through it without the people's.

/** A base64 run of little-endian Int16s. */
export const int16s = (b64: string) => {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Int16Array(u8.buffer);
};

/** (plan 137 phase 12) The skate's clips in the new pack's encoding (tools/art/anim/skate_pack.py: each moving channel
 *  `{s, d}` — its scale and base64 Int16 —, a still one its number, the sample times in ms) back to the numbers the
 *  skate's player plays (world/skate/pose.ts `AnimDoc`, version 1's shape). */
export function decodeSkate<T>(raw: {
  version: number;
  clips: Record<string, { t: string; ch: Record<string, number | { s: number; d: string }> }>;
}): T | null {
  if (raw.version !== 2) return null;
  const clips: Record<string, unknown> = {};
  for (const [id, c] of Object.entries(raw.clips)) {
    const ch: Record<string, number | number[]> = {};
    for (const [k, v] of Object.entries(c.ch))
      ch[k] = typeof v === "number" ? v : Array.from(int16s(v.d), (x) => x * v.s);
    clips[id] = { ...c, t: Array.from(int16s(c.t), (x) => x / 1000), ch };
  }
  return { ...raw, version: 1, clips } as T;
}
