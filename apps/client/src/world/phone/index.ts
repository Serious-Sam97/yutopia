"use client";

import { hearingGain } from "@yutopia/shared";
import {
  isJobPerson,
  JOB_PEOPLE,
  NOTICES_MAX,
  type PhoneNotice,
  type PhoneSettings,
  type PhoneState,
  parsePhoneSettings,
  type Ringtone,
} from "@yutopia/shared/phone";
import { APPS } from "@/components/hud/phone/apps";
import { addStrings, lang, tr } from "@/lib/i18n";
import { JOB_STRINGS } from "@/lib/i18n-jobs";
import { PHONE_STRINGS } from "@/lib/i18n-phone";
import { lampWanted } from "@/lib/lamp";
import type { WorldController } from "../controller";
import { panOf } from "../ear";
import { actionOf } from "../input/bindings";
import { hud, type Notice } from "../store";
import { Calls } from "./call";
import { Camera } from "./camera";
import { liveOf, phoneApi } from "./data";
import { Gps } from "./gps";
import { Ringer, textTone, ui } from "./sounds";
import { type AppId, type Msg, type MsgPin, type PhotoRef, phone, type Screen, type Thread, top } from "./store";
import { VortexLine } from "./vortex";

const jobAppOf = (job: string) => APPS.find((a) => a.job === job);

// The phone's chunk (docs/plan/21-cellphone.md): Vortex Mobile. It loads soon
// after arriving — texts and calls reach it in the pocket — and holds the
// phone's state (phone/store.ts), the line to the API (texts, photos,
// settings), calls (call.ts), the camera (camera.ts), Vortex (vortex.ts), and
// everything the world hears of phones: other people's ringtones near you.
export const PHONE_CHUNK = "yutopia-phone";
addStrings(PHONE_STRINGS, PHONE_CHUNK);
// (plan 173 phase 8) the job apps' names on Home, and their boards
addStrings(JOB_STRINGS, "jobs");

export { phone, usePhone } from "./store";

export type Nav = "up" | "down" | "left" | "right" | "enter" | "back" | "opt";
const WASD = new Set(["KeyW", "KeyA", "KeyS", "KeyD"]); // (a car's too, whatever the walk's are)
const NAV_KEYS: Record<string, Nav> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Enter: "enter",
  Backspace: "back",
};
// (plan 173: an arrow held moves on after this, then every REPEAT_MS — not the system's repeat)
const HOLD_MS = 350;
const REPEAT_MS = 70;
const WHEEL_MS = 70;

export class Phone {
  readonly calls: Calls;
  readonly camera: Camera;
  readonly vortex: VortexLine;
  readonly gps: Gps;
  private ringers = new Map<string, Ringer>(); // other people's phones ringing near me
  private shots = new Map<string, number>(); // sid → the last flash seen
  private navs = new Set<(n: Nav) => void>();
  private offs: (() => void)[] = [];
  private peekTimer: ReturnType<typeof setTimeout> | null = null;
  private typingSent = new Map<number, number>();
  private contactsTimer: ReturnType<typeof setInterval> | null = null;
  private nextLocal = -1;

  constructor(readonly ctl: WorldController) {
    const s = ctl.session;
    phone.set({ me: { uid: s?.user.id ?? 0, name: s?.user.name ?? "", avatar: JSON.stringify(s?.avatar ?? {}) } });
    this.calls = new Calls(this);
    this.camera = new Camera(this);
    this.vortex = new VortexLine(this);
    this.gps = new Gps(this);
    // the HUD's summary of it (the dock's key, the badge)
    this.offs.push(
      phone.subscribe(() => this.summary()),
      // (do-not-disturb is my status: the mark's count only while it's on)
      hud.subscribe(() => {
        if (!!hud.get().phone.quiet !== this.sleeping()) this.summary();
        if (hud.get().jobs !== this.jobsSeen) this.jobsMoved();
      }),
    );
    this.jobsSeen = hud.get().jobs;
    // (what I held when the phone came: the server's word — an empty list too —, or not known yet: the first list is it)
    this.hiredAt = hud.get().jobsIn ? new Set(this.jobsSeen.filter((j) => j.hired).map((j) => j.job)) : null;
    this.offs.push(ctl.onFrame(() => this.frame()));
    void this.loadSettings();
    void this.loadThreads();
    this.contactsTimer = setInterval(() => {
      if (phone.get().open) void this.loadContacts();
    }, 20_000);
  }

  // (plan 173 phase 8) hired somewhere new: its app arrives on Home, and a notice says so. The first list the server
  // sends (when the phone came before it) is what I already had.
  private jobsSeen: readonly { job: string; hired: boolean }[] = [];
  private hiredAt: Set<string> | null = null;
  private jobsMoved() {
    const jobs = hud.get().jobs;
    this.jobsSeen = jobs;
    const now = new Set(jobs.filter((j) => j.hired).map((j) => j.job));
    const was = this.hiredAt;
    this.hiredAt = now;
    if (!was) return;
    for (const job of now) {
      if (was.has(job)) continue;
      const a = jobAppOf(job);
      if (!a) continue;
      const name = tr(a.name as never);
      this.notify({
        kind: "app",
        title: tr("jaArrived").replace("{app}", name),
        body: tr("jaArrivedLine"),
        app: a.id,
        mark: "store",
        tint: a.tint,
      });
    }
  }

  // The HUD's summary of it (plan 173: one badge count everywhere — unread texts and missed calls not muted, and
  // notices not yet seen; the caller for the call card; do-not-disturb)
  private summary() {
    const p = phone.get();
    const badge =
      p.threads.reduce((n, t) => n + (t.muted ? 0 : t.unread), 0) + p.settings.notices.filter((n) => !n.seen).length;
    const h = hud.get().phone;
    const ringing = p.call?.phase === "incoming";
    const onCall = !!p.call && p.call.phase !== "ended";
    const quiet = this.sleeping();
    const c = ringing ? p.call : null;
    const first = c?.peers.find((x) => x.uid === c.from) ?? c?.peers[0];
    const caller =
      c && first && !c.vortex
        ? {
            name: first.name || this.nameOf(first.uid),
            avatar: first.avatar || this.avatarOf(first.uid),
            video: c.video,
            group: Math.max(0, c.peers.length - 1),
          }
        : c?.vortex
          ? { name: "Vortex", avatar: "{}", video: false, group: 0 }
          : null;
    const same =
      h.open === p.open &&
      h.badge === badge &&
      h.ringing === ringing &&
      h.onCall === onCall &&
      !!h.quiet === quiet &&
      (h.caller?.name ?? "") === (caller?.name ?? "") &&
      (h.caller?.group ?? 0) === (caller?.group ?? 0);
    if (!same) hud.set({ phone: { ...h, open: p.open, badge, ringing, onCall, quiet, caller } });
  }

  destroy() {
    for (const o of this.offs) o();
    for (const r of this.ringers.values()) r.stop();
    this.ringers.clear();
    this.calls.destroy();
    this.gps.destroy();
    this.camera.close();
    if (this.contactsTimer) clearInterval(this.contactsTimer);
  }

  // ── out of the pocket and back ───────────────────────────────────────────
  setOpen(open: boolean) {
    const p = phone.get();
    if (p.open === open) return;
    if (open) {
      // (plan 173 F1a: the mouse stays the camera — the pointer locked, the phone by keys and the buttons. A touch
      // screen, or no fine pointer, keeps the old way: the pointer shown while it's out)
      if (!finePointer()) this.ctl.tp?.mouseLook.setLook(false);
      this.lockedOut = !!document.pointerLockElement;
      void this.loadContacts();
      // an incoming call or a peeked text opens straight to it
      const peek = p.peek;
      const stack: Screen[] = p.call
        ? [{ app: "home" }, { app: "call" }]
        : peek?.thread
          ? [{ app: "home" }, { app: "messages" }, { app: "messages", view: "thread", arg: String(peek.thread) }]
          : p.stack;
      if (peek?.thread) void this.loadMessages(peek.thread);
      // (out now: the ear's call goes on in the hand — put away again, the earbud)
      if (p.call?.ear) phone.set({ call: { ...p.call, ear: false } });
      if (!p.booted) {
        // the first time this session: the portal plays over the screen — Home is there under it, keys and all
        // (plan 173: no boot in the way)
        phone.set({ open: true, booted: true, bootAt: Date.now(), stack, sel: 0, peek: null });
        ui("boot", 0.8);
      } else {
        phone.set({ open: true, stack, sel: 0, peek: null });
        ui("open", 0.7);
      }
    } else {
      phone.set({ open: false, peek: null });
      this.stopHold();
      ui("close", 0.6);
      if (p.camera) this.camera.close();
      const h = hud.get();
      // (closed — by P or its own close —: the mouse is the camera's again, however it was opened — a click on the
      // Dock's phone left it free —, unless something else on screen wants the pointer; plan 124's way)
      if (!h.menu && !h.panel.kind && !h.build.on && !h.god.on) this.ctl.tp?.mouseLook.resumeLook();
    }
    this.pose();
  }

  // what my body does with it (others see it): on a voice call with it put away, an earbud
  pose() {
    const p = phone.get();
    const c = p.call;
    let s: PhoneState = "";
    if (p.camera) s = p.camera.mode === "selfie" ? "selfie" : "photo";
    else if (c && c.phase === "live" && !c.vortex)
      s = c.camOn || c.video ? "video" : !p.open ? (c.ear ? "call" : "bud") : c.speaker ? "text" : "call";
    else if (c && c.phase === "live") s = p.open ? "call" : "bud";
    else if (p.open) s = "text";
    if (this.lastPose === s) return;
    this.lastPose = s;
    this.ctl.send("phone:state", { state: s });
  }
  private lastPose: PhoneState | "?" = "?";

  // ── screens ──────────────────────────────────────────────────────────────
  go(s: Screen) {
    const p = phone.get();
    if (s.app === "camera") return void this.camera.open();
    phone.set({ stack: [...p.stack, s], sel: 0 });
    ui("tap", 0.6);
  }
  home() {
    phone.set({ stack: [{ app: "home" }], sel: 0 });
  }
  open(app: AppId) {
    if (app === "home") return this.home();
    this.go({ app });
  }
  // something on the screen that Back closes first (a chat's photo tray)
  // (a stack: the chat's bubble bar and its photo tray at once — the newest asked first, each let go on its own)
  private backFirst: (() => boolean)[] = [];
  interceptBack(f: () => boolean) {
    this.backFirst.push(f);
    return () => {
      const i = this.backFirst.lastIndexOf(f);
      if (i >= 0) this.backFirst.splice(i, 1);
    };
  }
  back() {
    const p = phone.get();
    if (p.camera) return this.camera.close();
    for (let i = this.backFirst.length - 1; i >= 0; i--) if (this.backFirst[i]()) return;
    if (p.stack.length <= 1 || top(p).app === "boot") return this.setOpen(false);
    if (top(p).app === "call" && p.call && p.call.phase !== "ended") {
      // the call goes on behind; back to where I was
      phone.set({ stack: p.stack.slice(0, -1), sel: 0 });
      return;
    }
    phone.set({ stack: p.stack.slice(0, -1), sel: 0 });
    ui("back", 0.6);
  }

  // The keyboard, while the phone is out (ctl/input.ts asks first, before the world's own handlers): true when the
  // phone took the key. The arrows, Enter, Backspace, R (the option), P (away); WASD and the rest stay the world's.
  key(e: KeyboardEvent): boolean {
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    const k = e.key;
    if (phone.get().camera) return this.camera.key(e);
    if (k === "Escape") {
      this.setOpen(false);
      return true;
    }
    if (e.code === "KeyP") {
      if (!e.repeat) this.setOpen(false);
      return true;
    }
    // (plan 173: letters on a list = search) a letter that isn't a walk key (nor R, the option) goes to the screen's
    // search field — it takes the focus with that letter, and every key is the field's from there
    if (this.typeFn && /^Key[A-Z]$/.test(e.code) && e.code !== "KeyR" && !WASD.has(e.code)) {
      const b = this.ctl.walker?.controls.b;
      const act = b ? actionOf(b, e.code) : null;
      if (act !== "up" && act !== "down" && act !== "left" && act !== "right") {
        if (!e.repeat) this.typeFn(e.key);
        return true;
      }
    }
    const n: Nav | undefined = NAV_KEYS[k] ?? (e.code === "KeyR" ? "opt" : undefined);
    if (!n) return false;
    // (held: our own repeat for the arrows; the rest act once)
    if (e.repeat) return true;
    this.nav(n);
    if (n === "up" || n === "down" || n === "left" || n === "right") {
      this.stopHold();
      const code = e.code;
      this.hold = {
        code,
        t: setTimeout(() => {
          if (this.hold?.code !== code) return;
          this.hold.i = setInterval(() => this.nav(n), REPEAT_MS);
          this.nav(n);
        }, HOLD_MS),
      };
    }
    return true;
  }
  /** a key let go (ctl/input.ts): an arrow's repeat stops */
  keyUp(e: KeyboardEvent) {
    if (this.hold?.code === e.code) this.stopHold();
  }
  stopHold() {
    if (!this.hold) return;
    clearTimeout(this.hold.t);
    if (this.hold.i) clearInterval(this.hold.i);
    this.hold = null;
  }
  private hold: { code: string; t: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> } | null = null;

  // The mouse, with the pointer locked and the phone out (ctl/input.ts asks first): LMB selects, RMB goes back (with
  // a gun out it's the aim: the phone goes away and the aim goes on), the wheel's button is the option. true: taken.
  mouse(e: MouseEvent): boolean {
    if (phone.get().camera) return false;
    if (e.type !== "mousedown") return e.button <= 2;
    if (e.button === 0) this.nav("enter");
    else if (e.button === 1) this.nav("opt");
    else if (e.button === 2) {
      if (hud.get().lamp.gun) {
        this.setOpen(false);
        return false;
      }
      this.nav("back");
    } else return false;
    return true;
  }
  // the wheel: a screen's own (Maps' zoom), or one step down or up the list
  private wheelAt = 0;
  private wheelOwn: ((dy: number) => boolean) | null = null;
  wheelTo(f: (dy: number) => boolean) {
    this.wheelOwn = f;
    return () => {
      if (this.wheelOwn === f) this.wheelOwn = null;
    };
  }
  wheel(e: WheelEvent): boolean {
    if (phone.get().camera) return false;
    if (this.wheelOwn?.(e.deltaY)) return true;
    const now = performance.now();
    if (Math.abs(e.deltaY) < 1 || now - this.wheelAt < WHEEL_MS) return true;
    this.wheelAt = now;
    this.nav(e.deltaY > 0 ? "down" : "up");
    return true;
  }
  /** (plan 173) the pointer let go while it was out (Esc, another window): it goes away, the pause menu takes over */
  lockLost() {
    if (phone.get().open && this.lockedOut && !document.pointerLockElement) this.setOpen(false);
  }
  lockGained() {
    if (phone.get().open) this.lockedOut = true;
  }
  private lockedOut = false;

  // a list's search field (Contacts, Maps): the letters typed on the list
  private typeFn: ((c: string) => void) | null = null;
  typeTo(f: (c: string) => void) {
    this.typeFn = f;
    return () => {
      if (this.typeFn === f) this.typeFn = null;
    };
  }

  // something on the screen that takes a move first (Home's pages at the grid's edge): true, taken
  private navFirstFn: ((n: Nav) => boolean) | null = null;
  navFirst(f: (n: Nav) => boolean) {
    this.navFirstFn = f;
    return () => {
      if (this.navFirstFn === f) this.navFirstFn = null;
    };
  }
  nav(n: Nav) {
    if (this.navFirstFn?.(n)) return;
    if (n === "back" && this.navs.size === 0) return this.back();
    for (const f of this.navs) f(n);
  }
  onNav(f: (n: Nav) => void) {
    this.navs.add(f);
    return () => {
      this.navs.delete(f);
    };
  }

  // ── settings ─────────────────────────────────────────────────────────────
  private settingsTimer: ReturnType<typeof setTimeout> | null = null;
  async loadSettings() {
    try {
      const r = await phoneApi.me();
      phone.set({ settings: parsePhoneSettings(r.settings), settingsLoaded: true });
    } catch {
      phone.set({ settingsLoaded: true });
    }
    this.sendPrefs();
  }
  setSettings(patch: Partial<PhoneSettings>) {
    const settings = parsePhoneSettings({ ...phone.get().settings, ...patch });
    phone.set({ settings });
    this.sendPrefs();
    if (this.settingsTimer) clearTimeout(this.settingsTimer);
    this.settingsTimer = setTimeout(() => {
      phoneApi.saveSettings(settings).catch(() => this.note(tr("phOffline")));
    }, 600);
  }
  private sendPrefs() {
    const s = phone.get().settings;
    this.ctl.send("phone:prefs", { case: s.case, ringtone: s.ringtone });
  }
  settingsNow(): PhoneSettings {
    return phone.get().settings;
  }
  ringtoneFor(uid: number): Ringtone {
    const s = phone.get().settings;
    return s.tones[String(uid)] ?? s.ringtone;
  }
  sleeping(): boolean {
    return hud.get().me?.status === "dnd";
  }

  note(text: string, ms = 2600) {
    phone.set({ note: text });
    setTimeout(() => {
      if (phone.get().note === text) phone.set({ note: "" });
    }, ms);
  }

  // ── the team ─────────────────────────────────────────────────────────────
  private contactsLoading: Promise<void> | null = null;
  loadContacts(force = false): Promise<void> {
    const p = phone.get();
    // (a load under way, or a fresh list: that one — the people list asks for each row at once)
    if (!force && Date.now() - p.contactsAt < 8000) return this.contactsLoading ?? Promise.resolve();
    phone.set({ contactsAt: Date.now() });
    this.contactsLoading = phoneApi.contacts().then(
      (contacts) => phone.set({ contacts }),
      () => {
        // keep what we had; the people in this room still show from the world
      },
    );
    return this.contactsLoading;
  }
  contact(uid: number) {
    return phone.get().contacts.find((c) => c.uid === uid) ?? null;
  }
  nameOf(uid: number | null): string {
    if (uid === null || uid === 0) return "Vortex";
    if (uid === phone.get().me.uid) return tr("phYou");
    return this.contact(uid)?.name ?? this.ctl.personByUid(uid)?.name ?? this.known(uid)?.name ?? "…";
  }
  avatarOf(uid: number | null): string {
    if (uid === null || uid === 0) return "vortex";
    if (uid === phone.get().me.uid) return phone.get().me.avatar;
    return this.ctl.personByUid(uid)?.avatar ?? this.contact(uid)?.avatar ?? this.known(uid)?.avatar ?? "{}";
  }
  // someone I'm in a thread with (maybe not in my contacts)
  private known(uid: number) {
    for (const t of phone.get().threads) {
      const w = t.who[String(uid)];
      if (w) return w;
    }
    return null;
  }

  // ── my phone book: people I added by their user id ───────────────────────
  isContact(uid: number): boolean {
    return phone.get().contacts.some((c) => c.uid === uid);
  }
  lookup(uid: number) {
    return phoneApi.lookup(uid);
  }
  async addContact(uid: number): Promise<boolean> {
    try {
      const c = await phoneApi.addContact(uid);
      phone.set((s) => ({ contacts: [...s.contacts.filter((x) => x.uid !== c.uid), c] }));
      this.gps.contactsChanged();
      ui("connect", 0.5);
      return true;
    } catch {
      this.note(tr("phOffline"));
      return false;
    }
  }
  async removeContact(uid: number) {
    phone.set((s) => ({ contacts: s.contacts.filter((x) => x.uid !== uid) }));
    phoneApi
      .removeContact(uid)
      .then(() => this.gps.contactsChanged())
      .catch(() => this.note(tr("phOffline")));
  }

  // ── threads and texts ────────────────────────────────────────────────────
  async loadThreads() {
    try {
      const threads = await phoneApi.threads();
      phone.set({ threads: sortThreads(threads), threadsLoaded: true });
    } catch {
      phone.set({ threadsLoaded: true });
    }
  }
  thread(id: number): Thread | null {
    return phone.get().threads.find((t) => t.id === id) ?? null;
  }
  threadName(t: Thread): string {
    if (t.kind === "vortex") return "Vortex";
    // (plan 173) a job's person: their name in my language (a client is named as they are)
    if (t.kind === "npc" && isJobPerson(t.npc)) {
      const n = JOB_PEOPLE[t.npc].name;
      return t.name === n[0] ? n[lang() === "pt" ? 1 : 0] : t.name;
    }
    if (t.kind === "direct") return this.nameOf(t.members[0] ?? 0);
    return t.name;
  }
  async loadMessages(thread: number, older = false) {
    const have = phone.get().msgs[thread] ?? [];
    const before = older ? have.find((m) => m.id > 0)?.id : undefined;
    try {
      const r = await phoneApi.messages(thread, before);
      phone.set((s) => {
        const prev = older ? (s.msgs[thread] ?? []) : (s.msgs[thread] ?? []).filter((m) => m.id < 0);
        const merged = mergeMsgs([...r.messages, ...prev]);
        return { msgs: { ...s.msgs, [thread]: merged }, more: { ...s.more, [thread]: r.more } };
      });
    } catch {
      this.note(tr("phOffline"));
    }
  }
  // a thread with these people (made if new), then open it
  async openThreadWith(members: number[], name?: string) {
    if (members.length === 1 && members[0] === 0) return this.openThread(await this.vortexThread());
    try {
      const t = await phoneApi.open(members, name);
      phone.set((s) => ({ threads: sortThreads([t, ...s.threads.filter((x) => x.id !== t.id)]) }));
      this.openThread(t.id);
    } catch (e) {
      // (the API's rule: only whom I could text — a stranger is added first; not "no connection")
      this.note(tr((e as { status?: number })?.status === 422 ? "phAddFirst" : "phOffline"));
    }
  }
  openThread(id: number) {
    const p = phone.get();
    const rest = p.stack.filter((s) => !(s.app === "messages" && s.view === "thread"));
    const base = rest.some((s) => s.app === "messages") ? rest : [...rest, { app: "messages" as const }];
    phone.set({ stack: [...base, { app: "messages", view: "thread", arg: String(id) }], sel: 0 });
    if (!p.open) this.setOpen(true);
    void this.loadMessages(id);
  }
  async vortexThread(): Promise<number> {
    const t = phone.get().threads.find((x) => x.kind === "vortex");
    if (t) return t.id;
    const v = await phoneApi.open([0]);
    phone.set((s) => ({ threads: sortThreads([v, ...s.threads.filter((x) => x.id !== v.id)]) }));
    return v.id;
  }

  async send(thread: number, body: string, opts: { photoId?: number; replyTo?: number | null; pin?: MsgPin } = {}) {
    const text = body.trim();
    if (!text && !opts.photoId && !opts.pin) return;
    const t = this.thread(thread);
    if (t?.kind === "vortex") return this.vortex.text(thread, text);
    const local: Msg = {
      id: this.nextLocal--,
      thread,
      from: phone.get().me.uid,
      kind: opts.photoId ? "photo" : "text",
      body: text,
      photo: opts.photoId ? (phone.get().photos.find((p) => p.id === opts.photoId) ?? null) : null,
      call: null,
      pin: opts.pin ?? null,
      reactions: {},
      replyTo: opts.replyTo ?? null,
      at: Date.now(),
      pending: true,
    };
    this.addMsg(local);
    ui("send", 0.7);
    try {
      const m = await phoneApi.send(thread, {
        body: text || undefined,
        photo_id: opts.photoId,
        reply_to: opts.replyTo,
        pin: opts.pin,
      });
      this.replaceMsg(thread, local.id, m);
    } catch {
      phone.set((s) => ({
        msgs: {
          ...s.msgs,
          [thread]: (s.msgs[thread] ?? []).map((x) => (x.id === local.id ? { ...x, pending: false, failed: true } : x)),
        },
      }));
      ui("error", 0.6);
    }
  }
  retry(m: Msg) {
    phone.set((s) => ({ msgs: { ...s.msgs, [m.thread]: (s.msgs[m.thread] ?? []).filter((x) => x.id !== m.id) } }));
    void this.send(m.thread, m.body, { photoId: m.photo?.id, replyTo: m.replyTo });
  }
  addMsg(m: Msg) {
    phone.set((s) => {
      const list = mergeMsgs([...(s.msgs[m.thread] ?? []), m]);
      const threads = s.threads.map((t) => (t.id === m.thread ? { ...t, last: m } : t));
      return { msgs: { ...s.msgs, [m.thread]: list }, threads: sortThreads(threads) };
    });
  }
  private replaceMsg(thread: number, localId: number, m: Msg) {
    phone.set((s) => {
      const list = mergeMsgs([...(s.msgs[thread] ?? []).filter((x) => x.id !== localId && x.id !== m.id), m]);
      const threads = s.threads.map((t) => (t.id === thread ? { ...t, last: m } : t));
      return { msgs: { ...s.msgs, [thread]: list }, threads: sortThreads(threads) };
    });
  }
  // the thread on screen: everything in it is read
  markRead(thread: number) {
    const list = phone.get().msgs[thread] ?? [];
    const last = [...list].reverse().find((m) => m.id > 0);
    const t = this.thread(thread);
    if (!t || !last || (t.unread === 0 && (t.readAt[String(phone.get().me.uid)] ?? 0) >= last.id)) return;
    phone.set((s) => ({
      threads: s.threads.map((x) =>
        x.id === thread ? { ...x, unread: 0, readAt: { ...x.readAt, [String(s.me.uid)]: last.id } } : x,
      ),
    }));
    phoneApi.read(thread, last.id).catch(() => {});
  }
  typing(thread: number) {
    const now = Date.now();
    if (now - (this.typingSent.get(thread) ?? 0) < 3000 || this.thread(thread)?.kind === "vortex") return;
    this.typingSent.set(thread, now);
    phoneApi.typing(thread).catch(() => {});
  }
  async react(m: Msg, e: string) {
    const me = phone.get().me.uid;
    const had = (m.reactions[e] ?? []).includes(me);
    const local = {
      ...m.reactions,
      [e]: had ? (m.reactions[e] ?? []).filter((u) => u !== me) : [...(m.reactions[e] ?? []), me],
    };
    this.setReactions(m.thread, m.id, local);
    ui("toggle", 0.5);
    try {
      const r = await phoneApi.react(m.id, e);
      this.setReactions(m.thread, m.id, r.reactions);
    } catch {
      this.setReactions(m.thread, m.id, m.reactions);
    }
  }
  private setReactions(thread: number, id: number, reactions: Record<string, number[]>) {
    phone.set((s) => ({
      msgs: { ...s.msgs, [thread]: (s.msgs[thread] ?? []).map((x) => (x.id === id ? { ...x, reactions } : x)) },
    }));
  }

  // ── live, from the API through the world-server (phone:live) ─────────────
  onLive(raw: Record<string, unknown>) {
    const e = typeof raw?.type === "string" ? liveOf(raw as { type: string } & Record<string, unknown>) : null;
    if (e) this.live(e);
  }
  private live(e: NonNullable<ReturnType<typeof liveOf>>) {
    const me = phone.get().me.uid;
    if (e.type === "message") {
      const m = e.message;
      if (e.thread)
        phone.set((s) => ({
          threads: sortThreads([e.thread as Thread, ...s.threads.filter((t) => t.id !== m.thread)]),
        }));
      else if (!this.thread(m.thread)) void this.loadThreads();
      if (m.from === me && m.kind !== "call") return this.replaceMsg(m.thread, 0, m);
      const onScreen = this.onScreen(m.thread);
      this.addMsg(m);
      phone.set((s) => ({
        typing: { ...s.typing, [m.thread]: { uid: 0, until: 0 } },
        threads: s.threads.map((t) =>
          t.id === m.thread && !onScreen && m.from !== me ? { ...t, unread: t.unread + 1 } : t,
        ),
      }));
      if (onScreen) this.markRead(m.thread);
      else if (m.from !== me) this.arrived(m);
    } else if (e.type === "typing") {
      if (e.uid !== me)
        phone.set((s) => ({ typing: { ...s.typing, [e.thread]: { uid: e.uid, until: Date.now() + 5000 } } }));
    } else if (e.type === "read") {
      phone.set((s) => ({
        threads: s.threads.map((t) =>
          t.id === e.thread ? { ...t, readAt: { ...t.readAt, [String(e.uid)]: e.upto } } : t,
        ),
      }));
    } else if (e.type === "react") {
      this.setReactions(e.thread, e.message, e.reactions);
    } else if (e.type === "thread") {
      phone.set((s) => ({ threads: sortThreads([e.thread, ...s.threads.filter((t) => t.id !== e.thread.id)]) }));
    }
  }
  private onScreen(thread: number): boolean {
    const p = phone.get();
    const t = top(p);
    return p.open && t.app === "messages" && t.view === "thread" && Number(t.arg) === thread;
  }
  // a text came in: the tone, and the phone peeks up if it's away
  arrived(m: Msg) {
    const t = this.thread(m.thread);
    if (t?.muted) return;
    const missed = m.kind === "call";
    const body =
      m.kind === "photo" ? tr("phPhoto") : missed ? tr(m.call?.video ? "phMissedVideo" : "phMissed") : m.body;
    // (plan 173) a job's person: their name, the job's mark
    if (t?.kind === "npc") {
      const p = isJobPerson(t.npc) ? JOB_PEOPLE[t.npc] : null;
      return this.notify({
        kind: "job",
        title: this.threadName(t),
        body,
        mark: "briefcase",
        tint: p?.tint,
        thread: m.thread,
      });
    }
    const title =
      t && t.kind !== "direct" && t.kind !== "vortex"
        ? `${this.nameOf(m.from)} · ${this.threadName(t)}`
        : this.nameOf(m.from);
    this.notify({
      kind: m.from === null ? "vortex" : missed ? "missed" : "text",
      title,
      body,
      avatar: this.avatarOf(m.from),
      mark: m.from === null ? "vortex" : missed ? "phone" : "messages",
      thread: m.thread,
    });
  }

  // ── (plan 173) notices: one way in ─────────────────────────────────────────
  // A text, a missed call, a job's order, the car's alarm, a new app. Do-not-disturb: no card, no tone — the mark's
  // count only (a kept notice counts). The phone out: a banner slides down inside its screen. Away on the desktop
  // HUD: a card over the minimap (5 s, three at most); on the old shell (narrow, touch): the phone peeks up.
  // Kinds other than texts and calls are kept for Reminders (their threads are the record of those).
  private cardId = 1;
  notify(n: {
    kind: Notice["kind"];
    title: string;
    body: string;
    avatar?: string;
    mark?: string;
    tint?: string;
    thread?: number;
    app?: string;
    silent?: boolean;
  }) {
    if (n.kind === "job" || n.kind === "car" || n.kind === "app" || n.kind === "info") {
      if (n.thread === undefined)
        this.keepNotice({ k: n.kind, t: n.title, b: n.body, at: Date.now(), seen: false, app: n.app });
    }
    if (this.sleeping()) return;
    if (!n.silent) textTone(phone.get().settings.textTone, 0.9);
    const p = phone.get();
    const avatar = n.avatar === "vortex" ? undefined : n.avatar;
    if (p.open) {
      phone.set({
        banner: {
          key: Date.now(),
          kind: n.kind,
          title: n.title,
          body: n.body,
          avatar: n.avatar ?? "",
          thread: n.thread,
          at: Date.now(),
        },
      });
      if (this.peekTimer) clearTimeout(this.peekTimer);
      this.peekTimer = setTimeout(() => phone.set({ banner: null }), 4200);
      return;
    }
    if (lampWanted()) {
      const card: Notice = {
        id: this.cardId++,
        kind: n.kind,
        title: n.title,
        body: n.body,
        avatar,
        mark: n.mark,
        tint: n.tint,
        at: Date.now(),
        thread: n.thread,
      };
      hud.set((s) => ({ phone: { ...s.phone, cards: [...(s.phone.cards ?? []), card].slice(-3) } }));
      // (the last one tapped open goes straight to it: ↑)
      if (n.thread !== undefined)
        phone.set({
          peek: {
            key: card.id,
            kind: peekKind(n.kind),
            title: n.title,
            body: n.body,
            avatar: n.avatar ?? "{}",
            thread: n.thread,
            at: card.at,
          },
        });
      setTimeout(() => {
        hud.set((s) => ({ phone: { ...s.phone, cards: (s.phone.cards ?? []).filter((c) => c.id !== card.id) } }));
        if (phone.get().peek?.key === card.id) phone.set({ peek: null });
      }, 5000);
      return;
    }
    this.peek({ kind: peekKind(n.kind), title: n.title, body: n.body, avatar: n.avatar ?? "{}", thread: n.thread });
  }
  peek(p: Omit<NonNullable<ReturnType<typeof phone.get>["peek"]>, "key" | "at">) {
    if (phone.get().open) return;
    phone.set({ peek: { ...p, key: Date.now(), at: Date.now() } });
    if (this.peekTimer) clearTimeout(this.peekTimer);
    this.peekTimer = setTimeout(() => phone.set({ peek: null }), 4200);
  }
  /** a notice kept for Reminders (the account's phone settings: the newest 30) */
  private keepNotice(n: PhoneNotice) {
    const notices = [...phone.get().settings.notices, n].slice(-NOTICES_MAX);
    this.setSettings({ notices });
  }
  /** Reminders opened one (or Home was looked at): seen — off the badge */
  seeNotice(at: number) {
    const s = phone.get().settings;
    if (!s.notices.some((n) => n.at === at && !n.seen)) return;
    this.setSettings({ notices: s.notices.map((n) => (n.at === at ? { ...n, seen: true } : n)) });
  }
  /** the missed calls seen (Phone's Recents opened): their threads read */
  seeMissed() {
    const me = phone.get().me.uid;
    for (const t of phone.get().threads)
      if (t.unread > 0 && t.last?.kind === "call" && t.last.from !== me && t.unread === 1) this.markRead(t.id);
  }

  // (plan 173) where I am, as a place to send: the Grounds' coords and the area's name
  pinHere(): MsgPin {
    const at = this.ctl.gpsWhere();
    return { x: Math.round(at.x * 10) / 10, z: Math.round(at.z * 10) / 10, name: hud.get().me?.areaName || "Yutopia" };
  }
  /** a place from a text: the route there (the one waypoint) */
  goPin(p: MsgPin) {
    this.gps.go({ key: `pin:${p.x},${p.z}`, name: p.name || tr("phPin"), p: [p.x, p.z] });
    this.note(tr("phRouteSet").replace("{place}", p.name || tr("phPin")));
  }
  async rename(thread: number, name: string) {
    const v = name.trim().slice(0, 60);
    if (!v) return;
    phone.set((s) => ({ threads: s.threads.map((t) => (t.id === thread ? { ...t, name: v } : t)) }));
    phoneApi.editThread(thread, { name: v }).catch(() => this.note(tr("phOffline")));
  }
  async leave(thread: number) {
    try {
      await phoneApi.leaveThread(thread);
      phone.set((s) => ({
        threads: s.threads.filter((t) => t.id !== thread),
        stack: s.stack.filter((x) => !(x.app === "messages" && x.view && x.arg === String(thread))),
        sel: 0,
      }));
    } catch {
      this.note(tr("phOffline"));
    }
  }

  async setMuted(thread: number, muted: boolean) {
    phone.set((s) => ({ threads: s.threads.map((t) => (t.id === thread ? { ...t, muted } : t)) }));
    phoneApi.editThread(thread, { muted }).catch(() => {});
  }

  // ── calls I made, missed, took (Recents) ─────────────────────────────────
  async loadRecents() {
    try {
      const list = await phoneApi.calls();
      phone.set({
        recents: list
          .filter((c) => c.message.call)
          .map((c) => ({
            id: c.message.id,
            at: c.message.at,
            peers: c.peers,
            call: c.message.call as NonNullable<Msg["call"]>,
          })),
      });
    } catch {}
  }
  // "Remind me": call them back in 10 minutes
  remind(uid: number, name: string) {
    this.note(tr("phRemindSet"));
    setTimeout(() => {
      this.notify({
        kind: "info",
        title: tr("phRemind").replace("{name}", name),
        body: "☎",
        avatar: this.avatarOf(uid),
        mark: "phone",
      });
    }, 10 * 60_000);
  }
  // the keypad's secret numbers (shared SECRET_NUMBERS): the lore
  secretNumber(kind: string) {
    this.vortex.secret(kind);
  }

  // ── photos ───────────────────────────────────────────────────────────────
  async loadPhotos(force = false) {
    if (phone.get().photosLoaded && !force) return;
    try {
      const photos = await phoneApi.photos();
      phone.set((s) => ({ photos: [...photos, ...s.photos.filter((p) => p.id < 0)], photosLoaded: true }));
    } catch {
      phone.set({ photosLoaded: true });
    }
  }
  async deletePhoto(id: number) {
    try {
      await phoneApi.deletePhoto(id);
      phone.set((s) => ({ photos: s.photos.filter((p) => p.id !== id) }));
      const st = phone.get().settings;
      if (st.wallpaper === `photo:${id}`) this.setSettings({ wallpaper: "portal" });
      if (st.lockWallpaper === `photo:${id}`) this.setSettings({ lockWallpaper: "portal" });
    } catch {
      this.note(tr("phOffline"));
    }
  }
  // a photo / video from a thread: open it (it may be someone else's)
  viewPhoto(p: PhotoRef) {
    phone.set({ viewing: p });
    this.go({ app: "gallery", view: "photo", arg: String(p.id) });
  }
  /** (plan 173) the photo before or after this one in my Gallery (round at the ends), in the viewer's place */
  stepPhoto(d: number) {
    const s = phone.get();
    const cur = top(s);
    if (cur.app !== "gallery" || cur.view !== "photo") return;
    const list = s.photos.filter((x) => x.id > 0);
    const i = list.findIndex((x) => x.id === Number(cur.arg));
    const next = list[(i + d + list.length) % list.length];
    if (i < 0 || !next) return;
    phone.set({ viewing: next, stack: [...s.stack.slice(0, -1), { ...cur, arg: String(next.id) }] });
    ui("tick", 0.3);
  }
  // someone else's: a copy in my own Gallery
  async keepPhoto(p: PhotoRef) {
    try {
      const mine = await phoneApi.keep(p.id);
      phone.set((s) => ({ photos: [mine, ...s.photos.filter((x) => x.id !== mine.id)] }));
      this.note(tr("phSaved"), 1600);
      return mine;
    } catch {
      this.note(tr("phSaveFailed"));
      return null;
    }
  }
  markSent(id: number) {
    phone.set((s) => ({ photos: s.photos.map((p) => (p.id === id ? { ...p, sent: true } : p)) }));
    phoneApi.markSent(id).catch(() => {});
  }

  // Vortex said something to me in the world: it lands in his thread too
  vortexLine(text: string) {
    void this.vortex.line(text);
  }

  // ── the world: other phones ringing near me, photo flashes ───────────────
  private frame() {
    // (plan 173: what puts it away by itself — swimming, a Strike Park match)
    if (phone.get().open && (this.ctl.walker?.swimming() || hud.get().strike?.me)) this.setOpen(false);
    // (plan 173 F2a: the camera's lean, on foot)
    const tp = this.ctl.tp;
    const car = !!this.ctl.cars?.inCar();
    if (tp) tp.phoneLean = phone.get().open && !phone.get().camera && !car;
    if (!!hud.get().phone.car !== car) hud.set((s) => ({ phone: { ...s.phone, car } }));
    const room = this.ctl.room;
    const players = room?.state?.players;
    if (!players || !this.ctl.map) return;
    const meSid = room?.sessionId;
    const meP = meSid ? players.get(meSid) : null;
    const seen = new Set<string>();
    players.forEach(
      (
        p: { ringing: boolean; tone: string; x: number; y: number; shotAt: number; area: string; status: string },
        sid: string,
      ) => {
        if (sid !== meSid && p.ringing && meP) {
          seen.add(sid);
          const g = hearingGain(this.ctl.map, meP, p);
          const d = Math.hypot(p.x - meP.x, p.y - meP.y);
          const gain = Math.max(g, d < 2 ? 0.6 : 0) * 0.55;
          // (left or right as the 3D camera looks — docs/plan/72 phase 10; the plan's turn without it)
          const pan = this.ctl.tp ? this.ctl.tp.pan(meP, p) : panOf(meP, p);
          let r = this.ringers.get(sid);
          if (!r || r.tone !== p.tone) {
            r?.stop();
            r = new Ringer(p.tone as Ringtone, gain, pan, false, false);
            this.ringers.set(sid, r);
          } else r.set(gain, pan);
        }
        // someone took a photo near me: the flash and the shutter
        const last = this.shots.get(sid);
        if (p.shotAt && last !== p.shotAt) {
          this.shots.set(sid, p.shotAt);
          if (last !== undefined && Date.now() - p.shotAt < 3000) {
            this.ctl.flashPerson(sid);
            if (sid !== meSid && meP) {
              const g = hearingGain(this.ctl.map, meP, p);
              if (g > 0.05) ui("shutter", g * 0.6);
            }
          }
        }
      },
    );
    for (const [sid, r] of this.ringers)
      if (!seen.has(sid)) {
        r.stop();
        this.ringers.delete(sid);
      }
    this.calls.frame();
    this.gps.frame();
  }
}

const finePointer = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(pointer: fine)").matches && !("ontouchstart" in window);

function sortThreads(ts: Thread[]): Thread[] {
  const byId = new Map<number, Thread>();
  for (const t of ts) if (!byId.has(t.id)) byId.set(t.id, t);
  return [...byId.values()].sort((a, b) => {
    // the newest conversation first (Messages pins the space's thread on top)
    const ka = a.last?.at ?? 0;
    const kb = b.last?.at ?? 0;
    return kb - ka;
  });
}
function mergeMsgs(list: Msg[]): Msg[] {
  const by = new Map<number, Msg>();
  for (const m of list) by.set(m.id, m);
  return [...by.values()].sort((a, b) => (a.id < 0 || b.id < 0 ? a.at - b.at : a.id - b.id)).slice(-400);
}

/** (plan 173) a notice's kind as the old shell's peek knows it */
function peekKind(k: Notice["kind"]): "text" | "missed" | "vortex" | "info" {
  return k === "text" || k === "missed" || k === "vortex" ? k : "info";
}
