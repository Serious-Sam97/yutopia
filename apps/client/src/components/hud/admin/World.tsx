"use client";

import { fogToday } from "@yutopia/shared/weather";
import { useState } from "react";
import { useLang } from "@/lib/i18n";
import { useHud } from "@/world/store";
import { useWorld } from "../ctx";
import { Icon } from "../icons";
import { ago, Card, Note, Row, Seg, Tag, useLive, useWords } from "./ui";

// The world (docs/plan/48-the-admin.md): what the whole town feels, live — the hour, the
// weather and what lies on the ground (docs/plan/65-the-weather.md), the morning fog (docs/plan/64-the-fog.md), the steps' volume (docs/plan/63-the-steps.md), every lock with its unlock from anywhere,
// the cars and the NPC drivers, the Kart Park's layout, a notice to everyone in. Admins only; the world server says who set what and when.
const W = {
  hour: ["The hour", "A hora"],
  inWorld: ["in the world", "no mundo"],
  setBy: ["set by {who} · {when}", "definida por {who} · {when}"],
  realHour: ["Back to the real hour", "Voltar à hora real"],
  real: ["the real hour", "a hora real"],
  weather: ["The weather", "O tempo"],
  clear: ["Clear", "Limpo"],
  cloudy: ["Cloudy", "Nublado"],
  rain: ["Rain", "Chuva"],
  sleet: ["Sleet", "Chuva com neve"],
  snow: ["Snow", "Neve"],
  storm: ["Storm", "Tempestade"],
  thunder: ["thunder", "trovoada"],
  now: ["Now: {what}, {t} °C", "Agora: {what}, {t} °C"],
  nothingDown: ["nothing coming down", "nada caindo"],
  coming: ["{what} {how}", "{what} {how}"],
  light: ["light", "fraca"],
  steady: ["steady", "constante"],
  hard: ["hard", "forte"],
  onGround: ["On the ground", "No chão"],
  lying: ["Snow", "Neve"],
  wet: ["Wet", "Molhado"],
  puddles: ["Puddles", "Poças"],
  ice: ["The water's ice", "O gelo da água"],
  snowIn: ["Snow it in", "Cobrir de neve"],
  melt: ["Melt it", "Derreter"],
  asWeather: ["As the weather has it", "Como o tempo deixar"],
  groundBy: ["{what} by {who} · two minutes", "{what} por {who} · dois minutos"],
  groundS: [
    "Snow it in and Melt it take two minutes; then it melts or lies by the weather.",
    "Cobrir e derreter levam dois minutos; depois derrete ou fica conforme o tempo.",
  ],
  fog: ["The morning fog", "A neblina da manhã"],
  mist: ["Mist", "Névoa"],
  fogK: ["Fog", "Neblina"],
  thick: ["Thick", "Densa"],
  today: ["This morning: {what}", "Esta manhã: {what}"],
  none: ["clear", "limpa"],
  blown: ["a storm's blowing it away", "uma tempestade a está levando"],
  steps: ["The steps' volume", "O volume dos passos"],
  stepsS: [
    "Everyone's footsteps and the body's other sounds, for everyone.",
    "Os passos e os outros sons do corpo, para todos.",
  ],
  stepsBy: ["set by {who} · {when}", "definido por {who} · {when}"],
  stepsReset: ["Back to 100 %", "Voltar a 100 %"],
  wxVol: ["The weather's volume", "O volume do tempo"],
  wxVolS: [
    "The rain, the sleet, the drips, the birds, the river, the thunder and the wind, for everyone.",
    "A chuva, o granizo, as gotas, os pássaros, o rio, o trovão e o vento, para todos.",
  ],
  bmVol: ["Build & God mode music", "Música do modo construção e Deus"],
  bmVolS: [
    "The jazz that plays while anyone builds or is in God mode, for everyone (each person's own Music volume on top).",
    "O jazz que toca enquanto alguém constrói ou está no modo Deus, para todos (o volume de Música de cada um por cima).",
  ],
  scheduled: ["As scheduled", "Como previsto"],
  calledBy: ["{what} called by {who} · {m} min left", "{what} pedido por {who} · faltam {m} min"],
  locks: ["Locked now · {n}", "Trancado agora · {n}"],
  noLocks: ["Nothing's locked.", "Nada trancado."],
  room: ["Room · by {who}", "Sala · por {who}"],
  door: ["Door", "Porta"],
  ground: ["ground floor", "térreo"],
  floorN: ["floor {n}", "andar {n}"],
  goTo: ["Go to", "Ir até"],
  unlock: ["Unlock", "Destrancar"],
  vehicles: ["Vehicles", "Veículos"],
  carsHome: ["Park every car home", "Todos os carros para casa"],
  drivers: ["NPC drivers home", "Motoristas NPC para casa"],
  vehiclesS: ["Anyone driving is set down where they are.", "Quem estiver dirigindo desce onde está."],
  karts: ["The Kart Park", "O Kart Park"],
  reversed: ["Reversed", "Ao contrário"],
  kartsS: [
    "The same as the board in the paddock: only between races.",
    "O mesmo que o quadro no paddock: só entre corridas.",
  ],
  notice: ["A notice to everyone in", "Um aviso para todos aqui"],
  noticeS: ["{n} in · {len} / 140", "{n} aqui · {len} / 140"],
  note: ["Note", "Nota"],
  warn: ["Warning", "Alerta"],
  send: ["Send", "Enviar"],
} as const;

const LAYOUTS = [
  { key: "eight", name: "The Figure Eight" },
  { key: "oval", name: "The Oval" },
  { key: "switchback", name: "The Switchback" },
  { key: "longway", name: "The Long Way" },
]; // (shared kart/park.ts KART_LAYOUTS: the keys and names, not the circuits)

interface Snap {
  hour: number;
  hourBy: string;
  hourAt: number;
  wx: {
    kind: string;
    fall: number;
    temp: number;
    thunder: number;
    snow: number;
    wet: number;
    puddles: number;
    ice: number;
    to: string;
    by: string;
    until: number;
    groundTo: string;
    groundBy: string;
    vol: number;
    volBy: string;
    volAt: number;
  };
  fogBy: string;
  fogTo: string;
  fogUntil: number;
  storm: number;
  stepsVol: number;
  stepsBy: string;
  stepsAt: number;
  musicVol: number;
  musicBy: string;
  musicAt: number;
  rooms: { key: string; by: string }[];
  doors: { id: string; x: number; y: number; level: number; kind: string }[];
  layout: string;
  reverse: boolean;
}

const fmt = (h: number) =>
  `${String(Math.floor(h) % 24).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`;

export function World() {
  const w = useWorld();
  const t = useWords(W);
  const pt = useLang() === "pt";
  const people = useHud((s) => s.people);
  const [hourDraft, setHourDraft] = useState<number | null>(null);
  const [stepsDraft, setStepsDraft] = useState<number | null>(null);
  const [wxVolDraft, setWxVolDraft] = useState<number | null>(null);
  const [musicDraft, setMusicDraft] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [tone, setTone] = useState<"info" | "warn">("info");
  const s = useLive<Snap>(w, (w) => {
    const st = w.room?.state;
    const rooms: Snap["rooms"] = [];
    st?.locks.forEach((by: string, key: string) => {
      rooms.push({ key, by });
    });
    const doors: Snap["doors"] = [];
    st?.objects.forEach((o: { id: string; kind: string; x: number; y: number; props: string }) => {
      if (!o.props.includes('"state":"locked"')) return;
      const props = JSON.parse(o.props) as { level?: number };
      doors.push({ id: o.id, x: o.x, y: o.y, level: props.level ?? 0, kind: o.kind });
    });
    const park = st?.karts.get("park");
    return {
      hour: st?.hour ?? 12,
      hourBy: st?.hourBy ?? "",
      hourAt: st?.hourAt ?? 0,
      wx: {
        kind: st?.weather?.kind ?? "clear",
        fall: st?.weather?.fall ?? 0,
        temp: st?.weather?.temp ?? 0,
        thunder: st?.weather?.thunder ?? 0,
        snow: st?.weather?.snow ?? 0,
        wet: st?.weather?.wet ?? 0,
        puddles: st?.weather?.puddles ?? 0,
        ice: st?.weather?.ice ?? 0,
        to: st?.weather?.to ?? "",
        by: st?.weather?.by ?? "",
        until: st?.weather?.until ?? 0,
        groundTo: st?.weather?.groundTo ?? "",
        groundBy: st?.weather?.groundBy ?? "",
        vol: st?.weather?.vol ?? 1,
        volBy: st?.weather?.volBy ?? "",
        volAt: st?.weather?.volAt ?? 0,
      },
      fogBy: st?.fogBy ?? "",
      fogTo: st?.fogTo ?? "",
      fogUntil: st?.fogUntil ?? 0,
      storm: st?.storm ?? 0,
      stepsVol: st?.stepsVol ?? 1,
      stepsBy: st?.stepsBy ?? "",
      stepsAt: st?.stepsAt ?? 0,
      musicVol: st?.buildMusicVol ?? 1,
      musicBy: st?.buildMusicBy ?? "",
      musicAt: st?.buildMusicAt ?? 0,
      rooms,
      doors,
      layout: park?.layout ?? "eight",
      reverse: !!park?.reverse,
    };
  });
  if (!s || !w) return null;
  // a room's name, on whichever floor it's on
  const b = w.building;
  const areas = [...(b?.areas ?? []), ...(b?.levels ?? []).flatMap((l) => l.areas ?? [])];
  const areaName = (key: string) => areas.find((a) => a.key === key)?.name ?? key;
  // a door's room: the one it stands in or opens onto, on its floor
  const floorAreas = (level: number) =>
    level === (b?.floor ?? 0) ? (b?.areas ?? []) : (b?.levels?.find((l) => l.index === level)?.areas ?? []);
  const doorRoom = (d: Snap["doors"][number]) =>
    floorAreas(d.level)
      .filter((a) => a.name && d.x >= a.x - 1 && d.x <= a.x + a.w && d.y >= a.y - 1 && d.y <= a.y + a.h)
      .sort((p, q) => p.w * p.h - q.w * q.h)[0]?.name;
  const wx = s.wx;
  const weather = (wx.to || "scheduled") as "clear" | "cloudy" | "rain" | "snow" | "storm" | "scheduled";
  const kindName = (k: string) =>
    t(
      k === "cloudy"
        ? "cloudy"
        : k === "rain"
          ? "rain"
          : k === "sleet"
            ? "sleet"
            : k === "snow"
              ? "snow"
              : k === "storm"
                ? "storm"
                : "clear",
    );
  // what's coming down now, how hard, the air; a storm's and thunder's said
  const down =
    wx.fall > 0
      ? t("coming", {
          what: kindName(wx.kind).toLowerCase(),
          how: t(s.storm > 0.5 ? "hard" : wx.fall < 0.4 ? "light" : wx.fall < 0.85 ? "steady" : "hard"),
        }) +
        (s.storm > 0.5 ? ` · ${t("storm").toLowerCase()}` : "") +
        (wx.thunder > 0.2 ? ` · ${t("thunder")}` : "")
      : `${kindName(wx.kind).toLowerCase()} · ${t("nothingDown")}`;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const groundWhat = (k: string) => t(k === "snow" ? "snowIn" : k === "melt" ? "melt" : "asWeather");
  const fog = (s.fogTo || "scheduled") as "clear" | "mist" | "fog" | "thick" | "scheduled";
  const fogName = (k: string) => t(k === "mist" ? "mist" : k === "fog" ? "fogK" : k === "thick" ? "thick" : "clear");
  const today = fogToday(Date.now());
  // (a storm blows the fog away — the room's state has none while it lasts: said, or a called one
  // reads as not working)
  const fogWanted = s.fogTo ? s.fogTo !== "clear" : !!today;
  const blown = fogWanted && s.storm >= 0.3 ? ` · ${t("blown")}` : "";
  const locked = s.rooms.length + s.doors.length;
  const hour = hourDraft ?? s.hour;
  const steps = stepsDraft ?? s.stepsVol;
  const wxVol = wxVolDraft ?? s.wx.vol;
  const music = musicDraft ?? s.musicVol;
  const sendMusic = () => {
    if (musicDraft !== null) w.send("mod:buildMusic", { v: musicDraft });
    setMusicDraft(null);
  };
  const sendWxVol = () => {
    if (wxVolDraft !== null) w.send("mod:weatherVol", { v: wxVolDraft });
    setWxVolDraft(null);
  };
  const sendSteps = () => {
    if (stepsDraft !== null) w.send("mod:steps", { v: stepsDraft });
    setStepsDraft(null);
  };
  return (
    <>
      <Card
        label={t("hour")}
        right={s.hourBy ? <Tag tone="lamp">{t("setBy", { who: s.hourBy, when: ago(s.hourAt, pt) })}</Tag> : null}
      >
        <div className="flex items-center gap-5 flex-wrap">
          <div className="text-center w-24">
            <div className="title text-[32px]" style={{ letterSpacing: ".04em" }}>
              {fmt(hour)}
            </div>
            <Note>{s.hourBy ? t("inWorld") : t("real")}</Note>
          </div>
          <input
            type="range"
            className="slider flex-1 min-w-[160px]"
            min={0}
            max={23.75}
            step={0.25}
            value={hour}
            style={{ "--v": `${(hour / 24) * 100}%` } as React.CSSProperties}
            aria-label={t("hour")}
            onChange={(e) => setHourDraft(Number(e.target.value))}
            onPointerUp={() => {
              if (hourDraft !== null) w.send("mod:hour", { h: hourDraft });
              setHourDraft(null);
            }}
            onKeyUp={() => {
              if (hourDraft !== null) w.send("mod:hour", { h: hourDraft });
              setHourDraft(null);
            }}
          />
          <button
            type="button"
            className="deck-btn"
            disabled={!s.hourBy}
            onClick={() => w.send("mod:hour", { h: null })}
          >
            <Icon name="clock" size={15} />
            {t("realHour")}
          </button>
        </div>
      </Card>
      <Card
        label={t("weather")}
        right={
          wx.by ? (
            <Note>
              {t("calledBy", {
                what: kindName(wx.to),
                who: wx.by,
                m: Math.max(0, Math.ceil((wx.until - Date.now()) / 60_000)),
              })}
            </Note>
          ) : null
        }
      >
        <Seg
          value={weather}
          label={t("weather")}
          onPick={(v) => w.send("mod:weather", { to: v === "scheduled" ? null : v })}
          options={[
            { v: "clear", label: t("clear") },
            { v: "cloudy", label: t("cloudy") },
            { v: "rain", label: t("rain") },
            { v: "snow", label: t("snow") },
            { v: "storm", label: t("storm") },
            { v: "scheduled", label: t("scheduled") },
          ]}
        />
        <div className="mt-1.5" data-testid="weather-now">
          <Note>{t("now", { what: down, t: wx.temp.toFixed(1) })}</Note>
        </div>
      </Card>
      <Card
        label={t("onGround")}
        right={wx.groundBy ? <Note>{t("groundBy", { what: groundWhat(wx.groundTo), who: wx.groundBy })}</Note> : null}
      >
        <div className="grid grid-cols-4 gap-2 mb-2" data-testid="on-the-ground">
          {(
            [
              ["lying", wx.snow],
              ["wet", wx.wet],
              ["puddles", wx.puddles],
              ["ice", wx.ice],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="text-center">
              <div className="title text-[22px]">{pct(v)}</div>
              <Note>{t(k)}</Note>
            </div>
          ))}
        </div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="deck-btn" onClick={() => w.send("mod:ground", { to: "snow" })}>
            {t("snowIn")}
          </button>
          <button type="button" className="deck-btn" onClick={() => w.send("mod:ground", { to: "melt" })}>
            {t("melt")}
          </button>
          <button type="button" className="deck-btn" onClick={() => w.send("mod:ground", { to: null })}>
            {t("asWeather")}
          </button>
        </div>
        <div className="mt-1.5">
          <Note>{t("groundS")}</Note>
        </div>
      </Card>
      <Card
        label={t("fog")}
        right={
          s.fogBy ? (
            <Note>
              {t("calledBy", {
                what: fogName(s.fogTo),
                who: s.fogBy,
                m: Math.max(0, Math.ceil((s.fogUntil - Date.now()) / 60_000)),
              })}
              {blown}
            </Note>
          ) : (
            <Note>
              {t("today", { what: today ? fogName(today.kind).toLowerCase() : t("none") })}
              {blown}
            </Note>
          )
        }
      >
        <Seg
          value={fog}
          label={t("fog")}
          onPick={(v) => w.send("mod:fog", { fog: v === "scheduled" ? null : v })}
          options={[
            { v: "clear", label: t("clear") },
            { v: "mist", label: t("mist") },
            { v: "fog", label: t("fogK") },
            { v: "thick", label: t("thick") },
            { v: "scheduled", label: t("scheduled") },
          ]}
        />
      </Card>
      <Card
        label={t("steps")}
        right={s.stepsBy ? <Tag tone="lamp">{t("stepsBy", { who: s.stepsBy, when: ago(s.stepsAt, pt) })}</Tag> : null}
      >
        <div className="flex items-center gap-5 flex-wrap">
          <div className="text-center w-24">
            <div className="title text-[32px]" style={{ letterSpacing: ".04em" }}>
              {Math.round(steps * 100)}%
            </div>
          </div>
          <input
            type="range"
            className="slider flex-1 min-w-[160px]"
            min={0}
            max={2}
            step={0.05}
            value={steps}
            style={{ "--v": `${(steps / 2) * 100}%` } as React.CSSProperties}
            aria-label={t("steps")}
            data-testid="steps-volume"
            onChange={(e) => setStepsDraft(Number(e.target.value))}
            onPointerUp={sendSteps}
            onKeyUp={sendSteps}
          />
          <button
            type="button"
            className="deck-btn"
            disabled={!s.stepsBy}
            onClick={() => w.send("mod:steps", { v: null })}
          >
            <Icon name="walk" size={15} />
            {t("stepsReset")}
          </button>
        </div>
        <Note>{t("stepsS")}</Note>
      </Card>
      <Card
        label={t("wxVol")}
        right={
          s.wx.volBy ? <Tag tone="lamp">{t("stepsBy", { who: s.wx.volBy, when: ago(s.wx.volAt, pt) })}</Tag> : null
        }
      >
        <div className="flex items-center gap-5 flex-wrap">
          <div className="text-center w-24">
            <div className="title text-[32px]" style={{ letterSpacing: ".04em" }}>
              {Math.round(wxVol * 100)}%
            </div>
          </div>
          <input
            type="range"
            className="slider flex-1 min-w-[160px]"
            min={0}
            max={2}
            step={0.05}
            value={wxVol}
            style={{ "--v": `${(wxVol / 2) * 100}%` } as React.CSSProperties}
            aria-label={t("wxVol")}
            data-testid="weather-volume"
            onChange={(e) => setWxVolDraft(Number(e.target.value))}
            onPointerUp={sendWxVol}
            onKeyUp={sendWxVol}
          />
          <button
            type="button"
            className="deck-btn"
            disabled={!s.wx.volBy}
            onClick={() => w.send("mod:weatherVol", { v: null })}
          >
            <Icon name="ear" size={15} />
            {t("stepsReset")}
          </button>
        </div>
        <Note>{t("wxVolS")}</Note>
      </Card>
      <Card
        label={t("bmVol")}
        right={s.musicBy ? <Tag tone="lamp">{t("stepsBy", { who: s.musicBy, when: ago(s.musicAt, pt) })}</Tag> : null}
      >
        <div className="flex items-center gap-5 flex-wrap">
          <div className="text-center w-24">
            <div className="title text-[32px]" style={{ letterSpacing: ".04em" }}>
              {Math.round(music * 100)}%
            </div>
          </div>
          <input
            type="range"
            className="slider flex-1 min-w-[160px]"
            min={0}
            max={2}
            step={0.05}
            value={music}
            style={{ "--v": `${(music / 2) * 100}%` } as React.CSSProperties}
            aria-label={t("bmVol")}
            data-testid="build-music-volume"
            onChange={(e) => setMusicDraft(Number(e.target.value))}
            onPointerUp={sendMusic}
            onKeyUp={sendMusic}
          />
          <button
            type="button"
            className="deck-btn"
            disabled={!s.musicBy}
            onClick={() => w.send("mod:buildMusic", { v: null })}
          >
            <Icon name="ear" size={15} />
            {t("stepsReset")}
          </button>
        </div>
        <Note>{t("bmVolS")}</Note>
      </Card>
      <Card label={t("locks", { n: locked })}>
        {!locked && <Note>{t("noLocks")}</Note>}
        {s.rooms.map((r, i) => (
          <Row key={r.key} first={i === 0} title={areaName(r.key)} sub={t("room", { who: r.by })}>
            <button
              type="button"
              className="ghost-btn flex items-center gap-1.5"
              onClick={() => w.send("mod:lock", { area: r.key, locked: false })}
            >
              <Icon name="unlock" size={14} />
              {t("unlock")}
            </button>
          </Row>
        ))}
        {s.doors.map((d, i) => (
          <Row
            key={d.id}
            first={!s.rooms.length && i === 0}
            title={doorRoom(d) ?? t("door")}
            sub={`${t("door")} · ${d.level === 0 ? t("ground") : t("floorN", { n: d.level })}`}
          >
            <button
              type="button"
              className="ghost-btn flex items-center gap-1.5"
              onClick={() => w.send("teleport", { to: { x: d.x + 0.5, y: d.y + 1.5, level: d.level } })}
            >
              <Icon name="walk" size={14} />
              {t("goTo")}
            </button>
            <button
              type="button"
              className="ghost-btn flex items-center gap-1.5"
              onClick={() => w.send("mod:door", { id: d.id, locked: false })}
            >
              <Icon name="unlock" size={14} />
              {t("unlock")}
            </button>
          </Row>
        ))}
      </Card>
      <div className="grid sm:grid-cols-2 gap-3">
        <Card label={t("vehicles")}>
          <div className="flex gap-2 flex-wrap">
            <button type="button" className="deck-btn" onClick={() => w.send("mod:cars", {})}>
              <Icon name="bay" size={15} />
              {t("carsHome")}
            </button>
            <button type="button" className="deck-btn" onClick={() => w.send("mod:drivers", {})}>
              <Icon name="home" size={15} />
              {t("drivers")}
            </button>
          </div>
          <div className="mt-2">
            <Note>{t("vehiclesS")}</Note>
          </div>
        </Card>
        <Card label={t("karts")}>
          <div className="flex gap-2">
            <select
              className="field flex-1"
              style={{ height: 44 }}
              value={s.layout}
              onChange={(e) => w.send("kart:layout", { layout: e.target.value, reverse: s.reverse })}
            >
              {LAYOUTS.map((l) => (
                <option key={l.key} value={l.key}>
                  {l.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="deck-btn"
              aria-pressed={s.reverse}
              onClick={() => w.send("kart:layout", { layout: s.layout, reverse: !s.reverse })}
            >
              <Icon name="shuffle" size={15} />
              {t("reversed")}
            </button>
          </div>
          <div className="mt-2">
            <Note>{t("kartsS")}</Note>
          </div>
        </Card>
      </div>
      <Card label={t("notice")}>
        <div className="flex gap-2 flex-wrap">
          <input
            className="field flex-1 min-w-[200px]"
            maxLength={140}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && text.trim()) {
                w.send("mod:notice", { text, tone });
                setText("");
              }
            }}
          />
          <Seg
            value={tone}
            onPick={setTone}
            options={[
              { v: "info", label: t("note") },
              { v: "warn", label: t("warn") },
            ]}
          />
          <button
            type="button"
            className="deck-btn lit"
            disabled={!text.trim()}
            onClick={() => {
              w.send("mod:notice", { text, tone });
              setText("");
            }}
          >
            <Icon name="send" size={15} />
            {t("send")}
          </button>
        </div>
        <div className="mt-1.5">
          <Note>{t("noticeS", { n: people.length + 1, len: text.length })}</Note>
        </div>
      </Card>
    </>
  );
}
