"use client";

import { useTr } from "@/lib/i18n";
import { type Notice, useHud } from "@/world/store";
import { Face } from "../Face";

// (docs/plan/173-the-phone.md phase 5, F5a) the phone over the minimap, GTA's way: its notices as cards (a face or
// the app's mark, who, the first line — 5 s, three at most, the newest on top), a call as a card that stays while it
// rings (↑ answer · Backspace decline — no phone rising), and the phone's mark by the map: the unread count, shaking
// while it rings. On the page (a few hundred bytes): the cards are filled by the phone's notify() in its own chunk.

// the apps' marks: a stroke each (the phone's own icons live in its chunk)
const MARK: Record<string, string> = {
  messages: "M4 5h16v11H9l-5 4z",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1",
  car: "M4 16v-4l2-5h12l2 5v4zM4 12h16M8 16.5h.01M16 16.5h.01",
  briefcase: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  store: "M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0",
  vortex: "M12 4a8 8 0 1 0 8 8M12 8a4 4 0 1 0 4 4",
};

function Mark({ n, tint, size = 34 }: { n?: string; tint?: string; size?: number }) {
  return (
    <span
      className="l-pmark"
      style={{ width: size, height: size, background: tint ?? "linear-gradient(150deg,#ff2d95,#7a3bdc)" }}
    >
      <svg viewBox="0 0 24 24" width={size * 0.55} height={size * 0.55} aria-hidden="true">
        <path
          d={MARK[n ?? "messages"] ?? MARK.messages}
          fill="none"
          stroke="#fff"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function Card({ n }: { n: Notice }) {
  return (
    <div className={`l-pcard k-${n.kind}`} data-phone-card={n.kind} key={n.id}>
      {n.avatar ? (
        <span className="l-pface">
          <Face avatar={n.avatar} name={n.title} size={34} />
          <Mark n={n.mark} tint={n.tint} size={16} />
        </span>
      ) : (
        <Mark n={n.mark} tint={n.tint} />
      )}
      <span className="l-ptext">
        <b>{n.title}</b>
        <span>{n.body}</span>
      </span>
    </div>
  );
}

/** the call card: stays while it rings; the keys answer it without the phone */
function CallCard() {
  const t = useTr();
  const caller = useHud((s) => s.phone.caller);
  const open = useHud((s) => s.phone.open);
  if (!caller || open) return null;
  return (
    <div className="l-pcard l-pcall" data-phone-callcard="">
      <span className="l-pface">
        <Face avatar={caller.avatar} name={caller.name} size={40} />
      </span>
      <span className="l-ptext">
        <b>
          {caller.name}
          {caller.group > 0 ? ` +${caller.group}` : ""}
        </b>
        <span>{t(caller.video ? "cardVideo" : "cardCall")}</span>
        <span className="l-pkeys">
          <span className="l-key sm">↑</span> {t("cardAnswer")} <span className="l-key sm">⌫</span> {t("cardDecline")}
        </span>
      </span>
    </div>
  );
}

/** the cards over the minimap, above the feed's lines (LampHud's Feed draws them in its column) */
export function PhoneCards() {
  const cards = useHud((s) => s.phone.cards);
  const open = useHud((s) => s.phone.open);
  // (with the phone out the same notice slides down inside its screen instead)
  const shown = open ? [] : (cards ?? []).slice(-3).reverse();
  return (
    <>
      <CallCard />
      {shown.map((n) => (
        <Card key={n.id} n={n} />
      ))}
    </>
  );
}

/** the phone's mark by the map: what's unread; it shakes while ringing (on do-not-disturb it only counts) */
export function PhoneMark() {
  const t = useTr();
  const badge = useHud((s) => s.phone.badge);
  const ringing = useHud((s) => s.phone.ringing && !s.phone.quiet);
  const loaded = useHud((s) => s.phone.loaded);
  if (!loaded || (!badge && !ringing)) return null;
  return (
    <div
      className={`l-phone${ringing ? " ring" : ""}`}
      data-phone-mark={badge}
      title={t("phoneMark").replace("{n}", String(badge))}
      style={{ left: 356, bottom: 58 }}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <rect x="7" y="3" width="10" height="18" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M11 18h2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      {badge > 0 && <b>{badge > 99 ? "99+" : badge}</b>}
    </div>
  );
}
