"use client";

import { useEffect, useState } from "react";
import { useTr } from "@/lib/i18n";
import type { Phone } from "@/world/phone";
import { useWorld } from "./ctx";
import { Icon } from "./icons";

// (plan 173 phase 6) a person in the world, by the phone: Text · Call · Add contact — on their card and in the
// people list. The phone's chunk loads on the first press (or is there already: it loads soon after arriving).
export function PersonPhone({ uid, compact = false }: { uid: number; compact?: boolean }) {
  const t = useTr();
  const w = useWorld();
  const [added, setAdded] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void w?.ensurePhone().then(async (ph) => {
      if (!ph) return;
      await ph.loadContacts();
      if (live) setAdded(ph.isContact(uid));
    });
    return () => {
      live = false;
    };
  }, [w, uid]);
  if (!w) return null;
  const phone = (f: (ph: Phone) => unknown) => void w.ensurePhone().then((ph) => ph && f(ph));
  const btn = compact ? "ghost-btn" : "deck-btn flex-1 flex items-center justify-center gap-1.5";
  const h = compact ? undefined : { height: 32 };
  return (
    <>
      <button
        type="button"
        className={btn}
        style={h}
        data-person-text={uid}
        onClick={() => phone((ph) => ph.openThreadWith([uid]))}
      >
        {!compact && <Icon name="chat" size={14} />}
        {t("personText")}
      </button>
      <button
        type="button"
        className={btn}
        style={h}
        data-person-call={uid}
        onClick={() => phone((ph) => ph.calls.start([uid]))}
      >
        {!compact && <Icon name="phone" size={14} />}
        {t("personCall")}
      </button>
      {added === false && (
        <button
          type="button"
          className={btn}
          style={h}
          data-person-add={uid}
          title={t("personAdd")}
          onClick={() => phone(async (ph) => (await ph.addContact(uid)) && setAdded(true))}
        >
          {!compact && <Icon name="plus" size={14} />}
          {compact ? "+" : t("personAdd")}
        </button>
      )}
    </>
  );
}
