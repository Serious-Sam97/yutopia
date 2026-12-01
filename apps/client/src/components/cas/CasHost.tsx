"use client";

import { type AvatarLayers, type Outfit, parseAvatar, parseOutfits, wearOutfit } from "@yutopia/shared";
import { useEffect, useState } from "react";
import { useWorld } from "@/components/hud/ctx";
import { yutopia } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { hud } from "@/world/store";
import { CasScreen } from "./CasScreen";
import { w } from "./catalog";
import { casMusic, casSound } from "./sound";

// Plan 138: the look screen in the world, at a wardrobe — the one place a look is changed. It starts from the look saved
// in the API (the room's copy can be older) with its outfits; while it's up the world isn't drawn under it (the view's
// `casHold`) and the music plays; Done saves to the API and then tells the room (everyone sees the new look — and the
// spin, Person3D); leaving lets the wardrobe go (its doors shut).

interface Start {
  look: AvatarLayers;
  outfits: Outfit[];
  outfit: number;
  name: string;
}

/** Mine, as the API has it (the room's while it answers). */
function useMine(): Start | null {
  const c = useWorld();
  const [s, set] = useState<Start | null>(null);
  useEffect(() => {
    const me = c?.personByUid(c.myUid());
    const name = me?.name ?? "";
    const room = parseAvatar(me?.avatar);
    let gone = false;
    yutopia
      .avatar()
      .then((r) => {
        if (gone) return;
        const look = parseAvatar(r.avatar);
        const outfits = parseOutfits(r.avatar.outfits, look, w("outfitName"));
        const outfit = Math.max(0, Math.min(outfits.length - 1, Number(r.avatar.outfit) || 0));
        set({ look, outfits, outfit, name });
      })
      .catch(() => {
        if (!gone) set({ look: room, outfits: parseOutfits(null, room, w("outfitName")), outfit: 0, name });
      });
    return () => {
      gone = true;
    };
  }, [c]);
  return s;
}

/** Saved to the API, then sent to the room. */
async function save(c: ReturnType<typeof useWorld>, look: AvatarLayers, outfits: Outfit[], outfit: number) {
  const saved = (await yutopia.saveAvatar(look, outfits.length ? { outfits, outfit } : undefined)).avatar;
  c?.send("avatar", { avatar: parseAvatar(saved) });
  return true;
}

// (`objectId`: the wardrobe — the host is made again for another one)
export function CasHost(_p: { objectId: string }) {
  useLang();
  const c = useWorld();
  const start = useMine();
  useEffect(() => {
    if (c?.tp) c.tp.casHold = true;
    casMusic(true);
    return () => {
      if (c?.tp) c.tp.casHold = false;
      casMusic(false);
    };
  }, [c]);
  const close = () => hud.set({ panel: { kind: null } });
  // (while it's being fetched the world isn't drawn: its keys kept from it — Esc leaves)
  const loading = !start;
  useEffect(() => {
    if (!loading) return;
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        hud.set({ panel: { kind: null } });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [loading]);
  if (!start)
    return (
      <div
        className="gl fixed inset-0 z-[60] flex items-center justify-center"
        style={{ background: "var(--cas-stage)" }}
      >
        <div className="gl-panel gl-tag">{w("loading")}</div>
      </div>
    );
  return (
    <CasScreen
      mode="wardrobe"
      look={start.look}
      name={start.name}
      outfits={start.outfits}
      outfit={start.outfit}
      onCancel={close}
      onDone={async (look, outfits, outfit) => {
        await save(c, look, outfits, outfit);
        close();
        return true;
      }}
    />
  );
}

/** (F6a) At a wardrobe, one of the saved outfits put on without the screen: a small glass list. */
export function OutfitsPicker() {
  useLang();
  const c = useWorld();
  const start = useMine();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => hud.set({ panel: { kind: null } });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      hud.set({ panel: { kind: null } });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const several = !!start && start.outfits.length > 1;
  return (
    <div className="gl pointer-events-auto fixed inset-0 z-[55] flex items-center justify-center">
      {/* (a click off it closes it) */}
      <button
        type="button"
        aria-label={w("cancel")}
        tabIndex={-1}
        className="absolute inset-0 cursor-default"
        onClick={close}
      />
      <div
        role="dialog"
        aria-label={w("wearTitle")}
        className="gl-panel gl-pop relative flex w-[320px] flex-col gap-2 p-4"
      >
        <h3 className="gl-title !text-[18px]">{w("wearTitle")}</h3>
        {!start && <p className="text-[13px] font-bold">{w("loading")}</p>}
        {start && !several && (
          <p className="text-[13px] font-bold" style={{ color: "var(--glass-dim)" }}>
            {w("noOutfits")}
          </p>
        )}
        {start &&
          several &&
          start.outfits.map((o, i) => (
            <button
              key={`${o.name}${i}`}
              type="button"
              className="gl-btn justify-start"
              aria-pressed={i === start.outfit}
              data-cas-wear={i}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setFailed(false);
                casSound("spin");
                // (not saved: said so, the list left up to try again)
                const ok = await save(c, wearOutfit(start.look, o), start.outfits, i).catch(() => false);
                setBusy(false);
                if (ok) close();
                else setFailed(true);
              }}
            >
              {o.name}
            </button>
          ))}
        {failed && (
          <p role="alert" className="text-[13px] font-bold" style={{ color: "var(--glass-bad)" }}>
            {w("notSaved")}
          </p>
        )}
        <button type="button" className="gl-btn gl-sm self-end" onClick={close}>
          {w("cancel")}
        </button>
      </div>
    </div>
  );
}
