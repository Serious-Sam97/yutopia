"use client";

import { type AvatarLayers, parseAvatar } from "@yutopia/shared";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getToken, yutopia } from "@/lib/api";

// Plan 138 F9a: a new player's first look — the wardrobe's look screen on its stage before they go into town (The Sims'
// Create a Sim before moving in). Sign-up comes here; Done saves it and goes into the world. After this, a look is
// changed only at a wardrobe: someone with a look of their own already is sent on into town, and one whose sign-in
// has lapsed to the sign-in page (else every Done would fail, with no way out).
const CasScreen = dynamic(() => import("@/components/cas/CasScreen").then((m) => m.CasScreen), { ssr: false });

export default function CreatePage() {
  const router = useRouter();
  const [start, setStart] = useState<{ look: AvatarLayers; name: string } | null>(null);
  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    void Promise.all([yutopia.avatar(), yutopia.me()])
      .then(([a, me]) => {
        if (a.saved) router.replace("/");
        else setStart({ look: parseAvatar(a.avatar ?? {}), name: me.user.name });
      })
      .catch(() => router.replace("/login"));
  }, [router]);
  if (!start) return <main className="gl h-full w-full" style={{ background: "var(--cas-stage)" }} />;
  return (
    <CasScreen
      mode="first"
      look={start.look}
      name={start.name}
      onCancel={() => router.replace("/")}
      onDone={async (look, outfits, outfit) => {
        await yutopia.saveAvatar(look, { outfits, outfit });
        router.replace("/");
        return true;
      }}
    />
  );
}
