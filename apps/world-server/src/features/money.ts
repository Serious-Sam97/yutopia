import { STREET } from "@yutopia/shared/grounds";
import {
  ATM_MAX,
  ATM_REACH,
  CASH_DROP_MS,
  CASH_REACH,
  type Economy,
  fmtMoney,
  type JobState,
  type MoneyNote,
  parseEconomy,
  type Wallet,
} from "@yutopia/shared/jobs";
import { ApiError, api } from "../api.ts";
import { config } from "../config.ts";
import { Drop, type Player } from "../schema.ts";
import type { WorldClient, WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// Everyone's money in the world (docs/plan/144-the-jobs.md): each person's wallet — cash on them, the bank —, kept by
// the API, a copy here while they're in. The server decides every § (a job's pay, cash picked up, the ATM, an admin's):
// no client message says "pay me". Each change goes to the API one at a time per person (its answer the truth, a
// refusal when it'd go below zero) and then to the player (`money`: what they have now, what moved and why).
// Going down drops a share of the cash on you (F3a), lying where you fell for anyone to take (a Drop of "cash": its
// sum kept here, never saved — gone after CASH_DROP_MS or a restart; the log has it). Offline (no API): kept here.

export interface MoneyHooks {
  /** someone's money as we have it (null: not in, or not read yet) */
  wallet(uid: number): Wallet | null;
  /** move someone's money (+ in, − out); the wallet after, or null — refused (short) or the API down */
  change(uid: number, cash: number, bank: number, why: string, detail?: string, by?: number): Promise<Wallet | null>;
  /** take up to `n` from them, cash first then the bank (a fee: whatever they have); what was taken */
  charge(uid: number, n: number, why: string): Promise<number>;
  /** (F3a) down: a share of their cash dropped where they lie */
  down(p: Player): void;
  /** a cash bundle picked up (survival's dark:pick hands it over); true: it was cash */
  pick(client: WorldClient, p: Player, d: Drop): boolean;
  /** the API's push (an admin's pay on the Economy page): their wallet as it is now */
  told(uid: number, w: Wallet, d?: { cash: number; bank: number }, why?: string): void;
}

/** A cash bundle lying somewhere: whose it was, how much (the Drop's own fields hold no sums). */
interface Bundle {
  amount: number;
  from: number;
  at: number;
}

const nearAtm = (p: Player) =>
  p.level === 0 && STREET.some((t) => t.kind === "atm" && Math.hypot(t.x - p.x, t.z - p.y) <= ATM_REACH);

registerFeature((room: WorldRoom) => {
  const wallets = new Map<number, Wallet>();
  // each person's changes in order (one API call at a time: their sums never cross)
  const queue = new Map<number, Promise<unknown>>();
  const bundles = new Map<string, Bundle>();
  let swept = 0;
  room.economy = parseEconomy(room.savedEconomy);

  const clientsOf = (uid: number) => room.clients.filter((c) => (c as WorldClient).auth?.userId === uid);
  const tell = (uid: number, note: MoneyNote) => {
    for (const c of clientsOf(uid)) room.send(c, "money", note);
  };

  const change = (uid: number, cash: number, bank: number, why: string, detail?: string, by?: number) => {
    const run = async (): Promise<Wallet | null> => {
      cash = Math.round(cash);
      bank = Math.round(bank);
      let w: Wallet;
      if (config.offline) {
        const was = wallets.get(uid) ?? { cash: 0, bank: 0 };
        if (was.cash + cash < 0 || was.bank + bank < 0) return null;
        w = { cash: was.cash + cash, bank: was.bank + bank };
      } else {
        try {
          w = (await api.moneyChange({ user_id: uid, cash, bank, why, detail, by })).wallet;
        } catch (e) {
          if (!(e instanceof ApiError && e.status === 422)) console.warn(`[money] ${why} for ${uid}: ${String(e)}`);
          return null;
        }
      }
      // (still here: their copy and their counter)
      if (wallets.has(uid) || clientsOf(uid).length) {
        wallets.set(uid, w);
        tell(uid, { ...w, d: { cash, bank }, why });
      }
      return w;
    };
    const next = (queue.get(uid) ?? Promise.resolve()).then(run, run);
    queue.set(uid, next);
    void next.finally(() => {
      if (queue.get(uid) === next) queue.delete(uid);
    });
    return next;
  };

  const hooks: MoneyHooks = {
    wallet: (uid) => wallets.get(uid) ?? null,
    change,
    async charge(uid, n, why) {
      const w = wallets.get(uid);
      if (!w || n <= 0) return 0;
      const cash = Math.min(w.cash, n);
      const bank = Math.min(w.bank, n - cash);
      if (cash + bank <= 0) return 0;
      return (await change(uid, -cash, -bank, why)) ? cash + bank : 0;
    },
    down(p) {
      const e: Economy = room.economy;
      const w = wallets.get(p.uid);
      if (!e.drop.on || !w || p.bot) return;
      const amount = Math.floor(w.cash * e.drop.share);
      if (amount <= 0) return;
      const at = { x: p.x, y: p.y, level: p.level };
      void change(p.uid, -amount, 0, "drop").then((ok) => {
        if (!ok) return;
        const d = new Drop();
        const now = Date.now();
        d.id = `c${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
        d.item = "cash";
        d.n = 1;
        d.x = at.x + (Math.random() - 0.5) * 0.6;
        d.y = at.y + (Math.random() - 0.5) * 0.6;
        d.level = Math.max(0, Math.min(255, at.level | 0));
        d.at = now;
        bundles.set(d.id, { amount, from: p.uid, at: now });
        room.state.drops.set(d.id, d);
      });
    },
    pick(client, p, d) {
      if (d.item !== "cash") return false;
      const b = bundles.get(d.id);
      // (one the room doesn't know the sum of — kept from before a restart: nothing in it)
      room.state.drops.delete(d.id);
      if (!b) return true;
      if (Math.hypot(p.x - d.x, p.y - d.y) > CASH_REACH + 0.6) {
        room.state.drops.set(d.id, d);
        return true;
      }
      bundles.delete(d.id);
      const who = [...room.state.players.values()].find((q) => q.uid === b.from)?.name;
      void change(p.uid, b.amount, 0, "found", b.from === p.uid ? undefined : `from ${who ?? "someone"}`).then((ok) => {
        if (ok) {
          room.send(client, "toast", { text: `Picked up ${fmtMoney(b.amount)}.` });
          return;
        }
        // (the API down: it lies there still)
        bundles.set(d.id, b);
        room.state.drops.set(d.id, d);
      });
      return true;
    },
    told(uid, w, d, why) {
      if (!wallets.has(uid) && !clientsOf(uid).length) return;
      wallets.set(uid, w);
      tell(uid, { ...w, d, why });
    },
  };
  room.money = hooks;

  // the cash machine: `n` out of the bank into your hand (a minus: cash put in)
  room.on("money:atm", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const n = Math.trunc(Number(m?.n));
    const w = p && wallets.get(p.uid);
    if (!p || !w || !n || Math.abs(n) > ATM_MAX || p.downAt) return;
    if (!nearAtm(p)) {
      room.send(client, "toast", { text: "Find an ATM first — there's one by the Market.", tone: "warn" });
      return;
    }
    if ((n > 0 && w.bank < n) || (n < 0 && w.cash < -n)) {
      room.send(client, "toast", {
        text: n > 0 ? "Not that much in the bank." : "Not that much cash on you.",
        tone: "warn",
      });
      return;
    }
    void change(p.uid, n, -n, "atm");
  });
  // what I have (the Bank app, the counter): sent again
  room.on("money:get", (client) => {
    const p = room.state.players.get(client.sessionId);
    const w = p && wallets.get(p.uid);
    if (w) room.send(client, "money", { ...w });
  });
  // (an admin, in the world's admin panel) pay someone — or take a bad payout back (a minus)
  room.on("mod:pay", (client, m) => {
    const me = room.state.players.get(client.sessionId);
    if (!me?.admin) return;
    const uid = Number(m?.userId);
    const n = Math.trunc(Number(m?.amount));
    const to = m?.to === "cash" ? "cash" : "bank";
    if (!Number.isInteger(uid) || !n || Math.abs(n) > 1e8) return;
    const target = [...room.state.players.values()].find((q) => q.uid === uid && !q.bot) ?? null;
    void change(
      uid,
      to === "cash" ? n : 0,
      to === "bank" ? n : 0,
      "admin",
      String(m?.note ?? "").slice(0, 120) || undefined,
      me.uid,
    ).then((w) => {
      if (!w) {
        room.send(client, "toast", { text: "That would leave them below nothing.", tone: "warn" });
        return;
      }
      room.send(client, "toast", {
        text: `${n > 0 ? "Paid" : "Took"} ${fmtMoney(Math.abs(n))} ${n > 0 ? "to" : "from"} their ${to}.`,
      });
      room.adminLog(me, "pay", target, `${n > 0 ? "+" : ""}${n} § to ${to}`, "", uid);
    });
  });

  return {
    join(client, p) {
      if (p.bot) return;
      const uid = p.uid;
      if (config.offline) {
        const w = wallets.get(uid) ?? { cash: 0, bank: 0 };
        wallets.set(uid, w);
        room.send(client, "money", { ...w });
        room.jobs?.loaded(uid, []);
        return;
      }
      void api
        .money(uid)
        .then(({ wallet, jobs }) => {
          // (gone again before it came)
          if (!clientsOf(uid).length) return;
          wallets.set(uid, wallet);
          tell(uid, { ...wallet });
          room.jobs?.loaded(uid, jobs as JobState[]);
        })
        .catch((e: unknown) => console.warn(`[money] ${uid}'s wallet: ${String(e)}`));
    },
    leave(_client, p) {
      // (their copy kept while a change is on its way, or another tab of theirs is in)
      if (!queue.has(p.uid) && clientsOf(p.uid).length === 0) wallets.delete(p.uid);
    },
    tick(_dt, now) {
      // (once a second is plenty)
      if (now - swept < 1000) return;
      swept = now;
      for (const [id, b] of bundles)
        if (now - b.at > CASH_DROP_MS || !room.state.drops.has(id)) {
          bundles.delete(id);
          room.state.drops.delete(id);
        }
      // (a bundle the room doesn't know: from before a restart — nothing in it)
      for (const d of room.state.drops.values())
        if (d.item === "cash" && !bundles.has(d.id)) room.state.drops.delete(d.id);
    },
    dispose() {
      room.money = null;
    },
  };
});
