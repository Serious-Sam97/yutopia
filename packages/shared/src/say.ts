// (plan 150 F6a) The server's words in both languages: one helper every feature's `say` uses, so a toast reaches each
// player in the game's language (the client picks `pt` when it's in Portuguese — controller.ts's "toast").

/** A toast's payload in both languages (`pt` left out when it's the same as `en`). */
export function bi(en: string, pt?: string): { text: string; pt?: string } {
  return pt && pt !== en ? { text: en, pt } : { text: en };
}
