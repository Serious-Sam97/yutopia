"use client";

import {
  DEFAULT_ECONOMY,
  type Economy,
  fmtMoney,
  JOB_IDS,
  JOBS,
  parseEconomy,
  payAt,
  whyName,
} from "@yutopia/shared/jobs";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Brand } from "@/components/Brand";
import { ApiError, getToken, type LedgerFlow, type LedgerLine, type LedgerPerson, yutopia } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { RATES } from "./rates";

// The Economy (docs/plan/144-the-jobs.md phase 3b — the user: "all these options about costs and money on the admin
// panel so I have control"): each job's pay, the ranks' bonuses, the drop when someone goes down, and every cost — all
// off till turned on here. Saved, the world takes it at once. Below: everyone's money, the log, a pay (or a bad payout
// taken back). Admins only (the API refuses anyone else); it never joins the world.

const W = {
  back: ["Back to the world", "Voltar ao mundo"],
  title: ["Economy", "Economia"],
  sub: [
    "The money's rules. Nothing costs anything until you turn it on here.",
    "As regras do dinheiro. Nada custa nada até você ligar aqui.",
  ],
  loading: ["Loading…", "Carregando…"],
  notAllowed: ["Admins only.", "Só admins."],
  failed: ["Couldn't reach the API.", "Não deu para falar com a API."],
  pay: ["Pay", "Pagamento"],
  payS: ["Each job's pay, times (1 = as the job sets it).", "O pagamento de cada emprego, vezes (1 = o do emprego)."],
  rankBonus: ["Rank bonuses", "Bônus de nível"],
  rankBonusS: [
    "Paid on reaching each rank: §250, §500, §1,000, §2,500 — times this.",
    "Pago ao subir de nível: §250, §500, §1.000, §2.500 — vezes isto.",
  ],
  drop: ["Down: cash dropped", "Desmaio: dinheiro cai"],
  dropS: [
    "A share of the cash on them falls where they lie, for anyone to take (30 min).",
    "Uma parte do dinheiro na mão cai onde a pessoa caiu, para qualquer um pegar (30 min).",
  ],
  share: ["Share", "Parte"],
  costs: ["Costs", "Custos"],
  costsS: [
    "All off by default. Each one's used by its job's plan as it's built.",
    "Todos desligados. Cada um é usado pelo plano do seu emprego quando ficar pronto.",
  ],
  build: ["Building", "Construir"],
  buildS: [
    "Materials (planks, bricks, glass) and/or § a piece; builders pay less (plan 148).",
    "Materiais (tábuas, tijolos, vidro) e/ou § por peça; construtores pagam menos (plano 148).",
  ],
  materials: ["Materials", "Materiais"],
  money: ["Money", "Dinheiro"],
  builderOff: ["Builder's discount", "Desconto do construtor"],
  scale: ["Materials ×", "Materiais ×"],
  pricePlanks: ["§ a plank", "§ por tábua"],
  priceBricks: ["§ a brick", "§ por tijolo"],
  priceGlass: ["§ a glass", "§ por vidro"],
  refund: ["Given back on delete", "Devolvido ao apagar"],
  fines: ["Jail fines", "Multas da cadeia"],
  finesS: ["A fine per wanted star (plan 146).", "Uma multa por estrela de procurado (plano 146)."],
  perStar: ["§ a star", "§ por estrela"],
  clinic: ["The clinic", "A clínica"],
  clinicS: [
    "A fee on waking at the clinic, taken from cash then the bank.",
    "Uma taxa ao acordar na clínica, do dinheiro na mão e depois do banco.",
  ],
  fee: ["Fee §", "Taxa §"],
  shops: ["Shop prices", "Preços das lojas"],
  shopsS: ["Things in shops cost their price.", "As coisas nas lojas custam o preço."],
  loads: ["Lost loads", "Cargas perdidas"],
  loadsS: [
    "A Transport load not delivered — late, ruined, lost, stolen — is paid for by whoever took it.",
    "Uma carga do Transporte não entregue — atrasada, destruída, perdida, roubada — é paga por quem a pegou.",
  ],
  save: ["Save", "Salvar"],
  saved: ["Saved — the world has it.", "Salvo — o mundo já usa."],
  defaults: ["Defaults", "Padrão"],
  people: ["Everyone's money", "O dinheiro de todos"],
  cash: ["Cash", "Na mão"],
  bank: ["Bank", "Banco"],
  total: ["Total", "Total"],
  log: ["The log", "O registro"],
  allLog: ["Everyone", "Todos"],
  give: ["Pay someone", "Pagar alguém"],
  giveS: [
    "A minus takes a bad payout back. Logged with your name.",
    "Um menos desfaz um pagamento errado. Fica no registro com o seu nome.",
  ],
  to: ["into", "para"],
  amount: ["Amount", "Valor"],
  note: ["Note", "Nota"],
  short: ["That would leave them below nothing.", "Deixaria a pessoa com menos que nada."],
  paid: ["Paid.", "Pago."],
  by: ["by", "por"],
  rates: ["Base rates", "Valores base"],
  ratesS: [
    "What each job pays for, as its code pays it — at rank 1 and rank 5, times the pay set above.",
    "O que cada emprego paga, como o código paga — no nível 1 e no 5, vezes o pagamento acima.",
  ],
  rank1: ["Rank 1", "Nível 1"],
  rank5: ["Rank 5", "Nível 5"],
  flow: ["The money's flow", "O fluxo do dinheiro"],
  flowS: [
    "Paid by each job (pay and rank bonuses), what's out there now, and today's in and out (the ATM's moves left out).",
    "Pago por cada emprego (pagamento e bônus), o que existe agora, e o que entrou e saiu hoje (sem o caixa eletrônico).",
  ],
  today: ["Today", "Hoje"],
  allTime: ["In all", "No total"],
  out: ["Out there", "Em circulação"],
  todayIn: ["In today", "Entrou hoje"],
  todayOut: ["Out today", "Saiu hoje"],
} as const;
type Word = keyof typeof W;

export default function EconomyPage() {
  const pt = useLang() === "pt";
  const w = useCallback((k: Word) => W[k][pt ? 1 : 0] as string, [pt]);
  const router = useRouter();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [e, setE] = useState<Economy | null>(null);
  const [saved, setSaved] = useState<string>("");
  const [people, setPeople] = useState<LedgerPerson[]>([]);
  const [log, setLog] = useState<LedgerLine[]>([]);
  const [flow, setFlow] = useState<LedgerFlow | null>(null);
  const [who, setWho] = useState(0);
  const [pay, setPay] = useState({ user: 0, amount: "", to: "bank" as "cash" | "bank", note: "" });
  const [said, setSaid] = useState("");

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login?next=/admin/economy");
      return;
    }
    yutopia
      .me()
      .then((m) => setAllowed(m.user.isAdmin))
      .catch(() => setAllowed(false));
  }, [router]);
  useEffect(() => {
    if (!allowed) return;
    yutopia
      .economy()
      .then((r) => setE(parseEconomy(r.economy)))
      .catch(() => setFailed(true));
  }, [allowed]);
  const ledger = useCallback(() => {
    yutopia
      .ledger(who || undefined)
      .then((r) => {
        setPeople(r.people);
        setLog(r.log);
        setFlow(r.flow ?? null);
      })
      .catch(() => setFailed(true));
  }, [who]);
  useEffect(() => {
    if (allowed) ledger();
  }, [allowed, ledger]);

  /** a change to the settings (made on a copy) — not saved till Save */
  const set = (f: (x: Economy) => void) => {
    setSaved("");
    setE((x) => {
      if (!x) return x;
      const y = structuredClone(x);
      f(y);
      return y;
    });
  };
  const save = () => {
    if (!e) return;
    setSaved("…");
    yutopia
      .saveEconomy(e)
      .then((r) => {
        setE(parseEconomy(r.economy));
        setSaved(w("saved"));
      })
      .catch((err: unknown) => setSaved(err instanceof Error ? err.message : String(err)));
  };
  const give = () => {
    const amount = Math.trunc(Number(pay.amount));
    if (!pay.user || !amount) return;
    setSaid("…");
    yutopia
      .pay({ user_id: pay.user, amount, to: pay.to, note: pay.note || undefined })
      .then(() => {
        setSaid(w("paid"));
        setPay((p) => ({ ...p, amount: "", note: "" }));
        ledger();
      })
      .catch((err: unknown) => setSaid(err instanceof ApiError && err.status === 422 ? w("short") : String(err)));
  };
  const L = pt ? 1 : 0;

  return (
    <main className="h-full overflow-y-auto scroll-thin">
      <div className="mx-auto max-w-[1200px] p-4 sm:p-8">
        <header className="flex items-center justify-between mb-6 gap-4">
          <Brand small />
          <a href="/" className="ghost-btn">
            ← {w("back")}
          </a>
        </header>
        <h1 className="title text-[28px]">{w("title")}</h1>
        <p className="text-sm mt-1 mb-6" style={{ color: "var(--cream-dim)" }}>
          {w("sub")}
        </p>
        {allowed === null && <Note>{w("loading")}</Note>}
        {allowed === false && <Note>{w("notAllowed")}</Note>}
        {failed && (
          <p role="alert" className="mono text-sm mb-4" style={{ color: "var(--alert)" }}>
            {w("failed")}
          </p>
        )}
        {allowed && e && (
          <div className="grid gap-4" data-economy-form>
            <Section title={w("pay")} sub={w("payS")} data="pay">
              {JOB_IDS.map((j) => (
                <Num
                  key={j}
                  label={JOBS[j].name[L]}
                  v={e.pay[j]}
                  min={0}
                  max={5}
                  step={0.1}
                  on={(n) =>
                    set((x) => {
                      x.pay[j] = n;
                    })
                  }
                />
              ))}
            </Section>
            <section className="cabinet p-4" data-economy-rates>
              <h2 className="title text-[19px]">{w("rates")}</h2>
              <p className="text-xs mt-1 mb-3" style={{ color: "var(--cream-dim)" }}>
                {w("ratesS")}
              </p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="mono text-xs text-left" style={{ color: "var(--cream-dim)" }}>
                    <th className="py-1 pr-2 font-normal" />
                    <th className="py-1 pr-2 font-normal" />
                    <th className="py-1 pr-2 font-normal text-right">{w("rank1")}</th>
                    <th className="py-1 font-normal text-right">{w("rank5")}</th>
                  </tr>
                </thead>
                <tbody>
                  {JOB_IDS.flatMap((j) =>
                    RATES[j].map((r, i) => (
                      <tr
                        key={`${j}-${r.what[0]}`}
                        data-economy-rate={j}
                        style={{ borderTop: i ? undefined : "1px solid var(--line, rgba(255,255,255,.08))" }}
                      >
                        <td className="py-1 pr-2">{i ? "" : JOBS[j].name[L]}</td>
                        <td className="py-1 pr-2" style={{ color: "var(--cream-dim)" }}>
                          {r.what[L]}
                        </td>
                        <td className="py-1 pr-2 mono text-right">
                          {r.base ? fmtMoney(payAt(r.base, 1, e.pay[j])) : "—"}
                        </td>
                        <td className="py-1 mono text-right">{r.base ? fmtMoney(payAt(r.base, 5, e.pay[j])) : "—"}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </section>
            <Section title={w("rankBonus")} sub={w("rankBonusS")}>
              <Num
                label="×"
                v={e.rankBonus}
                min={0}
                max={5}
                step={0.1}
                on={(n) =>
                  set((x) => {
                    x.rankBonus = n;
                  })
                }
              />
            </Section>
            <Section title={w("drop")} sub={w("dropS")}>
              <Tick
                label={w("drop")}
                data="drop"
                v={e.drop.on}
                on={(b) =>
                  set((x) => {
                    x.drop.on = b;
                  })
                }
              />
              <Num
                label={`${w("share")} %`}
                v={Math.round(e.drop.share * 100)}
                min={0}
                max={100}
                step={5}
                on={(n) =>
                  set((x) => {
                    x.drop.share = n / 100;
                  })
                }
              />
            </Section>
            <h2 className="title text-[22px] mt-2">{w("costs")}</h2>
            <p className="text-xs -mt-3" style={{ color: "var(--cream-dim)" }}>
              {w("costsS")}
            </p>
            <Section title={w("build")} sub={w("buildS")}>
              <Tick
                label={w("build")}
                data="build"
                v={e.costs.build.on}
                on={(b) =>
                  set((x) => {
                    x.costs.build.on = b;
                  })
                }
              />
              <Tick
                label={w("materials")}
                v={e.costs.build.materials}
                on={(b) =>
                  set((x) => {
                    x.costs.build.materials = b;
                  })
                }
              />
              <Tick
                label={w("money")}
                v={e.costs.build.money}
                on={(b) =>
                  set((x) => {
                    x.costs.build.money = b;
                  })
                }
              />
              <Num
                label={`${w("builderOff")} %`}
                v={Math.round(e.costs.build.builderOff * 100)}
                min={0}
                max={100}
                step={5}
                on={(n) =>
                  set((x) => {
                    x.costs.build.builderOff = n / 100;
                  })
                }
              />
              <Num
                label={w("scale")}
                v={e.costs.build.scale}
                min={0}
                max={10}
                step={0.25}
                on={(n) =>
                  set((x) => {
                    x.costs.build.scale = n;
                  })
                }
              />
              <Num
                label={w("pricePlanks")}
                v={e.costs.build.prices.planks}
                min={0}
                max={10000}
                step={1}
                on={(n) =>
                  set((x) => {
                    x.costs.build.prices.planks = Math.round(n);
                  })
                }
              />
              <Num
                label={w("priceBricks")}
                v={e.costs.build.prices.bricks}
                min={0}
                max={10000}
                step={1}
                on={(n) =>
                  set((x) => {
                    x.costs.build.prices.bricks = Math.round(n);
                  })
                }
              />
              <Num
                label={w("priceGlass")}
                v={e.costs.build.prices.glass}
                min={0}
                max={10000}
                step={1}
                on={(n) =>
                  set((x) => {
                    x.costs.build.prices.glass = Math.round(n);
                  })
                }
              />
              <Num
                label={`${w("refund")} %`}
                v={Math.round(e.costs.build.refund * 100)}
                min={0}
                max={100}
                step={5}
                on={(n) =>
                  set((x) => {
                    x.costs.build.refund = n / 100;
                  })
                }
              />
            </Section>
            <Section title={w("fines")} sub={w("finesS")}>
              <Tick
                label={w("fines")}
                data="fines"
                v={e.costs.fines.on}
                on={(b) =>
                  set((x) => {
                    x.costs.fines.on = b;
                  })
                }
              />
              <Num
                label={w("perStar")}
                v={e.costs.fines.perStar}
                min={0}
                max={100000}
                step={50}
                w={100}
                on={(n) =>
                  set((x) => {
                    x.costs.fines.perStar = Math.round(n);
                  })
                }
              />
            </Section>
            <Section title={w("clinic")} sub={w("clinicS")} data="clinic">
              <Tick
                label={w("clinic")}
                data="clinic"
                v={e.costs.clinic.on}
                on={(b) =>
                  set((x) => {
                    x.costs.clinic.on = b;
                  })
                }
              />
              <Num
                label={w("fee")}
                v={e.costs.clinic.fee}
                min={0}
                max={100000}
                step={10}
                w={100}
                on={(n) =>
                  set((x) => {
                    x.costs.clinic.fee = Math.round(n);
                  })
                }
              />
            </Section>
            <Section title={w("shops")} sub={w("shopsS")}>
              <Tick
                label={w("shops")}
                data="shops"
                v={e.costs.shops.on}
                on={(b) =>
                  set((x) => {
                    x.costs.shops.on = b;
                  })
                }
              />
            </Section>
            <Section title={w("loads")} sub={w("loadsS")}>
              <Tick
                label={w("loads")}
                data="loads"
                v={e.costs.loads.on}
                on={(b) =>
                  set((x) => {
                    x.costs.loads.on = b;
                  })
                }
              />
            </Section>
            <div className="flex items-center gap-3">
              <button type="button" className="deck-btn lit" onClick={save} data-economy-save>
                {w("save")}
              </button>
              <button
                type="button"
                className="deck-btn"
                onClick={() => {
                  setSaved("");
                  setE(structuredClone(DEFAULT_ECONOMY));
                }}
              >
                {w("defaults")}
              </button>
              <span className="mono text-sm" style={{ color: "var(--cream-dim)" }} data-economy-saved={saved}>
                {saved}
              </span>
            </div>
          </div>
        )}
        {allowed && flow && (
          <section className="cabinet p-4 mt-10" data-economy-flow>
            <h2 className="title text-[19px]">{w("flow")}</h2>
            <p className="text-xs mt-1 mb-3" style={{ color: "var(--cream-dim)" }}>
              {w("flowS")}
            </p>
            <div className="grid gap-6 md:grid-cols-[1.4fr_1fr]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="mono text-xs text-left" style={{ color: "var(--cream-dim)" }}>
                    <th className="py-1 pr-2 font-normal" />
                    <th className="py-1 pr-2 font-normal text-right">{w("today")}</th>
                    <th className="py-1 font-normal text-right">{w("allTime")}</th>
                  </tr>
                </thead>
                <tbody>
                  {JOB_IDS.map((j) => (
                    <tr key={j} data-economy-flow-job={j}>
                      <td className="py-1 pr-2">{JOBS[j].name[L]}</td>
                      <td className="py-1 pr-2 mono text-right">{fmtMoney(flow.jobs[j]?.today ?? 0)}</td>
                      <td className="py-1 mono text-right">{fmtMoney(flow.jobs[j]?.total ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm content-start">
                <dt style={{ color: "var(--cream-dim)" }}>
                  {w("out")} · {w("cash")}
                </dt>
                <dd className="mono text-right">{fmtMoney(flow.cash)}</dd>
                <dt style={{ color: "var(--cream-dim)" }}>
                  {w("out")} · {w("bank")}
                </dt>
                <dd className="mono text-right">{fmtMoney(flow.bank)}</dd>
                <dt style={{ color: "var(--cream-dim)" }}>{w("todayIn")}</dt>
                <dd className="mono text-right">{fmtMoney(flow.today.in)}</dd>
                <dt style={{ color: "var(--cream-dim)" }}>{w("todayOut")}</dt>
                <dd className="mono text-right">{fmtMoney(flow.today.out)}</dd>
              </dl>
            </div>
          </section>
        )}
        {allowed && (
          <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr] mt-10 items-start">
            <section className="cabinet p-4" data-economy-people>
              <h2 className="title text-[19px] mb-3">{w("people")}</h2>
              <table className="w-full text-sm">
                <thead>
                  <tr style={{ color: "var(--cream-dim)" }}>
                    <th className="text-left font-normal py-1" />
                    <th className="text-right font-normal">{w("cash")}</th>
                    <th className="text-right font-normal">{w("bank")}</th>
                    <th className="text-right font-normal">{w("total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => (
                    <tr
                      key={p.id}
                      className="cursor-pointer"
                      style={{ color: "var(--cream)", background: who === p.id ? "rgba(255,255,255,.06)" : undefined }}
                      onClick={() => {
                        setWho(who === p.id ? 0 : p.id);
                        setPay((x) => ({ ...x, user: p.id }));
                      }}
                    >
                      <td className="py-1">{p.name}</td>
                      <td className="text-right mono">{fmtMoney(p.cash)}</td>
                      <td className="text-right mono">{fmtMoney(p.bank)}</td>
                      <td className="text-right mono">{fmtMoney(p.cash + p.bank)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3 className="title text-[16px] mt-6">{w("give")}</h3>
              <p className="text-xs mt-1 mb-2" style={{ color: "var(--cream-dim)" }}>
                {w("giveS")}
              </p>
              <div className="flex flex-wrap gap-2 items-center">
                <select
                  className="field"
                  style={{ width: 160 }}
                  value={pay.user}
                  aria-label={w("give")}
                  onChange={(ev) => setPay((x) => ({ ...x, user: Number(ev.target.value) }))}
                  data-economy-pay-who
                >
                  <option value={0}>—</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  className="field"
                  style={{ width: 110 }}
                  placeholder={w("amount")}
                  aria-label={w("amount")}
                  inputMode="numeric"
                  value={pay.amount}
                  onChange={(ev) => setPay((x) => ({ ...x, amount: ev.target.value.replace(/[^\d-]/g, "") }))}
                  data-economy-pay-amount
                />
                <span className="text-sm" style={{ color: "var(--cream-dim)" }}>
                  {w("to")}
                </span>
                <select
                  className="field"
                  style={{ width: 100 }}
                  value={pay.to}
                  aria-label={w("to")}
                  onChange={(ev) => setPay((x) => ({ ...x, to: ev.target.value === "cash" ? "cash" : "bank" }))}
                >
                  <option value="bank">{w("bank")}</option>
                  <option value="cash">{w("cash")}</option>
                </select>
                <input
                  className="field"
                  style={{ width: 160 }}
                  placeholder={w("note")}
                  aria-label={w("note")}
                  maxLength={120}
                  value={pay.note}
                  onChange={(ev) => setPay((x) => ({ ...x, note: ev.target.value }))}
                />
                <button
                  type="button"
                  className="deck-btn lit"
                  disabled={!pay.user || !Number(pay.amount)}
                  onClick={give}
                  data-economy-pay
                >
                  {w("pay")}
                </button>
                <span className="mono text-sm" style={{ color: "var(--cream-dim)" }}>
                  {said}
                </span>
              </div>
            </section>
            <section className="cabinet p-4" data-economy-log>
              <h2 className="title text-[19px] mb-3">
                {w("log")} · {who ? (people.find((p) => p.id === who)?.name ?? "") : w("allLog")}
              </h2>
              <ul className="space-y-1 text-sm max-h-[70vh] overflow-y-auto scroll-thin pr-1">
                {log.map((l) => {
                  const n = l.cash + l.bank;
                  return (
                    <li key={l.id} className="flex gap-3 items-baseline" style={{ color: "var(--cream)" }}>
                      <span className="mono text-xs shrink-0" style={{ color: "var(--muted)" }}>
                        {new Date(l.at).toLocaleString(pt ? "pt-BR" : undefined, {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <span className="flex-1 min-w-0 truncate">
                        <b className="font-medium">{l.user ?? "?"}</b> · {whyName(l.why, pt)}
                        {l.detail ? ` · ${l.detail}` : ""}
                        {l.by ? ` · ${w("by")} ${l.by}` : ""}
                      </span>
                      <span className="mono shrink-0" style={{ color: n >= 0 ? "#8fd28a" : "#e0705e" }}>
                        {l.why === "atm"
                          ? `⇄ ${fmtMoney(Math.abs(l.cash))}`
                          : `${n >= 0 ? "+" : "−"}${fmtMoney(Math.abs(n))}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}

/** One group of settings: its name, a line on it, its fields. */
function Section({
  title,
  sub,
  data,
  children,
}: {
  title: string;
  sub: string;
  data?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="cabinet p-4" data-economy-section={data}>
      <h2 className="title text-[19px]">{title}</h2>
      <p className="text-xs mt-1 mb-3" style={{ color: "var(--cream-dim)" }}>
        {sub}
      </p>
      <div className="flex flex-wrap gap-x-6 gap-y-3 items-center">{children}</div>
    </section>
  );
}

/** A number, kept within its bounds. */
function Num({
  label,
  v,
  on,
  min,
  max,
  step,
  w = 80,
}: {
  label: string;
  v: number;
  on: (n: number) => void;
  min: number;
  max: number;
  step: number;
  w?: number;
}) {
  return (
    <label className="flex items-center gap-2 text-sm" style={{ color: "var(--cream)" }}>
      {label}
      <input
        className="field"
        type="number"
        style={{ width: w }}
        min={min}
        max={max}
        step={step}
        value={v}
        onChange={(ev) => {
          const n = Number(ev.target.value);
          if (Number.isFinite(n)) on(Math.max(min, Math.min(max, n)));
        }}
      />
    </label>
  );
}

/** On or off. */
function Tick({ label, v, on, data }: { label: string; v: boolean; on: (b: boolean) => void; data?: string }) {
  return (
    <label className="flex items-center gap-2 text-sm" style={{ color: "var(--cream)" }}>
      <input type="checkbox" checked={v} onChange={(ev) => on(ev.target.checked)} data-economy={data} />
      {label}
    </label>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-sm mb-4" style={{ color: "var(--muted)" }}>
      {children}
    </p>
  );
}
