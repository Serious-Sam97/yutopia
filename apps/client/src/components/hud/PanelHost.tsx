"use client";

import dynamic from "next/dynamic";
import { hud, useHud } from "@/world/store";
import { extraPanels } from "./panels";

const SettingsPanel = dynamic(() => import("./SettingsPanel").then((m) => m.SettingsPanel), { ssr: false });
const ControllersPanel = dynamic(() => import("./ControllersPanel").then((m) => m.ControllersPanel), { ssr: false });

const PetPanel = dynamic(() => import("./PetPanel").then((m) => m.PetPanel), { ssr: false });
// (plan 123) a placed NPC's card
const NpcCard = dynamic(() => import("./NpcCard").then((m) => m.NpcCard), { ssr: false });
// (plan 130) a home lot's card
const LotCard = dynamic(() => import("./LotCard").then((m) => m.LotCard), { ssr: false });
// (plan 138 F6a) a saved outfit put on at a wardrobe
const OutfitsPicker = dynamic(() => import("@/components/cas/CasHost").then((m) => m.OutfitsPicker), { ssr: false });
// (plan 150 F2a) a cash machine's own screen
const AtmScreen = dynamic(() => import("./AtmScreen").then((m) => m.AtmScreen), { ssr: false });
// (plan 156 phase B) a job's offer, at its place before the hire
const JobOffer = dynamic(() => import("./JobOffer").then((m) => m.JobOffer), { ssr: false });
const JobDesk = dynamic(() => import("./JobDesk").then((m) => m.JobDesk), { ssr: false });
const BookingSheet = dynamic(() => import("./BookingSheet").then((m) => m.BookingSheet), { ssr: false });
const EmoteWheel = dynamic(() => import("./EmoteWheel").then((m) => m.EmoteWheel), { ssr: false });
// the admins' panel (docs/plan/48-the-admin.md): only ever loaded for an admin
// (plan 125 phase 6) the new UI's pause menu: its own chunk (the map's drawing)
const LampPause = dynamic(() => import("./lamp/LampPause").then((m) => m.LampPause), { ssr: false });
const LampCase = dynamic(() => import("./lamp/LampCase").then((m) => m.LampCase), { ssr: false });
const AdminPanel = dynamic(() => import("./admin/AdminPanel").then((m) => m.AdminPanel), { ssr: false });

export function PanelHost() {
  const panel = useHud((s) => s.panel);
  if (!panel.kind) return null;
  if (panel.kind === "pause") return <LampPause />;
  if (panel.kind === "case") return <LampCase />;
  if (panel.kind === "settings") return <SettingsPanel />;
  if (panel.kind === "pads") return <ControllersPanel onClose={() => hud.set({ panel: { kind: "settings" } })} />;
  if (panel.kind === "pets") return <PetPanel />;
  if (panel.kind === "npc") return <NpcCard objectId={panel.objectId ?? ""} />;
  if (panel.kind === "lot") return <LotCard objectId={panel.objectId ?? ""} />;
  if (panel.kind === "outfits") return <OutfitsPicker />;
  if (panel.kind === "atm") return <AtmScreen objectId={panel.objectId ?? ""} />;
  if (panel.kind === "job-offer") return <JobOffer objectId={panel.objectId ?? ""} />;
  if (panel.kind === "job-desk") return <JobDesk objectId={panel.objectId ?? ""} />;
  if (panel.kind === "law-sheet") return <BookingSheet />;
  // (the look screen: WorldView draws it, over the HUD)
  if (panel.kind === "wardrobe") return null;
  if (panel.kind === "emotes") return <EmoteWheel objectId={panel.objectId ?? ""} />;
  if (panel.kind === "admin") return <AdminPanel />;
  const Extra = extraPanels[panel.kind];
  return Extra ? <Extra objectId={panel.objectId ?? ""} /> : null;
}
