"use client";

import { lang } from "@/lib/i18n";
import { mixer } from "../audio";
import { biIn } from "../npc-words";
import type { Phone } from ".";
import { LineTone, ui } from "./sounds";
import { phone } from "./store";

// The keypad's secret numbers (shared SECRET_NUMBERS): old lines that still pick up — M. Vex's tape, static, a
// voicemail from 1989 — said in the browser's speech, pitched down, over the line's hiss. (Vortex himself left the
// phone 2026-12-06: no contact, thread, texts or calls of his.)

export class TapeLines {
  private speaking = false;
  private stopCall: (() => void) | null = null;

  constructor(private readonly ph: Phone) {}

  // (plan 173) his voice by the page's language: a line that has Portuguese is said in Portuguese, by a Brazilian
  // voice, when the page is in Portuguese; the rest in English, by an American one — a man's where there is one
  private async say(line: string): Promise<void> {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    const pt = lang() === "pt" && line.includes(BI);
    const text = biIn(line, pt);
    const words = text.replace(/\*[^*]+\*/g, " ").trim();
    if (!synth || !words) return sleep(Math.min(6000, 1200 + text.length * 45));
    const v = await voiceFor(synth, pt);
    return new Promise((done) => {
      const u = new SpeechSynthesisUtterance(words);
      u.lang = pt ? "pt-BR" : "en-US";
      u.pitch = 0.55;
      u.rate = pt ? 1.04 : 0.98;
      u.volume = Math.min(1, mixer.voiceLevel() + 0.1);
      if (v) u.voice = v;
      this.speaking = true;
      const fin = () => {
        this.speaking = false;
        done();
      };
      u.onend = fin;
      u.onerror = fin;
      synth.speak(u);
      // some browsers never fire onend
      setTimeout(fin, Math.min(14_000, 2000 + words.length * 90));
    });
  }

  // The keypad's secret numbers (shared SECRET_NUMBERS).
  secret(kind: string) {
    if (phone.get().call) return;
    const scripts: Record<string, { who: string; lines: string[]; noise: boolean }> = {
      vex: {
        who: "M. Vex",
        noise: true,
        lines: [
          B(
            "this is m. vex. if you can hear this, the tape survived.",
            "aqui é m. vex. se você está ouvindo isto, a fita sobreviveu.",
          ),
          B(
            "the mascot is not what he says he is. *kkzzt* he is exactly what he says he is. that's worse.",
            "o mascote não é o que diz ser. *kkzzt* ele é exatamente o que diz ser. isso é pior.",
          ),
        ],
      },
      static: { who: "???", noise: true, lines: [] },
      tape: {
        who: "Voicemail",
        noise: true,
        lines: [
          B(
            "you have. one. new message. from. nineteen eighty nine.",
            "você tem. uma. nova mensagem. de. mil novecentos e oitenta e nove.",
          ),
          B("*click* ...hello? is this thing on? ...never mind.", "*clique* ...alô? isso tá ligado? ...deixa pra lá."),
        ],
      },
    };
    const sc = scripts[kind];
    if (!sc) return;
    phone.set({
      call: {
        id: "tape",
        phase: "ringing",
        outgoing: true,
        video: false,
        from: phone.get().me.uid,
        peers: [{ uid: 0, name: sc.who, avatar: "{}", space: "", state: "ringing" }],
        startedAt: 0,
        muted: false,
        speaker: false,
        camOn: false,
        level: 0,
        tape: { line: "" },
      },
    });
    this.show();
    let alive = true;
    const hiss = sc.noise ? new LineTone("static") : null;
    this.stopCall = () => {
      alive = false;
      hiss?.stop();
      window.speechSynthesis?.cancel();
    };
    void (async () => {
      await sleep(1800);
      if (!alive) return;
      const c = phone.get().call;
      if (c) phone.set({ call: { ...c, phase: "live", startedAt: Date.now() } });
      for (const l of sc.lines) {
        if (!alive) return;
        const cur = phone.get().call;
        if (cur?.tape) phone.set({ call: { ...cur, tape: { line: inLang(l) }, level: 0.6 } });
        await this.say(l);
        await sleep(900);
      }
      if (!sc.lines.length) await sleep(5000);
      if (!alive) return;
      hiss?.stop();
      this.stopCall = null;
      this.end("answered");
    })();
  }

  hangup() {
    this.stopCall?.();
    this.stopCall = null;
    if (this.speaking) window.speechSynthesis?.cancel();
    this.end(phone.get().call?.phase === "live" ? "answered" : "cancelled");
  }

  private end(why: string) {
    const c = phone.get().call;
    if (!c?.tape) return;
    phone.set({ call: { ...c, phase: "ended", end: why } });
    this.ph.pose();
    ui("end", 0.7);
    setTimeout(() => {
      if (phone.get().call?.phase !== "ended") return;
      const p = phone.get();
      phone.set({ call: null, stack: p.stack.filter((s) => s.app !== "call"), sel: 0 });
      if (phone.get().stack.length === 0) phone.set({ stack: [{ app: "home" }] });
      this.ph.pose();
    }, 2000);
  }

  private show() {
    const p = phone.get();
    phone.set({
      stack: [...p.stack.filter((s) => s.app !== "call" && s.app !== "boot"), { app: "call" }],
      sel: 0,
      booted: true,
    });
    if (!p.open) this.ph.setOpen(true);
    else this.ph.pose();
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// (plan 173) his lines in both languages, one string ("en␟pt" — as the cast's and the API's), shown and said in the page's
const BI = "\u001f";
const B = (en: string, pt: string) => `${en}${BI}${pt}`;
const inLang = (line: string) => biIn(line, lang() === "pt");

// the voice for a language: the exact one (pt-BR / en-US), else any of the language — a man's name first (the
// browser's own, so it varies: macOS's Daniel/Fred/Alex, Felipe/Luciano/Ricardo for Portuguese, Google's own)
const MAN = /male|daniel|fred|alex|aaron|reed|rocko|eddy|ralph|felipe|luciano|ricardo|antonio/i;
async function voiceFor(synth: SpeechSynthesis, pt: boolean): Promise<SpeechSynthesisVoice | null> {
  let all = synth.getVoices();
  if (!all.length) {
    // (Chrome fills the list late, once)
    await new Promise<void>((ok) => {
      const t = setTimeout(ok, 400);
      synth.addEventListener(
        "voiceschanged",
        () => {
          clearTimeout(t);
          ok();
        },
        { once: true },
      );
    });
    all = synth.getVoices();
  }
  const exact = pt ? /^pt[-_]BR$/i : /^en[-_]US$/i;
  const loose = pt ? /^pt\b/i : /^en\b/i;
  const pick = (re: RegExp) => {
    const of = all.filter((v) => re.test(v.lang));
    return of.find((v) => MAN.test(v.name)) ?? of[0] ?? null;
  };
  return pick(exact) ?? pick(loose);
}
