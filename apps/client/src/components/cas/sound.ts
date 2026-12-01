import { mixer } from "@/world/audio";
import { buildMusic } from "@/world/build/music";

// Plan 138 F12a: the look screen's sounds — a soft pop when a piece is picked, a tick on the tabs, a rising pair on a spin
// and on Done — and its music: build mode's light jazz and bossa (Kevin MacLeod, CC BY 4.0, already credited in
// Settings → Credits), faded in while the screen's up.

export function casSound(kind: "pick" | "soft" | "spin" | "done") {
  mixer.blip(kind === "pick" ? "pop" : kind === "soft" ? "click" : "join");
}

/** The music while the screen is up (`on`) or not. */
export function casMusic(on: boolean) {
  void mixer.resume();
  buildMusic.want("cas", on);
}
