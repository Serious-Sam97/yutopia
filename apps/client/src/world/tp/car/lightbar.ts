// (plan 152 phase 5) The police light bar's flash pattern: its LED modules (tools/art/cars/extras.py "lightbar":
// four red on the left half, four blue on the right, numbered out from the middle; the white takedown lights; the
// SUV push bar's two pods) lit by a 1.6 s cycle in four parts, as a real bar's "quad flash, wig-wag, all":
//   0.0–0.4  the red half's quad flash (four 50 ms pulses)
//   0.4–0.8  the blue half's
//   0.8–1.2  the crossing wig-wag: the red's inner pair with the blue's outer, then the other two, 8 times a second
//   1.2–1.6  everything twice (a double strobe), the takedown lights between the pulses
// The pods follow their side (the red one with the red half, the blue with the blue). Each 0..1; the model sets its
// modules' glow from it (glb.ts setBeacon). Pure: the same `t` gives the same lamps on every client.

export const BAR_CYCLE = 1.6;

export interface BarLamps {
  r: [number, number, number, number];
  b: [number, number, number, number];
  /** the takedown lights (white, ahead) */
  w: number;
  /** the push bar's pods */
  pr: number;
  pb: number;
}

export const barLamps = (): BarLamps => ({ r: [0, 0, 0, 0], b: [0, 0, 0, 0], w: 0, pr: 0, pb: 0 });

const quad = (u: number) => (u < 0.4 && u % 0.1 < 0.05 ? 1 : 0);

/** The bar's lamps at `t` (s), into `out` (nothing made: it's asked every frame for each bar). */
export function barPattern(t: number, out: BarLamps = barLamps()): BarLamps {
  const u = ((t % BAR_CYCLE) + BAR_CYCLE) % BAR_CYCLE;
  let w = 0;
  if (u < 0.8) {
    const red = u < 0.4;
    const k = quad(red ? u : u - 0.4);
    for (let i = 0; i < 4; i++) {
      out.r[i] = red ? k : 0;
      out.b[i] = red ? 0 : k;
    }
  } else if (u < 1.2) {
    const odd = Math.floor((u - 0.8) / 0.0625) % 2 === 1;
    for (let i = 0; i < 4; i++) {
      const inner = i < 2;
      out.r[i] = inner !== odd ? 1 : 0;
      out.b[i] = inner === odd ? 1 : 0;
    }
  } else {
    const v = u - 1.2;
    const on = v < 0.12 || (v >= 0.2 && v < 0.32) ? 1 : 0;
    for (let i = 0; i < 4; i++) out.r[i] = out.b[i] = on;
    w = 1 - on;
  }
  out.w = w;
  out.pr = Math.max(out.r[0], out.r[1], out.r[2], out.r[3]);
  out.pb = Math.max(out.b[0], out.b[1], out.b[2], out.b[3]);
  return out;
}
