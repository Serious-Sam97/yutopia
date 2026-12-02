// The action wheel's pages, over the wheel (plan 140 follow-up): which one's up — its name, its dots and "1/2" — and,
// down its right diagonal, R to the next with the next one's name. Shared by the weapon wheel and the second wheel.
const PAGES = [
  ["Weapons", "Armas"],
  ["Things", "Itens"],
] as const;

/** How big the wheel is drawn (1: its full size): the header over it and its bottom name over the keys' row, kept
 *  inside a short window (720 high: ~0.82). */
export function wheelScale(cy: number): number {
  return Math.max(0.55, Math.min(1, (cy - 14) / 426, (cy - 66) / 362));
}

export function WheelHeader({ page, cx, cy, r, pt }: { page: number; cx: number; cy: number; r: number; pt: boolean }) {
  const n = PAGES.length;
  const next = PAGES[(page + 1) % n];
  // (over the top sector's name — which stands r + 50 out when it's pointed; the wheel's scale keeps it on screen)
  const top = cy - r - 126;
  return (
    <div data-wheel-header={page + 1} style={{ pointerEvents: "none" }}>
      <div
        className="absolute l-sh"
        style={{ left: cx, top, transform: "translateX(-50%)", textAlign: "center", whiteSpace: "nowrap" }}
      >
        <div style={{ font: "400 34px/1 var(--f-num)", letterSpacing: ".12em", color: "#f3d27a" }}>
          {(pt ? PAGES[page][1] : PAGES[page][0]).toUpperCase()}
        </div>
        <div
          style={{
            marginTop: 7,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            font: "400 15px/1 var(--f-num)",
            letterSpacing: ".18em",
            color: "rgba(255,255,255,.75)",
          }}
        >
          {PAGES.map(([en], i) => (
            <span
              key={en}
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                background: i === page ? "#f3d27a" : "transparent",
                border: `1.5px solid ${i === page ? "#f3d27a" : "rgba(255,255,255,.6)"}`,
              }}
            />
          ))}
          <span style={{ marginLeft: 2 }}>
            {page + 1}/{n}
          </span>
        </div>
      </div>
      {/* R, down the right diagonal: to the next */}
      <div
        className="absolute l-sh"
        style={{
          left: cx + 118,
          top: top + 30,
          display: "flex",
          alignItems: "center",
          gap: 7,
          font: "800 12px/1 var(--f-sans)",
          letterSpacing: ".16em",
          textTransform: "uppercase",
          color: "#fff",
          transform: "rotate(14deg)",
          transformOrigin: "left center",
          whiteSpace: "nowrap",
        }}
      >
        <span className="l-key">R</span>
        <span style={{ opacity: 0.85 }}>{pt ? next[1] : next[0]}</span>
        <span style={{ font: "400 22px/1 var(--f-num)", color: "#f3d27a", marginTop: -2 }}>›</span>
      </div>
    </div>
  );
}
