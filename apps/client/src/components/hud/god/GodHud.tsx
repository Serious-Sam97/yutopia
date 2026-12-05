"use client";

import { CAR_COLOURS } from "@yutopia/shared";
import { ANIMAL_KINDS, ANIMALS, type AnimalKind } from "@yutopia/shared/animals/species";
import { KINDS as BKINDS, GROUPS, isKit, KIT_KINDS, type KitKind, PALETTES } from "@yutopia/shared/building-styles";
import { type CarKind, nearestColour, SPECS, twoToneOf, variantsOf } from "@yutopia/shared/car";
import {
  BUILDINGS,
  type BuildingKind,
  CHUNK,
  GWALL_HEIGHT,
  growDefs,
  landBounds,
  landRegions,
  PREFABS,
  WAYS,
  type WayKind,
} from "@yutopia/shared/grounds";
import {
  BRUSH,
  LAND_MODES,
  type LandMode,
  PAINTS,
  type Paint,
  TREE_PICKS,
  type TreePick,
} from "@yutopia/shared/grounds-brush";
import type { GrowBiome, ThingKind } from "@yutopia/shared/grounds-edits";
import { catalogThing, THINGS } from "@yutopia/shared/grounds-things";
import { GROW_BIOMES, GROW_LIMITS, GROW_NAMES, GROW_SNAP } from "@yutopia/shared/grow";
import type { Biome } from "@yutopia/shared/land";
import { JOB_SPOTS, JOBS, type Job, type SpotKind } from "@yutopia/shared/npc/mind";
import { PLACE_LIMITS, PLACED_TYPES, placesOf } from "@yutopia/shared/npc/places";
import { useEffect, useMemo, useRef, useState } from "react";
import { lang, useLang } from "@/lib/i18n";
import { buildingPicture, onPictures } from "@/world/god/building-pictures";
import type { PublishSummary } from "@/world/god/controller";
import { GOD_READY, GOD_TOOLS, type GodHud as GodState, type GodTool, hud, useHud } from "@/world/store";
import { ago } from "../admin/ui";
import { ItemThumb } from "../build/thumbs";
import { useWorld } from "../ctx";
import { Icon, type IconName } from "../icons";

// God mode's HUD (docs/plan/53-the-god-mode.md; the mocks: design/god/01-enter, 11-draft,
// 12-publish, 14-mobile): the plate (where the camera is, how high), the draft's strip (its
// changes, saved or not; Walk it, Discard, Publish…), the compass and the zoom, the tools along
// the bottom with undo, redo and leave, the land under the pointer and the grid's snap; the
// publish's dialog; on foot in the draft, a strip saying so. Its own chunk, an admin's only.
const W = {
  god: ["God mode", "Modo deus"],
  up: ["{n} m up", "{n} m acima"],
  over: ["over the ground", "acima do chão"],
  draft: ["Draft", "Rascunho"],
  changes: ["{n} changes", "{n} mudanças"],
  change1: ["1 change", "1 mudança"],
  nothing: ["nothing yet", "nada ainda"],
  saving: ["saving…", "salvando…"],
  saved: ["saved", "salvo"],
  failed: ["not saved: trying again", "não salvo: tentando de novo"],
  walk: ["Walk it", "Andar nele"],
  save: ["Save", "Salvar"],
  noDraft: ["No draft", "Sem rascunho"],
  draftsT: ["Your drafts", "Seus rascunhos"],
  ofMax: ["{n} of {max}", "{n} de {max}"],
  newName: ["A name for a new draft", "Um nome para um rascunho novo"],
  newDraft: ["New draft", "Rascunho novo"],
  newShort: ["New", "Novo"],
  newHint: [
    "A new one starts from what's live. Yours alone: no other admin sees them.",
    "Um novo começa do que está no ar. Só seus: nenhum outro admin os vê.",
  ],
  noDrafts: [
    "No drafts yet: your first change asks a name.",
    "Nenhum rascunho ainda: sua primeira mudança pede um nome.",
  ],
  draftsFailed: ["Couldn't load your drafts.", "Não deu para carregar seus rascunhos."],
  openTag: ["open", "aberto"],
  open: ["Open", "Abrir"],
  rename: ["Rename", "Renomear"],
  duplicate: ["Duplicate", "Duplicar"],
  deleteIt: ["Delete…", "Apagar…"],
  sureDelete: ["Delete “{name}”? It can't be undone.", "Apagar “{name}”? Não dá para desfazer."],
  yesDelete: ["Delete", "Apagar"],
  onLive: ["on revision {n} · live", "na revisão {n} · no ar"],
  onOld: [
    "made on {n} · live is {live}: brought up to date when it's opened",
    "feito na {n} · no ar é a {live}: atualizado ao abrir",
  ],
  changesAgo: ["{n} changes · saved {ago}", "{n} mudanças · salvo {ago}"],
  nameT: ["A new draft", "Um rascunho novo"],
  itsName: ["Its name", "O nome"],
  nameHint: [
    "Your first change with no draft open asks this. Up to 60 letters; rename it any time.",
    "Sua primeira mudança sem rascunho aberto pede isto. Até 60 letras; renomeie quando quiser.",
  ],
  makeIt: ["Make it", "Criar"],
  pubLeaves: [
    "Published, it leaves your drafts; the history keeps it, by its name.",
    "Publicado, ele sai dos seus rascunhos; o histórico o guarda, pelo nome.",
  ],
  publish: ["Publish…", "Publicar…"],
  publishShort: ["Publish", "Publicar"],
  undo: ["Undo", "Desfazer"],
  redo: ["Redo", "Refazer"],
  leave: ["Leave", "Sair"],
  north: ["Turn to the north", "Virar para o norte"],
  zoomIn: ["Closer", "Mais perto"],
  zoomOut: ["Further", "Mais longe"],
  pointer: ["Pointer", "Ponteiro"],
  snap: ["Snap", "Grade"],
  snapHint: ["Ctrl/⌘ held: snaps (or frees)", "Ctrl/⌘ segurado: encaixa (ou solta)"],
  off: ["Off", "Não"],
  soon: ["next", "em breve"],
  // (plan 120) the world's cast, on its own page
  npcs: ["NPCs", "NPCs"],
  npcsHint: [
    "Every NPC in the world: made and changed on their own page",
    "Todos os NPCs do mundo: criados e mudados numa página própria",
  ],
  walking: ["Walking the draft", "Andando no rascunho"],
  onlyYou: ["only you see them", "só você as vê"],
  backUp: ["Back up", "Voltar"],
  others: ["Others see you on the published ground.", "Os outros te veem no chão publicado."],
  othersSub: [
    "Where your draft changes the land, they'd see you walking on air, or in it.",
    "Onde o rascunho muda o terreno, eles te veriam andando no ar, ou dentro dele.",
  ],
  pubTitle: ["Publish the draft", "Publicar o rascunho"],
  pubNamed: ["Publish “{n}”", "Publicar “{n}”"],
  note: ["A note for the history", "Uma nota para o histórico"],
  notePh: ["What it changes, in a line", "O que muda, numa linha"],
  land: ["Land", "Terreno"],
  painted: ["Painted", "Pintado"],
  trees: ["Trees", "Árvores"],
  ways: ["Ways", "Vias"],
  things: ["Things", "Coisas"],
  buildings: ["Buildings", "Prédios"],
  chunks: ["{n} chunks", "{n} blocos"],
  chunk1: ["1 chunk", "1 bloco"],
  checks: ["Checks", "Verificações"],
  rulesOk: ["All inside the world, clear of what's anchored", "Tudo dentro do mundo, longe do que está ancorado"],
  sizeMb: ["Size {mb} MB of {max} MB", "Tamanho {mb} MB de {max} MB"],
  standing: [
    "{n} standing where the ground changes: they'll be lifted to it, with a toast “The ground shifts here.”",
    "{n} em pé onde o chão muda: serão erguidos até ele, com o aviso “O chão se move aqui.”",
  ],
  where: ["Where it changes", "Onde muda"],
  everyone: [
    "Everyone in gets it at once; the land rebuilds a little a frame.",
    "Todos recebem na hora; o terreno se refaz um pouco a cada quadro.",
  ],
  cancel: ["Cancel", "Cancelar"],
  pubRev: ["Publish revision {n}", "Publicar a revisão {n}"],
  sending: ["Publishing…", "Publicando…"],
  refused: ["Not published", "Não publicado"],
  was: ["was {n}", "era {n}"],
  size: ["Size", "Tamanho"],
  strength: ["Strength", "Força"],
  landHint: ["Shift inverts · hold to keep going · [ ] size", "Shift inverte · segure para continuar · [ ] tamanho"],
  paintHint: ["Drag to paint · [ ] size", "Arraste para pintar · [ ] tamanho"],
  draw: ["Draw", "Desenhar"],
  edit: ["Edit points", "Editar pontos"],
  remove: ["Remove", "Tirar"],
  selectHint: ["Click anything: generated, placed or edited", "Clique em qualquer coisa: gerada, posta ou editada"],
  selectPicked: [
    "drag it to move it · R turns · Delete takes it away · Esc lets it go",
    "arraste para mover · R gira · Delete tira · Esc solta",
  ],
  width: ["Width", "Largura"],
  pavements: ["Pavements", "Calçadas"],
  lamps: ["Lamps", "Postes"],
  drawHint: ["click: a point · double-click or Enter: the end", "clique: um ponto · clique duplo ou Enter: o fim"],
  drawing: ["{n} points · {m} m", "{n} pontos · {m} m"],
  joins: ["joins {name}", "liga em {name}"],
  notThere: ["not there: {why}", "não aí: {why}"],
  editHint: [
    "drag a point · click its line: a new one · Alt-click: take one out",
    "arraste um ponto · clique na linha: um novo · Alt-clique: tira um",
  ],
  locked: ["{name}: wider or lit, not moved", "{name}: mais larga ou iluminada, não movida"],
  removeHint: ["click a way to take it away", "clique numa via para tirá-la"],
  plant: ["Plant", "Plantar"],
  clear: ["Clear", "Limpar"],
  asMade: ["As made", "Como feito"],
  oneTree: ["One tree", "Uma árvore"],
  oneRock: ["One rock", "Uma pedra"],
  thick: ["Thick", "Densidade"],
  natureHint: ["drag to brush · [ ] size", "arraste para pincelar · [ ] tamanho"],
  treeHint: ["click: a tree there, or none", "clique: uma árvore ali, ou nenhuma"],
  rockHint: ["click: a boulder there", "clique: uma pedra ali"],
  place: ["Place", "Pôr"],
  aLine: ["A line (fences, walls)", "Uma linha (cercas, muros)"],
  thingsHint: [
    "R turns · drag one to move it · click: picks it · Delete takes it away · Alt-click: its kind",
    "R gira · arraste para mover · clique: escolhe · Delete tira · Alt-clique: o tipo",
  ],
  lineHint: ["click: a post · double-click or Enter: the end", "clique: um poste · clique duplo ou Enter: o fim"],
  kinds: ["{n} kinds", "{n} tipos"],
  find: ["Find a thing", "Achar uma coisa"],
  turn: ["Turn", "Girar"],
  scale: ["Scale", "Escala"],
  words: ["Words", "Palavras"],
  height: ["Height", "Altura"],
  angle: ["Angle", "Ângulo"],
  anyWay: ["Any", "Livre"],
  curve: ["Arc", "Arco"],
  picked: ["picked", "escolhido"],
  takeAway: ["Take it away", "Tirar"],
  stays: ["stays where it is", "fica onde está"],
  buildingsT: ["Buildings", "Prédios"],
  theNew: ["The new {n}", "O novo {n}"],
  name: ["Name", "Nome"],
  floors: ["Floors", "Andares"],
  door: ["Door", "Porta"],
  walls: ["Walls", "Paredes"],
  its: ["its own", "o seu"],
  // (plan 111: every building's walked into — this says whether its inside is furnished or empty)
  enterable: ["Furnished", "Mobiliado"],
  emptyInside: ["empty inside", "vazio por dentro"],
  insideW: ["Inside", "Interior"],
  insideOf: ["{f} floors · {n} things", "{f} andares · {n} coisas"],
  goInside: ["Go in and build", "Entrar e construir"],
  insideAfter: ["Built in once it's published", "Construído por dentro depois de publicado"],
  inside: ["Inside", "Dentro"],
  generated: ["Generated", "Gerado"],
  ownFloors: ["Own floors", "Andares próprios"],
  signW: ["Sign", "Letreiro"],
  styleW: ["Style", "Estilo"],
  seededStyle: ["one of its kind's, picked by its place", "um do seu tipo, pelo lugar"],
  anyStyle: ["Any", "Qualquer"],
  wallsC: ["Walls", "Paredes"],
  trimC: ["Trim", "Acabamento"],
  roofC: ["Roof", "Telhado"],
  doorC: ["Door", "Porta"],
  vacantW: ["Shut", "Fechado"],
  furnished: ["furnished inside", "mobiliado"],
  cornerHint: ["drag a corner to size it", "arraste um canto para mudar o tamanho"],
  buildingsHint: [
    "click: put it down · R turns it a quarter · drag one to move it · drag the picked one's corner to size it · Delete takes it away",
    "clique: põe · R gira um quarto · arraste para mover · arraste o canto do escolhido para o tamanho · Delete tira",
  ],
  growT: ["Grow the land", "Crescer a terra"],
  pieces: ["{n} pieces", "{n} pedaços"],
  piece1: ["1 piece", "1 pedaço"],
  growHint: [
    "drag on the land: a new piece, joined to the land · click one: picks it · Delete takes it away · M: the map",
    "arraste na terra: um pedaço novo, junto da terra · clique num: escolhe · Delete tira · M: o mapa",
  ],
  growSize: ["{w} × {d} m", "{w} × {d} m"],
  biome: ["Kind of land", "Tipo de terra"],
  lift: ["Lift", "Altura"],
  theNext: ["The next piece", "O próximo pedaço"],
  growRules: [
    "On the {snap} m grid · {min}–{max} m a side · over or touching the land, none over another",
    "Na grade de {snap} m · {min}–{max} m de lado · sobre a terra ou encostado nela, nenhum sobre outro",
  ],
  mapT: ["The land", "A terra"],
  mapHint: ["click: the camera goes there · M or Esc closes", "clique: a câmera vai para lá · M ou Esc fecha"],
  mapOpen: ["The map (M)", "O mapa (M)"],
  you: ["the camera", "a câmera"],
  grown: ["grown in the draft", "crescido no rascunho"],
  vehiclesHint: [
    "Click: place it · R or the wheel: turn it · drag one to move it",
    "Clique: coloca · R ou a roda: gira · arraste um para mover",
  ],
  variant: ["Model", "Modelo"],
  colour: ["Colour", "Cor"],
  colour2: ["Second colour", "Segunda cor"],
  none: ["None", "Nenhuma"],
  role: ["Role", "Papel"],
  role_: ["Anyone's", "De todos"],
  role_police: ["Police", "Polícia"],
  role_taxi: ["Taxi", "Táxi"],
  role_rental: ["Rental", "Aluguel"],
  plate: ["Plate", "Placa"],
  sendHome: ["Send home", "Mandar para casa"],
  ownedNote: ["Someone's own: moved only", "É de alguém: só mover"],
  homeNote: ["Lives here: the tow brings it back", "Mora aqui: o guincho traz de volta"],
  placedNote: ["Placed in this draft", "Colocado neste rascunho"],
  // (plan 121) the NPCs tool
  npcWhere: ["Where", "Onde"],
  npcOutdoors: ["Outdoors", "Ao ar livre"],
  npcSearch: ["Search the cast", "Buscar no elenco"],
  npcCastFailed: ["The cast couldn't be loaded.", "Não deu para carregar o elenco."],
  npcLoading: ["Loading the cast…", "Carregando o elenco…"],
  npcPlaced: ["placed", "colocado"],
  npcTown: ["the town's", "da cidade"],
  npcHeld: ["Click to put {n} down · R turns · Esc lets go", "Clique para pôr {n} · R gira · Esc solta"],
  npcType: ["What they do", "O que faz"],
  npcCastType: ["As the cast says", "Como o elenco diz"],
  npcTownType: [
    "Their own ways are set aside while they're placed.",
    "A rotina própria fica de lado enquanto estiver colocado.",
  ],
  npc_stand: ["Stands", "Parado"],
  npc_counter: ["Counter", "Balcão"],
  npc_sit: ["Sits", "Sentado"],
  npc_wander: ["Wanders", "Passeia"],
  npc_route: ["Route", "Rota"],
  // (plan 143) drivers
  npc_drive: ["Drives", "Dirige"],
  npc_bus: ["Bus driver", "Motorista de ônibus"],
  npcCar: ["Their car", "Carro dele"],
  npcNoCar: ["None yet: pick one", "Nenhum ainda: escolha um"],
  npcPickCar: ["Pick their car", "Escolher o carro"],
  npcCarOn: [
    "Click a vehicle placed in God mode (a bus for a bus driver)",
    "Clique num veículo colocado no Modo Deus (ônibus para motorista de ônibus)",
  ],
  npcRoads: ["Roads", "Ruas"],
  npcAllRoads: ["All roads", "Todas as ruas"],
  npcTheirRoads: ["{n} roads of theirs", "{n} ruas dele"],
  npcPickRoads: ["Pick their roads", "Escolher as ruas"],
  npcRoadsOn: [
    "Click roads to add or take them away · Enter ends",
    "Clique nas ruas para pôr ou tirar · Enter termina",
  ],
  npcBusStops: ["{n} bus stops, round and round", "{n} pontos de ônibus, em círculo"],
  npcDrawStops: ["Place the stops", "Colocar os pontos"],
  npcStopsOn: [
    "Click each stop on the road, in order (the side of the road is the kerb) · Enter ends · Backspace takes one back",
    "Clique cada ponto na rua, em ordem (o lado da rua é o meio-fio) · Enter termina · Backspace volta um",
  ],
  npcHours: ["Hours on the road", "Horário na rua"],
  npcAlways: ["Day and night", "Dia e noite"],
  npcSetHours: ["Goes home to sleep", "Vai dormir em casa"],
  npcOutAt: ["Out at", "Sai às"],
  npcHomeAt: ["Home at", "Volta às"],
  npcSitHint: [
    "Put them on a seat or by a street bench: they sit on it.",
    "Coloque num assento ou junto a um banco da rua: ele senta nele.",
  ],
  npcRadius: ["Circle {n} m", "Círculo {n} m"],
  npcRoute: ["Draw the route", "Desenhar a rota"],
  npcRouteOn: [
    "Click each stop · Enter ends · Backspace takes one back",
    "Clique cada parada · Enter termina · Backspace volta uma",
  ],
  npcStops: ["{n} stops after their place", "{n} paradas depois do lugar"],
  npcLoop: ["Round again", "Volta ao início"],
  npcBack: ["Back the way they came", "Volta pelo mesmo caminho"],
  npcPause: ["Pause {n} s", "Pausa {n} s"],
  npcClear: ["Clear it", "Apagar"],
  npcHome: ["Home", "Casa"],
  npcNoHome: ["None: their hours don't matter", "Nenhuma: o horário não importa"],
  npcPickHome: ["Pick a home", "Escolher casa"],
  npcHomeOn: ["Click a town building to live in", "Clique num prédio da cidade para morar"],
  npcWork: ["Work", "Trabalho"],
  npcNoWork: ["None", "Nenhum"],
  npcPickWork: ["Pick a workplace", "Escolher trabalho"],
  npcWorkFacing: ["Facing at work (R while picking)", "Virado no trabalho (R ao escolher)"],
  npcWorkTurnL: ["Turn left", "Virar à esquerda"],
  npcWorkTurnR: ["Turn right", "Virar à direita"],
  npcWorkOn: [
    "Click their spot inside a town building (its storey shown), or a building on the land",
    "Clique no lugar dele dentro de um prédio (com o andar à mostra), ou num prédio no mapa",
  ],
  npcWorkAt: ["{job} at {work}", "{job} em {work}"],
  npcJob: ["Job", "Profissão"],
  npcSpot: ["Spot", "Lugar"],
  npcShift: ["Shift {from}–{to}", "Turno {from}–{to}"],
  job_barista: ["Barista", "Barista"],
  job_bartender: ["Bartender", "Barman"],
  job_cook: ["Cook", "Cozinheiro"],
  job_waiter: ["Waiter", "Garçom"],
  job_cashier: ["Cashier", "Caixa"],
  job_clerk: ["Clerk", "Atendente"],
  job_librarian: ["Librarian", "Bibliotecário"],
  job_cleaner: ["Cleaner", "Faxineiro"],
  job_guard: ["Guard", "Segurança"],
  spot_counter: ["Behind the counter", "Atrás do balcão"],
  spot_till: ["At the till", "No caixa"],
  spot_desk: ["At the desk", "Na mesa"],
  spot_floor: ["Walking the floor", "Andando pelo salão"],
  npcOff: ["Take off the map", "Tirar do mapa"],
  npcOnPage: ["Open on the cast page", "Abrir na página do elenco"],
  npcDone: ["Done", "Pronto"],
  kind_sedan: ["Saloon", "Sedã"],
  kind_estate: ["Estate", "Perua"],
  kind_hatch: ["Hatchback", "Hatch"],
  kind_van: ["Van", "Van"],
  kind_offroad: ["4x4", "4x4"],
  kind_pickup: ["Pickup", "Picape"],
  kind_snowmobile: ["Snowmobile", "Moto de neve"],
  kind_snowcat: ["Snowcat", "Snowcat"],
  kind_ploughtruck: ["Plough truck", "Caminhão limpa-neve"],
  kind_bus: ["Bus", "Ônibus"],
  kind_tractor: ["Tractor", "Trator"],
  kind_toboggan: ["Toboggan", "Tobogã"],
  kind_bike_town: ["Town bike", "Bike urbana"],
  kind_bike_bmx: ["BMX", "BMX"],
  kind_bike_mtb: ["Mountain bike", "Mountain bike"],
  kind_bike_road: ["Road bike", "Bike de estrada"],
  kind_scooter: ["Scooter", "Scooter"],
  kind_boxtruck: ["Box truck", "Caminhão baú"],
  kind_forklift: ["Forklift", "Empilhadeira"],
  kind_lorry: ["Lorry", "Carreta"],
  // (the bridges: docs/plan/109)
  bridgeAdd: ["Add", "Adicionar"],
  bridgeEdit: ["Edit", "Editar"],
  bridgeRemove: ["Remove", "Remover"],
  bridgeAddHint: [
    "Click on a road, street or trail where the bridge starts, then where it ends",
    "Clique numa estrada, rua ou trilha onde a ponte começa, depois onde termina",
  ],
  bridgeEnd: [
    "{name} · now click where it ends ({n} m) · Esc lets it go",
    "{name} · agora clique onde ela termina ({n} m) · Esc cancela",
  ],
  bridgeEditHint: [
    "Click a bridge to pick it, drag either end along its way",
    "Clique numa ponte para pegá-la, arraste uma ponta pela via",
  ],
  bridgeRemoveHint: [
    "Click a bridge to take it away (its road then runs on the land)",
    "Clique numa ponte para tirá-la (a via passa então pelo terreno)",
  ],
  bridgeT: ["Bridge", "Ponte"],
  bridgeStyle: ["Style", "Estilo"],
  bridgeColour: ["Colour", "Cor"],
  bridgeSides: ["Sides", "Laterais"],
  bridgePiers: ["Piers", "Pilares"],
  bridgeLong: ["{n} m long", "{n} m de comprimento"],
  bridgeTown: ["the town's own", "da cidade"],
  bridgeNext: ["The next one", "A próxima"],
  style_steel: ["Steel truss", "Treliça de aço"],
  style_timber: ["Timber", "Madeira"],
  style_concrete: ["Concrete", "Concreto"],
  style_stone: ["Stone arches", "Arcos de pedra"],
  rails_truss: ["Truss", "Treliça"],
  rails_railing: ["Railing", "Gradil"],
  rails_parapet: ["Parapet", "Mureta"],
  rails_none: ["None", "Nenhuma"],
} as const;
type Word = keyof typeof W;
function useW() {
  const pt = useLang() === "pt";
  return (k: Word, n?: number | string) => W[k][pt ? 1 : 0].replace("{n}", String(n ?? ""));
}
const TOOL_WORDS: Record<GodTool, [string, string]> = {
  select: ["Select", "Selecionar"],
  land: ["Land", "Terreno"],
  paint: ["Paint", "Pintar"],
  roads: ["Roads", "Vias"],
  bridges: ["Bridges", "Pontes"],
  nature: ["Nature", "Natureza"],
  things: ["Things", "Coisas"],
  buildings: ["Buildings", "Prédios"],
  vehicles: ["Vehicles", "Veículos"],
  grow: ["Grow", "Crescer"],
  npcs: ["NPCs", "NPCs"],
  animals: ["Animals", "Animais"],
  lots: ["Lots", "Terrenos"],
  depots: ["Depots", "Depósitos"],
};
const TOOL_ICONS: Record<GodTool, IconName> = {
  select: "cursor",
  land: "land",
  paint: "palette",
  roads: "road",
  bridges: "bridge",
  nature: "leaf",
  things: "chair",
  buildings: "home",
  vehicles: "key",
  npcs: "people",
  animals: "paw",
  grow: "map",
  lots: "flag",
  depots: "bWarehouse",
};
const READY = GOD_READY;
const MODE_WORDS: Record<LandMode, [string, string]> = {
  raise: ["Raise", "Subir"],
  lower: ["Lower", "Baixar"],
  smooth: ["Smooth", "Suavizar"],
  flatten: ["Flatten", "Aplainar"],
  ramp: ["Ramp", "Rampa"],
  roughen: ["Roughen", "Enrugar"],
};
const SURFACE_WORDS: Record<string, [string, string]> = {
  generated: ["As made", "Como feito"],
  snow: ["Snow", "Neve"],
  deep: ["Deep snow", "Neve funda"],
  rock: ["Rock", "Rocha"],
  ice: ["Ice", "Gelo"],
  path: ["Path", "Trilha"],
  asphalt: ["Asphalt", "Asfalto"],
  walk: ["Walk", "Calçada"],
  floor: ["Floor", "Piso"],
};

export function GodHud() {
  const g = useHud((s) => s.god);
  if (!g.on) return null;
  if (g.walking) return <Walking g={g} />;
  return (
    <>
      <Plate g={g} />
      <DraftStrip g={g} />
      <Compass g={g} />
      {(g.tool === "land" || g.tool === "paint") && <ToolOptions g={g} />}
      {g.tool === "roads" && <RoadOptions g={g} />}
      {g.tool === "bridges" && <BridgeOptions g={g} />}
      {g.tool === "lots" && <LotOptions g={g} />}
      {g.tool === "depots" && <DepotOptions g={g} />}
      {(g.tool === "bridges" || (g.tool === "select" && g.picked === "bridge")) && g.bridges.sel && (
        <BridgesPanel g={g} />
      )}
      {g.tool === "nature" && <NatureOptions g={g} />}
      {g.tool === "things" && <ThingsOptions g={g} />}
      {g.tool === "things" && <ThingsPanel g={g} />}
      {g.tool === "buildings" && <BuildingsOptions g={g} />}
      {g.tool === "buildings" && <BuildingsPanel g={g} />}
      {g.tool === "grow" && <GrowOptions g={g} />}
      {g.tool === "grow" && <GrowPanel g={g} />}
      {g.tool === "select" && <SelectOptions g={g} />}
      {g.tool === "select" && g.picked === "thing" && g.things.sel && <ThingsPanel g={g} />}
      {g.tool === "select" && g.picked === "building" && g.buildings.sel && <BuildingsPanel g={g} />}
      {(g.tool === "npcs" || (g.tool === "select" && g.picked === "npc" && g.npcs.sel)) && <NpcsPanel g={g} />}
      {g.tool === "animals" && <AnimalsPanel g={g} />}
      {g.tool === "vehicles" && <VehiclesOptions g={g} />}
      {(g.tool === "vehicles" || (g.tool === "select" && g.picked === "vehicle" && g.vehicles.sel)) && (
        <VehiclesPanel g={g} />
      )}
      <Tools g={g} />
      <Pointer g={g} />
      {g.drafts.open && <DraftsPanel g={g} />}
      {g.naming && <NameDialog g={g} />}
      {g.map && <LandMap g={g} />}
      {g.publish && <PublishDialog g={g} />}
    </>
  );
}

function Plate({ g }: { g: GodState }) {
  const t = useW();
  const w = useWorld();
  // (on a phone the draft's strip is in it: its count and Publish — the mock 14-mobile)
  return (
    <header className="pointer-events-auto cabinet absolute top-3 left-3 right-3 sm:right-auto flex items-center gap-3 pl-3 pr-2 sm:pr-4 py-2 sm:max-w-[40vw]">
      <span style={{ color: "var(--amber)" }}>
        <Icon name="globe" size={22} />
      </span>
      <div className="min-w-0 hidden sm:block">
        <p className="title text-[22px] truncate">{t("god")}</p>
        <p className="text-[12.5px] leading-tight truncate mt-0.5" style={{ color: "var(--cream-dim)" }}>
          {g.place ? `${g.place} · ` : ""}
          {t("up", g.up)}
        </p>
      </div>
      <a
        href="/admin/npcs"
        target="_blank"
        rel="noopener"
        className="deck-btn h-9 hidden sm:inline-flex items-center shrink-0"
        title={t("npcsHint")}
        data-god-npcs
      >
        {t("npcs")}
      </a>
      {/* (plan 149 phase 5) the written cases: the editor, a panel over God mode ("Here": where the camera looks) */}
      <button
        type="button"
        className="deck-btn h-9 hidden sm:inline-flex items-center shrink-0"
        onClick={() => hud.set({ panel: { kind: "case-editor" } })}
        data-god-cases
      >
        {lang() === "pt" ? "Casos" : "Cases"}
      </button>
      {/* (on a phone: the draft's name, opening the list — the mock 18-mobile-drafts) */}
      <button
        type="button"
        className="min-w-0 text-left sm:hidden"
        aria-expanded={g.drafts.open}
        onClick={() => w?.god?.toggleDrafts()}
      >
        <p className="title text-[16px] truncate">
          {g.draft.name || t("noDraft")} <span style={{ color: "var(--amber)" }}>{g.drafts.open ? "▴" : "▾"}</span>
        </p>
        <p className="mono text-[10.5px] truncate" style={{ color: "var(--cream-dim)" }}>
          {g.changes === 1 ? t("change1") : t("changes", g.changes)} · {saveWords(g, t)}
        </p>
      </button>
      <span className="sm:hidden ml-auto lcd text-[19px]" data-god-changes={g.changes}>
        {g.changes}
      </span>
      <button
        type="button"
        className="deck-btn h-10 sm:hidden"
        aria-pressed={g.changes > 0}
        disabled={!g.changes}
        onClick={() => w?.god?.openPublish()}
      >
        <Icon name="publish" size={16} />
        {t("publishShort")}
      </button>
    </header>
  );
}

function saveWords(g: GodState, t: ReturnType<typeof useW>): string {
  if (!g.changes) return t("nothing");
  return g.save === "saving" ? t("saving") : g.save === "failed" ? t("failed") : t("saved");
}

function DraftStrip({ g }: { g: GodState }) {
  const t = useW();
  const w = useWorld();
  const n = g.changes;
  return (
    <div className="pointer-events-auto cabinet absolute top-3 left-1/2 -translate-x-1/2 hidden sm:flex items-center gap-2 pl-3 pr-1.5 py-1.5">
      <span className="mono text-[11px] tracking-[0.12em] uppercase hidden sm:inline" style={{ color: "var(--amber)" }}>
        {t("draft")}
      </span>
      <button
        type="button"
        className="flex items-center gap-2 px-2 py-0.5 rounded max-w-[260px]"
        style={{ border: "1px solid var(--edge)" }}
        aria-expanded={g.drafts.open}
        aria-label={t("draftsT")}
        onClick={() => w?.god?.toggleDrafts()}
      >
        <span className="title text-[15px] truncate" style={{ letterSpacing: "0.08em" }}>
          {g.draft.name || t("noDraft")}
        </span>
        <span className="text-[12px]" style={{ color: "var(--amber)" }} aria-hidden>
          {g.drafts.open ? "▴" : "▾"}
        </span>
      </button>
      <span className="text-sm whitespace-nowrap">{n === 1 ? t("change1") : t("changes", n)}</span>
      <span
        className="mono text-[11px] whitespace-nowrap"
        style={{ color: g.save === "failed" ? "var(--rust)" : "var(--cream-dim)" }}
      >
        {saveWords(g, t)}
      </span>
      <span className="h-7 w-px mx-1" style={{ background: "var(--edge)" }} aria-hidden />
      <button type="button" className="deck-btn h-9" disabled={!n} onClick={() => void w?.god?.save()}>
        <Icon name="check" size={15} />
        {t("save")}
      </button>
      <button type="button" className="deck-btn h-9" onClick={() => w?.god?.walk(true)}>
        <Icon name="walk" size={16} />
        {t("walk")}
      </button>
      <button
        type="button"
        className="deck-btn h-9"
        aria-pressed={n > 0}
        disabled={!n}
        onClick={() => w?.god?.openPublish()}
      >
        <Icon name="publish" size={16} />
        {t("publish")}
      </button>
    </div>
  );
}

function Compass({ g }: { g: GodState }) {
  const t = useW();
  const w = useWorld();
  // (north is −z: the needle points there, against the way the camera looks)
  const deg = (-(g.yaw + Math.PI / 2) * 180) / Math.PI;
  return (
    <div className="pointer-events-auto cabinet absolute top-3 right-3 hidden sm:flex items-center gap-3 pl-2 pr-2 py-1.5">
      <button
        type="button"
        className="h-11 w-11 rounded-full grid place-items-center"
        style={{ border: "1px solid var(--edge-2)", background: "var(--well)" }}
        title={t("north")}
        aria-label={t("north")}
        onClick={() => w?.god?.north()}
      >
        <svg viewBox="0 0 24 24" width="30" height="30" style={{ transform: `rotate(${deg}deg)` }} aria-hidden="true">
          <path d="M12 3 15 12H9z" fill="var(--rust)" />
          <path d="M12 21 9 12h6z" fill="var(--cream-dim)" />
        </svg>
      </button>
      <div className="leading-tight">
        <p className="lcd text-[19px]">{g.up} m</p>
        <p className="mono text-[9.5px] uppercase tracking-[0.1em]" style={{ color: "var(--cream-dim)" }}>
          {t("over")}
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <button
          type="button"
          className="deck-btn h-5 min-w-6 px-1 text-[12px]"
          aria-label={t("zoomIn")}
          onClick={() => w?.god?.zoom(1 / 1.25)}
        >
          +
        </button>
        <button
          type="button"
          className="deck-btn h-5 min-w-6 px-1 text-[12px]"
          aria-label={t("zoomOut")}
          onClick={() => w?.god?.zoom(1.25)}
        >
          −
        </button>
      </div>
      <button
        type="button"
        className="deck-btn h-11 w-11 px-0"
        aria-pressed={g.map}
        title={t("mapOpen")}
        aria-label={t("mapOpen")}
        onClick={() => w?.god?.toggleMap()}
      >
        <Icon name="globe" size={18} />
      </button>
    </div>
  );
}

function Tools({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  return (
    <nav className="pointer-events-auto cabinet absolute bottom-3 left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-2 py-1.5 flex items-center gap-1 overflow-x-auto scroll-thin">
      {GOD_TOOLS.map((k, i) => (
        <button
          key={k}
          type="button"
          className="deck-btn h-14 min-w-16 flex-col gap-0.5 px-2 shrink-0"
          aria-pressed={g.tool === k}
          style={READY.has(k) ? undefined : { opacity: 0.55 }}
          title={READY.has(k) ? undefined : `${TOOL_WORDS[k][pt ? 1 : 0]} · ${t("soon")}`}
          onClick={() => w?.god?.setTool(k)}
        >
          <span className="absolute top-1 right-1.5 text-[9px] opacity-60 hidden sm:block">
            {k === "bridges"
              ? "B"
              : k === "npcs"
                ? "N"
                : k === "animals"
                  ? "J"
                  : k === "lots"
                    ? "H"
                    : k === "depots"
                      ? "K"
                      : i + 1}
          </span>
          <Icon name={TOOL_ICONS[k]} size={18} />
          <span className="text-[11px]">{TOOL_WORDS[k][pt ? 1 : 0]}</span>
        </button>
      ))}
      <span className="h-10 w-px mx-1 shrink-0" style={{ background: "var(--edge)" }} aria-hidden />
      <button
        type="button"
        className="deck-btn h-14 min-w-14 flex-col gap-0.5 px-2 shrink-0"
        disabled={!g.undo}
        onClick={() => w?.god?.undo()}
      >
        <Icon name="undo" size={18} />
        <span className="text-[11px]">{t("undo")}</span>
      </button>
      <button
        type="button"
        className="deck-btn h-14 min-w-14 flex-col gap-0.5 px-2 shrink-0"
        disabled={!g.redo}
        onClick={() => w?.god?.redo()}
      >
        <Icon name="redo" size={18} />
        <span className="text-[11px]">{t("redo")}</span>
      </button>
      <span className="h-10 w-px mx-1 shrink-0" style={{ background: "var(--edge)" }} aria-hidden />
      <button
        type="button"
        className="deck-btn h-14 min-w-14 flex-col gap-0.5 px-2 shrink-0"
        onClick={() => w?.god?.leave()}
      >
        <span className="absolute top-1 right-1.5 text-[9px] opacity-60 hidden sm:block">0</span>
        <Icon name="leave" size={18} />
        <span className="text-[11px]">{t("leave")}</span>
      </button>
    </nav>
  );
}

/** The brush's own row over the tools (the mocks 02-land, 03-paint): what it does, how big, how
 *  strong; paint's swatches; what the draft does to what stands on the land. */
function ToolOptions({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const land = g.tool === "land";
  const size = land ? g.land.size : g.paint.size;
  const lim = land ? BRUSH.land : BRUSH.paint;
  const range = (v: number, min: number, max: number) =>
    ({ "--v": `${((v - min) / (max - min)) * 100}%` }) as React.CSSProperties;
  return (
    <div className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 flex items-center gap-4 overflow-x-auto scroll-thin">
      {land ? (
        <div className="seg shrink-0" role="radiogroup" aria-label={TOOL_WORDS.land[pt ? 1 : 0]}>
          {LAND_MODES.map((m) => (
            <button
              key={m}
              type="button"
              className="px-2.5"
              aria-pressed={g.land.mode === m}
              onClick={() => w?.god?.setLand({ mode: m })}
            >
              {MODE_WORDS[m][pt ? 1 : 0]}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex gap-1.5 shrink-0" role="radiogroup" aria-label={TOOL_WORDS.paint[pt ? 1 : 0]}>
          {PAINTS.map((p: Paint) => (
            <button
              key={p}
              type="button"
              className="flex flex-col items-center gap-1 px-1"
              aria-pressed={g.paint.surface === p}
              aria-label={SURFACE_WORDS[p][pt ? 1 : 0]}
              onClick={() => w?.god?.setPaint({ surface: p })}
            >
              <span
                className="w-9 h-6 rounded"
                style={{
                  background:
                    p === "generated"
                      ? "repeating-linear-gradient(135deg, var(--cream-dim) 0 4px, var(--panel-raised) 4px 8px)"
                      : `var(--swatch-${p})`,
                  outline: g.paint.surface === p ? "2px solid var(--amber)" : "1px solid var(--edge-2)",
                  outlineOffset: 1,
                }}
              />
              <span
                className="text-[10.5px]"
                style={{ color: g.paint.surface === p ? "var(--cream)" : "var(--cream-dim)" }}
              >
                {SURFACE_WORDS[p][pt ? 1 : 0]}
              </span>
            </button>
          ))}
        </div>
      )}
      <span className="h-8 w-px shrink-0" style={{ background: "var(--edge)" }} aria-hidden />
      <label className="flex items-center gap-2 shrink-0">
        <span className="mono text-[11px] uppercase tracking-[0.1em]" style={{ color: "var(--cream-dim)" }}>
          {t("size")}
        </span>
        <input
          type="range"
          className="slider w-28"
          min={lim.min}
          max={lim.max}
          value={size}
          style={range(size, lim.min, lim.max)}
          onChange={(e) =>
            land
              ? w?.god?.setLand({ size: Number(e.target.value) })
              : w?.god?.setPaint({ size: Number(e.target.value) })
          }
        />
        <span className="mono text-[12px] w-11">{size} m</span>
      </label>
      {land && (
        <label className="flex items-center gap-2 shrink-0">
          <span className="mono text-[11px] uppercase tracking-[0.1em]" style={{ color: "var(--cream-dim)" }}>
            {t("strength")}
          </span>
          <input
            type="range"
            className="slider w-28"
            min={BRUSH.strength.min}
            max={BRUSH.strength.max}
            value={g.land.strength}
            style={range(g.land.strength, BRUSH.strength.min, BRUSH.strength.max)}
            onChange={(e) => w?.god?.setLand({ strength: Number(e.target.value) })}
          />
          <span className="mono text-[12px] w-7">{g.land.strength}</span>
        </label>
      )}
      <span
        className="text-[12px] shrink-0 hidden xl:inline"
        style={{ color: g.issues.length ? "var(--amber)" : "var(--cream-dim)" }}
        title={g.issues.join("\n")}
      >
        {g.issues.length
          ? `! ${g.issues[0]}${g.issues.length > 1 ? ` (+${g.issues.length - 1})` : ""}`
          : land
            ? t("landHint")
            : t("paintHint")}
      </span>
    </div>
  );
}

const KIND_WORDS: Record<WayKind, [string, string]> = {
  road: ["Road", "Estrada"],
  street: ["Street", "Rua"],
  driveway: ["Driveway", "Acesso"],
  trail: ["Trail", "Trilha"],
  walk: ["Walk", "Calçada"],
};
const KINDS: WayKind[] = ["road", "street", "driveway", "trail", "walk"];

/** The roads tool's row (the mock 04-roads): what it does, a way's kind, width, pavements and
 *  lamps (a new one's, or the picked one's), and what it's doing. */
function RoadOptions({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const r = g.roads;
  const tool = () => w?.god?.roadsTool();
  const editing = r.mode === "edit" && !!r.sel;
  const W2 = (k: Word, v: Record<string, string | number>) =>
    Object.entries(v).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), W[k][pt ? 1 : 0] as string);
  const status = r.drawing
    ? [
        W2("drawing", { n: r.drawing.n, m: r.drawing.m }),
        r.drawing.joins ? W2("joins", { name: r.drawing.joins }) : "",
        r.drawing.blocked ? W2("notThere", { why: r.drawing.blocked }) : t("drawHint"),
      ]
        .filter(Boolean)
        .join(" · ")
    : r.mode === "draw"
      ? t("drawHint")
      : r.mode === "remove"
        ? t("removeHint")
        : r.sel?.locked
          ? W2("locked", { name: r.sel.name })
          : r.sel
            ? `${r.sel.name} · ${t("editHint")}`
            : t("editHint");
  const commitW = (e: React.SyntheticEvent<HTMLInputElement>) => {
    if (editing) tool()?.setOpts({ w: Number(e.currentTarget.value) });
  };
  return (
    <div className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 flex flex-col gap-1.5 max-w-[calc(100vw-24px)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="seg shrink-0" role="radiogroup" aria-label={TOOL_WORDS.roads[pt ? 1 : 0]}>
          {(["draw", "edit", "remove"] as const).map((m) => (
            <button
              key={m}
              type="button"
              className="px-2.5 whitespace-nowrap"
              aria-pressed={r.mode === m}
              onClick={() => w?.god?.setRoadMode(m)}
            >
              {t(m)}
            </button>
          ))}
        </div>
        <div className="flex gap-1 shrink-0">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className="chip"
              aria-pressed={r.kind === k}
              disabled={r.mode === "remove" || (editing && !!r.sel?.locked)}
              onClick={() => tool()?.setOpts({ kind: k })}
            >
              {KIND_WORDS[k][pt ? 1 : 0]}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 shrink-0">
          <span className="mono text-[11px] uppercase tracking-[0.1em]" style={{ color: "var(--cream-dim)" }}>
            {t("width")}
          </span>
          <input
            type="range"
            className="slider w-20"
            min={2}
            max={16}
            step={0.5}
            value={r.w}
            disabled={r.mode === "remove"}
            style={{ "--v": `${((r.w - 2) / 14) * 100}%` } as React.CSSProperties}
            onChange={(e) =>
              editing ? tool()?.preview(Number(e.target.value)) : tool()?.setOpts({ w: Number(e.target.value) })
            }
            onPointerUp={commitW}
            onKeyUp={commitW}
          />
          <span className="mono text-[12px] w-10">{r.w} m</span>
        </label>
        {(["pave", "lamps"] as const).map((k) => (
          <label key={k} className="flex items-center gap-2 shrink-0">
            <span className="mono text-[11px] uppercase tracking-[0.1em]" style={{ color: "var(--cream-dim)" }}>
              {t(k === "pave" ? "pavements" : "lamps")}
            </span>
            <button
              type="button"
              className="sw"
              aria-pressed={r[k]}
              aria-label={t(k === "pave" ? "pavements" : "lamps")}
              disabled={r.mode === "remove"}
              onClick={() => tool()?.setOpts({ [k]: !r[k] })}
            />
          </label>
        ))}
      </div>
      <p
        className="text-[12px] truncate"
        style={{ color: r.drawing?.blocked || r.sel?.locked ? "var(--amber)" : "var(--cream-dim)" }}
      >
        {status}
      </p>
    </div>
  );
}

const PICK_WORDS: Record<TreePick, [string, string]> = {
  pine: ["Pine", "Pinheiro"],
  birch: ["Birch", "Bétula"],
  bare: ["Bare", "Seca"],
  mix: ["A mix", "Mistura"],
};
/** The nature tool's row (the mock 05-nature): the forest brush, one tree, one rock. */
function NatureOptions({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const n = g.nature;
  const brush = n.mode === "plant" || n.mode === "clear" || n.mode === "generated";
  const modes = [
    ["plant", "plant"],
    ["clear", "clear"],
    ["generated", "asMade"],
    ["tree", "oneTree"],
    ["rock", "oneRock"],
  ] as const;
  const hint = brush ? t("natureHint") : n.mode === "tree" ? t("treeHint") : t("rockHint");
  return (
    <div className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 flex flex-col gap-1.5 max-w-[calc(100vw-24px)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="seg shrink-0" role="radiogroup" aria-label={TOOL_WORDS.nature[pt ? 1 : 0]}>
          {modes.map(([m, k]) => (
            <button
              key={m}
              type="button"
              className="px-2.5 whitespace-nowrap"
              aria-pressed={n.mode === m}
              onClick={() => w?.god?.setNature({ mode: m })}
            >
              {t(k)}
            </button>
          ))}
        </div>
        <div className="flex gap-1 shrink-0">
          {TREE_PICKS.map((p) => (
            <button
              key={p}
              type="button"
              className="chip"
              aria-pressed={n.pick === p}
              disabled={n.mode !== "plant" && n.mode !== "tree"}
              onClick={() => w?.god?.setNature({ pick: p })}
            >
              {PICK_WORDS[p][pt ? 1 : 0]}
            </button>
          ))}
        </div>
        {n.mode === "plant" && (
          <label className="flex items-center gap-2 shrink-0">
            <span className="mono text-[11px] uppercase tracking-[0.1em]" style={{ color: "var(--cream-dim)" }}>
              {t("thick")}
            </span>
            <input
              type="range"
              className="slider w-20"
              min={5}
              max={100}
              value={n.thick}
              style={{ "--v": `${((n.thick - 5) / 95) * 100}%` } as React.CSSProperties}
              onChange={(e) => w?.god?.setNature({ thick: Number(e.target.value) })}
            />
            <span className="mono text-[12px] w-9">{n.thick}%</span>
          </label>
        )}
        {brush && (
          <label className="flex items-center gap-2 shrink-0">
            <span className="mono text-[11px] uppercase tracking-[0.1em]" style={{ color: "var(--cream-dim)" }}>
              {t("size")}
            </span>
            <input
              type="range"
              className="slider w-20"
              min={4}
              max={64}
              value={n.size}
              style={{ "--v": `${((n.size - 4) / 60) * 100}%` } as React.CSSProperties}
              onChange={(e) => w?.god?.setNature({ size: Number(e.target.value) })}
            />
            <span className="mono text-[12px] w-10">{n.size} m</span>
          </label>
        )}
      </div>
      <p className="text-[12px] truncate" style={{ color: "var(--cream-dim)" }}>
        {hint}
      </p>
    </div>
  );
}

const THING_ICONS: Partial<Record<ThingKind, IconName>> = {
  "lamp-town": "pin",
  "lamp-cobra": "pin",
  "lamp-lone": "pin",
  bench: "sofa",
  bin: "bin",
  hydrant: "plus",
  newsbox: "board",
  postbox: "send",
  atm: "board",
  sign: "tag",
  fence: "wall",
  gwall: "wall",
  snowpole: "pin",
  boulder: "move",
  planter: "leaf",
  pole: "stairs",
  stop: "close",
  shelter: "home",
  streetsign: "tag",
  pk_rail: "desk",
  pk_rail_long: "desk",
  pk_wall: "wall",
  pk_wall_tall: "wall",
  pk_pole: "rotate",
  pk_pole_tall: "rotate",
};
const THING_WORDS: Partial<Record<ThingKind, string>> = {
  "lamp-town": "Poste da cidade",
  "lamp-cobra": "Poste de estrada",
  "lamp-lone": "Poste de trilha",
  bench: "Banco",
  bin: "Lixeira",
  hydrant: "Hidrante",
  newsbox: "Banca de jornal",
  postbox: "Caixa de correio",
  atm: "Caixa eletrônico",
  sign: "Placa",
  fence: "Cerca",
  gwall: "Muro",
  snowpole: "Estaca de neve",
  boulder: "Pedra",
  planter: "Floreira",
  pole: "Poste de luz",
  stop: "Placa de pare",
  shelter: "Abrigo de ônibus",
  streetsign: "Placa de rua",
  pk_rail: "Corrimão de grind",
  pk_rail_long: "Corrimão longo",
  pk_wall: "Muro de parkour",
  pk_wall_tall: "Muro alto de parkour",
  pk_pole: "Poste de giro",
  pk_pole_tall: "Poste alto de giro",
};
const thingName = (k: ThingKind, pt: boolean) => (pt ? (THING_WORDS[k] ?? catalogThing(k).name) : catalogThing(k).name);

/** The things tool's row: putting one down, or a fence along a line; what's going on. */
function ThingsOptions({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const o = g.things;
  const status = o.blocked
    ? W.notThere[pt ? 1 : 0].replace("{why}", o.blocked)
    : o.mode === "line"
      ? o.drawing
        ? `${W.drawing[pt ? 1 : 0].replace("{n}", String(o.drawing.n)).replace("{m}", String(o.drawing.m))} · ${t("lineHint")}`
        : t("lineHint")
      : t("thingsHint");
  return (
    <div className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 flex items-center gap-3 max-w-[calc(100vw-24px)] sm:max-w-[60vw]">
      <div className="seg shrink-0" role="radiogroup" aria-label={TOOL_WORDS.things[pt ? 1 : 0]}>
        {(["place", "line"] as const).map((m) => (
          <button
            key={m}
            type="button"
            className="px-2.5 whitespace-nowrap"
            aria-pressed={o.mode === m}
            onClick={() =>
              w?.god
                ?.thingsTool()
                ?.setKind(
                  m === "line"
                    ? o.kind === "gwall"
                      ? "gwall"
                      : "fence"
                    : o.kind === "fence" || o.kind === "gwall"
                      ? "bench"
                      : o.kind,
                )
            }
          >
            {t(m === "place" ? "place" : "aLine")}
          </button>
        ))}
      </div>
      <p className="text-[12px] truncate" style={{ color: o.blocked ? "var(--amber)" : "var(--cream-dim)" }}>
        {status}
      </p>
    </div>
  );
}

/** The select tool's row (the mock 08-select): what's picked — a thing, a building, a way — and
 *  what can be done to it (its properties: the panel, as its own tool's); what's anchored, why. */
function SelectOptions({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const god = () => w?.god;
  const sel =
    g.picked === "thing"
      ? g.things.sel && { name: thingName(g.things.sel.kind, pt), locked: g.things.sel.locked }
      : g.picked === "building"
        ? g.buildings.sel && {
            name: `${g.buildings.name} · ${buildingName(g.buildings.kind, pt)}`,
            locked: g.buildings.sel.locked,
          }
        : g.picked === "way"
          ? g.roads.sel && {
              name: `${g.roads.sel.name} · ${KIND_WORDS[g.roads.kind][pt ? 1 : 0]}`,
              locked: g.roads.sel.locked,
            }
          : g.picked === "vehicle"
            ? g.vehicles.sel && { name: vehicleName(g.vehicles.sel.kind, pt), locked: null }
            : null;
  const blocked = g.picked === "thing" ? g.things.blocked : g.picked === "building" ? g.buildings.blocked : null;
  const status = blocked
    ? W.notThere[pt ? 1 : 0].replace("{why}", blocked)
    : sel?.locked
      ? `${sel.locked}: ${t("stays")}`
      : sel
        ? t("selectPicked")
        : t("selectHint");
  return (
    <div className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 max-w-[calc(100vw-24px)] sm:max-w-[64vw]">
      {sel && (
        <>
          <span className="title text-[15px] truncate max-w-[220px]">{sel.name}</span>
          <div className="flex gap-1 shrink-0">
            {g.picked !== "way" && (
              <button type="button" className="chip" disabled={!!sel.locked} onClick={() => god()?.turnPicked()}>
                {t("turn")}
              </button>
            )}
            {g.picked === "way" && (
              <button type="button" className="chip" onClick={() => god()?.editWay()}>
                {t("edit")}
              </button>
            )}
            <button type="button" className="chip" disabled={!!sel.locked} onClick={() => god()?.removePicked()}>
              {t("remove")}
            </button>
          </div>
        </>
      )}
      <p
        className="text-[12px] truncate"
        style={{ color: blocked || sel?.locked ? "var(--amber)" : "var(--cream-dim)" }}
      >
        {status}
      </p>
    </div>
  );
}

// ── the bridges (docs/plan/109-bridges.md) ──
const BRIDGE_STYLE_LIST = ["steel", "timber", "concrete", "stone"] as const;
const BRIDGE_RAIL_LIST = ["truss", "railing", "parapet", "none"] as const;
/** The colours a bridge may be painted: its style's own, then the rest (steel greys, a rust red, a bridge green, a
 *  blue, the timbers, concrete, stones). */
const BRIDGE_COLOURS = [
  0x56606a, 0x8e3b2f, 0x3f5e4a, 0x3d5a7a, 0x5a4636, 0x7a5c3e, 0x9aa0a6, 0xc9c3b6, 0x8a8174, 0x6d5f52,
] as const;
const hex6 = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
// (plan 156) the Depots tool: the way the next one faces and its name; the picked one turned, renamed, taken away
const DEPOT_WORDS: Record<string, [string, string]> = {
  hint: [
    "A depot is a kit: shed, yard, fleet, the dispatcher's window · click the land to put one down · drag one to move it · R turns it · Delete takes the picked one away",
    "Um depósito é um kit: galpão, pátio, frota, a janela do atendente · clique no chão para pôr um · arraste para mover · R gira · Delete remove o escolhido",
  ],
  faces: ["Door to the", "Porta para o"],
  n: ["north", "norte"],
  e: ["east", "leste"],
  s: ["south", "sul"],
  w: ["west", "oeste"],
  turn: ["Turn (R)", "Girar (R)"],
  name: ["Name", "Nome"],
  rename: ["Name it", "Renomear"],
  remove: ["Take it away", "Remover"],
  town: ["The town's depot: moved, never taken away", "O depósito da cidade: move, nunca sai"],
  notThere: ["Not there: {why}", "Aí não: {why}"],
};
function DepotOptions({ g }: { g: GodState }) {
  const pt = useLang() === "pt";
  const w = useWorld();
  const o = g.depots;
  const L = (k: string) => DEPOT_WORDS[k][pt ? 1 : 0];
  const set = (p: Partial<GodState["depots"]>) =>
    hud.set((s) => ({ god: { ...s.god, depots: { ...s.god.depots, ...p } } }));
  const depot = o.sel ? w?.G?.DEPOTS.find((k) => k.key === o.sel) : null;
  const tool = (
    w?.god as unknown as {
      depotsTool?: () => { turn(): void; rename(n: string): void; removePicked(): void } | null;
    }
  )?.depotsTool?.();
  return (
    <div
      className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 flex flex-col gap-1.5 max-w-[calc(100vw-24px)]"
      data-testid="god-depots"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
        <span className="mono text-xs opacity-70">
          {L("faces")} {L(o.face)}
        </span>
        <button type="button" className="chip" data-testid="god-depot-turn" onClick={() => tool?.turn()}>
          {L("turn")}
        </button>
        <input
          className="field !w-40 !py-1"
          placeholder={L("name")}
          value={o.name}
          maxLength={40}
          onChange={(e) => set({ name: e.target.value })}
        />
        {depot && (
          <>
            <button type="button" className="chip" onClick={() => tool?.rename(o.name)}>
              ✓ {L("rename")}
            </button>
            {depot.key === "depot" ? (
              <span className="text-xs opacity-70">{L("town")}</span>
            ) : (
              <button type="button" className="chip" onClick={() => tool?.removePicked()}>
                {L("remove")}
              </button>
            )}
          </>
        )}
      </div>
      <div className="text-xs opacity-70">{o.why && !depot ? L("notThere").replace("{why}", o.why) : L("hint")}</div>
    </div>
  );
}
// (plan 130) the home lots tool: the next lot's size, its name and neighbourhood; the picked one sized, renamed, taken
// away; who has it (claims are the structure's: a claimed lot stays where it is)
const LOT_WORDS: Record<string, [string, string]> = {
  hint: [
    "Click the land to lay a lot · drag one to move it · Delete takes the picked one away",
    "Clique no chão para pôr um terreno · arraste para mover · Delete remove o escolhido",
  ],
  size: ["Size (m)", "Tamanho (m)"],
  name: ["Name", "Nome"],
  area: ["Neighbourhood", "Bairro"],
  resize: ["Size it", "Redimensionar"],
  remove: ["Take it away", "Remover"],
  claimed: ["{who}'s — free it before moving it", "De {who} — libere antes de mover"],
  free: ["Free", "Livre"],
  notThere: ["Not there: {why}", "Aí não: {why}"],
  sign: ["Place sign", "Pôr a placa"],
  signing: [
    "Click where its sign goes (on the lot or within 3 m of it) · Esc stops",
    "Clique onde a placa vai (no terreno ou até 3 m dele) · Esc para",
  ],
  signBack: ["Sign to its corner", "Placa no canto"],
  freeIt: ["Free it", "Liberar"],
  freeAsk: [
    "Free {name}? {who} loses it, and everything built on it goes with it.",
    "Liberar o {name}? {who} perde o terreno, e tudo construído nele vai junto.",
  ],
  freeYes: ["Yes, free it", "Sim, liberar"],
  notNow: ["Not now", "Agora não"],
};
function LotOptions({ g }: { g: GodState }) {
  const pt = useLang() === "pt";
  const w = useWorld();
  const [freeing, setFreeing] = useState<string | null>(null);
  const o = g.lots;
  const L = (k: string) => LOT_WORDS[k][pt ? 1 : 0];
  const set = (p: Partial<GodState["lots"]>) => hud.set((s) => ({ god: { ...s.god, lots: { ...s.god.lots, ...p } } }));
  const lot = o.sel ? w?.G?.HOME_LOTS.find((l) => l.key === o.sel) : null;
  const claim =
    lot && w?.structure ? w.structure.floors.find((f) => f.space === `home:${lot.key}` && f.claim)?.claim : null;
  const tool = (
    w?.god as unknown as {
      lotsTool?: () => { resizePicked(): void; removePicked(): void; set(k: string, c: object): void } | null;
    }
  )?.lotsTool?.();
  return (
    <div
      className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 flex flex-col gap-1.5 max-w-[calc(100vw-24px)]"
      data-testid="god-lots"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
        <span className="mono text-xs opacity-70">{L("size")}</span>
        <input
          className="field !w-16 !py-1"
          type="number"
          min={12}
          max={48}
          value={o.w}
          onChange={(e) => set({ w: Number(e.target.value) || 22 })}
        />
        <span>×</span>
        <input
          className="field !w-16 !py-1"
          type="number"
          min={12}
          max={48}
          value={o.d}
          onChange={(e) => set({ d: Number(e.target.value) || 28 })}
        />
        <input
          className="field !w-32 !py-1"
          placeholder={L("name")}
          value={o.name}
          maxLength={40}
          onChange={(e) => set({ name: e.target.value })}
        />
        <input
          className="field !w-36 !py-1"
          placeholder={L("area")}
          value={o.area}
          maxLength={40}
          onChange={(e) => set({ area: e.target.value })}
        />
        {lot && (
          <>
            <button type="button" className="chip" onClick={() => tool?.resizePicked()}>
              {L("resize")}
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => tool?.set(lot.key, { name: o.name.trim() || lot.name, area: o.area.trim() || undefined })}
            >
              ✓ {L("name")}
            </button>
            <button
              type="button"
              className="chip"
              aria-pressed={!!o.signing}
              data-testid="god-lot-sign"
              onClick={() => set({ signing: !o.signing })}
            >
              {L("sign")}
            </button>
            {lot.sign && (
              <button type="button" className="chip" onClick={() => tool?.set(lot.key, { sign: undefined })}>
                {L("signBack")}
              </button>
            )}
            {claim && (
              <button
                type="button"
                className="chip"
                style={{ color: "var(--bad)" }}
                data-testid="god-lot-free"
                onClick={() => setFreeing(lot.key)}
              >
                {L("freeIt")}
              </button>
            )}
            <button type="button" className="chip" onClick={() => tool?.removePicked()}>
              {L("remove")}
            </button>
          </>
        )}
      </div>
      {lot && claim && freeing === lot.key && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{L("freeAsk").replace("{name}", lot.name).replace("{who}", claim.ownerName)}</span>
          <button
            type="button"
            className="chip"
            style={{ color: "var(--bad)" }}
            data-testid="god-lot-free-yes"
            onClick={() => {
              (w?.send as ((t: string, m: unknown) => void) | undefined)?.("lot:free", { key: lot.key });
              setFreeing(null);
            }}
          >
            {L("freeYes")}
          </button>
          <button type="button" className="chip" onClick={() => setFreeing(null)}>
            {L("notNow")}
          </button>
        </div>
      )}
      <p className="text-xs opacity-80">
        {lot && o.signing
          ? L("signing")
          : lot
            ? `${lot.name}${lot.area ? ` · ${lot.area}` : ""} · ${lot.x1 - lot.x0} × ${lot.z1 - lot.z0} m · ${claim ? L("claimed").replace("{who}", claim.ownerName.split(" ")[0]) : L("free")}`
            : o.why
              ? L("notThere").replace("{why}", o.why)
              : L("hint")}
      </p>
    </div>
  );
}
function BridgeOptions({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const o = g.bridges;
  const status = o.drawing
    ? o.drawing.blocked
      ? W.notThere[pt ? 1 : 0].replace("{why}", o.drawing.blocked)
      : W.bridgeEnd[pt ? 1 : 0].replace("{name}", o.drawing.name).replace("{n}", String(o.drawing.m))
    : o.mode === "add"
      ? t("bridgeAddHint")
      : o.mode === "edit"
        ? t("bridgeEditHint")
        : t("bridgeRemoveHint");
  return (
    <div className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 flex flex-col gap-1.5 max-w-[calc(100vw-24px)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="seg shrink-0" role="radiogroup" aria-label={TOOL_WORDS.bridges[pt ? 1 : 0]}>
          {(["add", "edit", "remove"] as const).map((m) => (
            <button
              key={m}
              type="button"
              className="px-2.5 whitespace-nowrap"
              aria-pressed={o.mode === m}
              onClick={() => w?.god?.setBridgeMode(m)}
            >
              {t(m === "add" ? "bridgeAdd" : m === "edit" ? "bridgeEdit" : "bridgeRemove")}
            </button>
          ))}
        </div>
        {o.mode === "add" && (
          <div className="flex gap-1 shrink-0" role="radiogroup" aria-label={t("bridgeNext")}>
            {BRIDGE_STYLE_LIST.map((k) => (
              <button
                key={k}
                type="button"
                className="chip"
                aria-pressed={o.style === k}
                onClick={() => hud.set((s) => ({ god: { ...s.god, bridges: { ...s.god.bridges, style: k } } }))}
              >
                {t(`style_${k}`)}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="text-[12px] truncate" style={{ color: o.drawing?.blocked ? "var(--amber)" : "var(--cream-dim)" }}>
        {status}
      </p>
    </div>
  );
}
function BridgesPanel({ g }: { g: GodState }) {
  const t = useW();
  const w = useWorld();
  const sel = g.bridges.sel;
  if (!sel) return null;
  const tool = () => w?.god?.bridgesTool();
  const row = (label: string, body: React.ReactNode) => (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0" style={{ color: "var(--cream-dim)" }}>
        {label}
      </span>
      {body}
    </div>
  );
  return (
    <aside className="pointer-events-auto cabinet absolute top-[92px] right-3 w-72 max-h-[calc(100vh-200px)] overflow-y-auto scroll-thin p-3 hidden sm:block">
      <div className="flex items-baseline justify-between">
        <h3 className="title text-[18px]">{t("bridgeT")}</h3>
        <span className="mono text-[10.5px]" style={{ color: "var(--cream-dim)" }}>
          {t("bridgeLong", sel.m)}
        </span>
      </div>
      <div className="zigzag w-24 mt-1.5" aria-hidden />
      <p className="grp mt-2">
        {sel.name}
        {sel.made ? ` · ${t("bridgeTown")}` : ""}
      </p>
      <div className="grid grid-cols-2 gap-1.5 mt-2.5" role="radiogroup" aria-label={t("bridgeStyle")}>
        {BRIDGE_STYLE_LIST.map((k) => (
          <button
            key={k}
            type="button"
            className="deck-btn h-12 flex-col gap-1 px-1"
            aria-pressed={sel.style === k}
            onClick={() => sel.style !== k && tool()?.setOpts({ style: k })}
          >
            <Icon name="bridge" size={16} />
            <span className="text-[10.5px] leading-tight text-center">{t(`style_${k}`)}</span>
          </button>
        ))}
      </div>
      <div className="space-y-2.5 mt-3 text-[12.5px]">
        {row(
          t("bridgeColour"),
          <div className="flex flex-wrap gap-1.5">
            {BRIDGE_COLOURS.map((c) => (
              <button
                key={c}
                type="button"
                className="w-6 h-6 rounded"
                aria-label={`${t("bridgeColour")} ${hex6(c)}`}
                aria-pressed={sel.colour === c}
                style={{
                  background: hex6(c),
                  outline: sel.colour === c ? "2px solid var(--amber)" : "1px solid var(--edge-2)",
                  outlineOffset: 1,
                }}
                onClick={() => sel.colour !== c && tool()?.setOpts({ colour: c })}
              />
            ))}
          </div>,
        )}
        {row(
          t("bridgeSides"),
          <div className="grid grid-cols-2 gap-1 flex-1">
            {BRIDGE_RAIL_LIST.map((k) => (
              <button
                key={k}
                type="button"
                className="chip justify-center"
                aria-pressed={sel.rails === k}
                onClick={() => sel.rails !== k && tool()?.setOpts({ rails: k })}
              >
                {t(`rails_${k}`)}
              </button>
            ))}
          </div>,
        )}
        {row(
          t("bridgePiers"),
          <button
            type="button"
            className="sw"
            aria-pressed={sel.piers}
            aria-label={t("bridgePiers")}
            onClick={() => tool()?.setOpts({ piers: !sel.piers })}
          />,
        )}
        <button type="button" className="ghost-btn w-full" onClick={() => tool()?.removePicked()}>
          {t("takeAway")}
        </button>
      </div>
    </aside>
  );
}

// ── the vehicles (docs/plan/102-god-mode-vehicles.md) ──
const VEHICLE_KINDS = (Object.keys(SPECS) as CarKind[]).filter((k) => k !== "estate");
const ROAD_CARS = new Set<string>(["sedan", "estate", "hatch", "van", "offroad", "pickup"]);
const PAINTS2 = [...CAR_COLOURS, 0x16181b, 0xf2f2ee, 0xe2b42a, 0x2266cc, 0x9a2b2b];
const vehicleName = (k: string, pt: boolean) => {
  const w = W[`kind_${k}` as Word] as readonly [string, string] | undefined;
  return w ? w[pt ? 1 : 0] : k;
};
const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

/** The Vehicles tool's row: what's in the way of the one held, else how it's used. */
function VehiclesOptions({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const o = g.vehicles;
  return (
    <div className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 flex items-center gap-3 max-w-[calc(100vw-24px)] sm:max-w-[60vw]">
      <span className="title text-[15px] shrink-0">{vehicleName(o.kind, pt)}</span>
      <p className="text-[12px] truncate" style={{ color: o.blocked ? "var(--amber)" : "var(--cream-dim)" }}>
        {o.blocked ? W.notThere[pt ? 1 : 0].replace("{why}", o.blocked) : t("vehiclesHint")}
      </p>
    </div>
  );
}

/** The vehicles' panel: with the Vehicles tool, every kind (its picture), its models, colours and role, to place; with
 *  one picked (Select's), its own — and "send home" for one of the town's left away. A player's own: moved only. */
/** (plan 121) The NPCs tool's panel: where (the land, or an inside), the cast to pick from, the one held; the picked
 *  one's — what they do, their circle or route, their home, off the map. */
/** (plan 143) a driver's hours, whole */
const HOURS = Array.from({ length: 24 }, (_, h) => h);
function NpcsPanel({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const o = g.npcs;
  const tool = () => w?.god?.npcsTool();
  const draft = w?.god?.draftNow() ?? { rev: 0 };
  const placed = new Map(placesOf(draft).map((p) => [p.key, p]));
  // (the insides there are: the structure's, once a frame's worth — cheap, a few dozen floors)
  const floors = w?.god?.npcsTool()?.floors() ?? [];
  const row = (k: string | null) => (k ? o.cast?.find((r) => r.key === k) : undefined);
  const name = (k: string | null) => {
    const r = row(k);
    return r?.name || r?.role || k || "";
  };
  const sel = o.sel ? placed.get(o.sel) : undefined;
  const q = o.q.trim().toLowerCase();
  const list = (o.cast ?? []).filter((r) => !q || `${r.name} ${r.role} ${r.key}`.toLowerCase().includes(q));
  const type: string = sel?.type ?? (row(o.sel)?.town ? "stand" : (row(o.sel)?.type ?? "stand"));
  return (
    <aside
      className="pointer-events-auto cabinet absolute top-[92px] right-3 w-72 max-h-[calc(100vh-280px)] overflow-y-auto scroll-thin p-3 hidden sm:block"
      data-god-npcs-panel
    >
      <div className="flex items-baseline justify-between">
        <h3 className="title text-[18px]">{sel ? name(o.sel) : TOOL_WORDS.npcs[pt ? 1 : 0]}</h3>
        {!sel && o.cast && (
          <span className="mono text-[10.5px]" style={{ color: "var(--cream-dim)" }}>
            {placed.size}/{o.cast.length}
          </span>
        )}
      </div>
      <div className="zigzag w-24 mt-1.5" aria-hidden />
      <label className="block mt-2.5">
        <span className="grp">{t("npcWhere")}</span>
        <select
          className="field py-1 mt-1 text-sm"
          value={o.floor?.level ?? ""}
          onChange={(e) => w?.god?.showFloor(e.target.value === "" ? null : Number(e.target.value))}
          data-god-npc-floor
        >
          <option value="">{t("npcOutdoors")}</option>
          {floors.map((f) => (
            <option key={f.level} value={f.level}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      {o.held && (
        <p className="text-[12px] mt-2.5" style={{ color: o.blocked ? "var(--alert)" : "var(--amber)" }}>
          {o.blocked ?? t("npcHeld", name(o.held))}
        </p>
      )}
      {!sel && !o.held && (
        <>
          <input
            className="field py-1.5 mt-2.5 text-sm"
            type="search"
            placeholder={t("npcSearch")}
            value={o.q}
            onChange={(e) => hud.set((s) => ({ god: { ...s.god, npcs: { ...s.god.npcs, q: e.target.value } } }))}
          />
          {!o.cast && <p className="text-[12px] mt-2">{o.failed ? t("npcCastFailed") : t("npcLoading")}</p>}
          <ul className="mt-2 space-y-1">
            {list.map((r) => {
              const p = placed.get(r.key);
              return (
                <li key={r.key}>
                  <button
                    type="button"
                    className="deck-btn w-full justify-between h-auto py-1.5 px-2 text-left"
                    data-god-npc={r.key}
                    onClick={() => {
                      if (p) {
                        tool()?.pick(r.key);
                        w?.god?.showFloor(p.level === 0 ? null : p.level);
                        w?.god?.lookAt(p.x, p.z);
                      } else tool()?.hold(r.key);
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[13px]">{r.name || r.role}</span>
                      {r.name && r.role && (
                        <span className="block truncate text-[10.5px]" style={{ color: "var(--cream-dim)" }}>
                          {r.role}
                        </span>
                      )}
                    </span>
                    <span
                      className="mono text-[9.5px] uppercase shrink-0"
                      style={{ color: p ? "var(--vfd)" : "var(--muted)" }}
                    >
                      {p ? t("npcPlaced") : r.town ? t("npcTown") : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {sel && (
        <div className="space-y-3 mt-3">
          <div>
            <p className="grp">{t("npcType")}</p>
            <div className="flex flex-wrap gap-1 mt-1">
              {PLACED_TYPES.map((k) => (
                <button
                  key={k}
                  type="button"
                  className="chip"
                  aria-pressed={type === k}
                  onClick={() => tool()?.setType(k)}
                  data-god-npc-type={k}
                >
                  {t(`npc_${k}` as Word)}
                </button>
              ))}
            </div>
            {row(o.sel)?.town && (
              <p className="text-[11px] mt-1" style={{ color: "var(--cream-dim)" }}>
                {t("npcTownType")}
              </p>
            )}
            {sel.type && !row(o.sel)?.town && (
              <button type="button" className="ghost-btn mt-1" onClick={() => tool()?.setType("")}>
                {t("npcCastType")}
              </button>
            )}
          </div>
          {type === "sit" && (
            <p className="text-[11.5px]" style={{ color: "var(--cream-dim)" }}>
              {t("npcSitHint")}
            </p>
          )}
          {type === "wander" && (
            <label className="block text-[12px]">
              {t("npcRadius", sel.r ?? 6)}
              <input
                type="range"
                className="slider w-full mt-1"
                min={PLACE_LIMITS.r[0]}
                max={PLACE_LIMITS.r[1]}
                value={sel.r ?? 6}
                onChange={(e) => tool()?.setPicked({ r: Number(e.target.value) })}
                data-god-npc-radius
              />
            </label>
          )}
          {type === "route" && (
            <div className="space-y-1.5">
              <p className="text-[12px]">{t("npcStops", sel.route?.length ?? 0)}</p>
              {o.step === "route" ? (
                <>
                  <p className="text-[11.5px]" style={{ color: "var(--amber)" }}>
                    {t("npcRouteOn")}
                  </p>
                  <button type="button" className="deck-btn lit w-full" onClick={() => tool()?.setStep("")}>
                    {t("npcDone")}
                  </button>
                </>
              ) : (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    className="deck-btn flex-1"
                    onClick={() => tool()?.setStep("route")}
                    data-god-npc-route
                  >
                    {t("npcRoute")}
                  </button>
                  {!!sel.route?.length && (
                    <button type="button" className="deck-btn" onClick={() => tool()?.setPicked({ route: undefined })}>
                      {t("npcClear")}
                    </button>
                  )}
                </div>
              )}
              <div className="seg">
                <button type="button" aria-pressed={!!sel.loop} onClick={() => tool()?.setPicked({ loop: true })}>
                  {t("npcLoop")}
                </button>
                <button type="button" aria-pressed={!sel.loop} onClick={() => tool()?.setPicked({ loop: undefined })}>
                  {t("npcBack")}
                </button>
              </div>
              <label className="block text-[12px]">
                {t("npcPause", sel.pause ?? 4)}
                <input
                  type="range"
                  className="slider w-full mt-1"
                  min={PLACE_LIMITS.pause[0]}
                  max={60}
                  value={sel.pause ?? 4}
                  onChange={(e) => tool()?.setPicked({ pause: Number(e.target.value) })}
                />
              </label>
            </div>
          )}
          {(type === "drive" || type === "bus") && (
            <div className="space-y-2" data-god-npc-driver>
              <div>
                <p className="grp">{t("npcCar")}</p>
                <p className="text-[12px] mt-1" data-god-npc-car={sel.car ?? ""}>
                  {sel.car ?? t("npcNoCar")}
                </p>
                {o.step === "car" ? (
                  <p className="text-[11.5px] mt-1" style={{ color: "var(--amber)" }}>
                    {t("npcCarOn")}
                  </p>
                ) : (
                  <button
                    type="button"
                    className="deck-btn w-full mt-1"
                    onClick={() => tool()?.setStep("car")}
                    data-god-npc-pick-car
                  >
                    {t("npcPickCar")}
                  </button>
                )}
              </div>
              {type === "drive" && (
                <div>
                  <p className="grp">{t("npcRoads")}</p>
                  <div className="seg mt-1">
                    <button
                      type="button"
                      aria-pressed={!sel.roads?.length}
                      onClick={() => tool()?.setPicked({ roads: undefined })}
                      data-god-npc-all-roads
                    >
                      {t("npcAllRoads")}
                    </button>
                    <button
                      type="button"
                      aria-pressed={!!sel.roads?.length || o.step === "roads"}
                      onClick={() => tool()?.setStep("roads")}
                      data-god-npc-pick-roads
                    >
                      {sel.roads?.length ? t("npcTheirRoads", sel.roads.length) : t("npcPickRoads")}
                    </button>
                  </div>
                  {o.step === "roads" && (
                    <>
                      <p className="text-[11.5px] mt-1" style={{ color: "var(--amber)" }}>
                        {t("npcRoadsOn")}
                      </p>
                      <button type="button" className="deck-btn lit w-full mt-1" onClick={() => tool()?.setStep("")}>
                        {t("npcDone")}
                      </button>
                    </>
                  )}
                </div>
              )}
              {type === "bus" && (
                <div className="space-y-1.5">
                  <p className="text-[12px]">{t("npcBusStops", sel.stops?.length ?? 0)}</p>
                  {o.step === "stops" ? (
                    <>
                      <p className="text-[11.5px]" style={{ color: "var(--amber)" }}>
                        {t("npcStopsOn")}
                      </p>
                      <button type="button" className="deck-btn lit w-full" onClick={() => tool()?.setStep("")}>
                        {t("npcDone")}
                      </button>
                    </>
                  ) : (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        className="deck-btn flex-1"
                        onClick={() => tool()?.setStep("stops")}
                        data-god-npc-stops
                      >
                        {t("npcDrawStops")}
                      </button>
                      {!!sel.stops?.length && (
                        <button
                          type="button"
                          className="deck-btn"
                          onClick={() => tool()?.setPicked({ stops: undefined })}
                        >
                          {t("npcClear")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
              <div>
                <p className="grp">{t("npcHours")}</p>
                <div className="seg mt-1">
                  <button
                    type="button"
                    aria-pressed={sel.homeAt === undefined}
                    onClick={() => tool()?.setPicked({ homeAt: undefined, outAt: undefined })}
                    data-god-npc-always
                  >
                    {t("npcAlways")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={sel.homeAt !== undefined}
                    onClick={() => sel.homeAt === undefined && tool()?.setPicked({ homeAt: 22, outAt: 7 })}
                    data-god-npc-hours
                  >
                    {t("npcSetHours")}
                  </button>
                </div>
                {sel.homeAt !== undefined && (
                  <div className="flex gap-2 mt-1.5 text-[12px]">
                    <label className="flex-1">
                      {t("npcOutAt")}
                      <select
                        className="w-full mt-0.5"
                        value={sel.outAt ?? 7}
                        onChange={(e) => tool()?.setPicked({ outAt: Number(e.target.value) })}
                        data-god-npc-out-at
                      >
                        {HOURS.map((h) => (
                          <option key={h} value={h} disabled={h === sel.homeAt}>
                            {`${String(h).padStart(2, "0")}:00`}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex-1">
                      {t("npcHomeAt")}
                      <select
                        className="w-full mt-0.5"
                        value={sel.homeAt}
                        onChange={(e) => tool()?.setPicked({ homeAt: Number(e.target.value) })}
                        data-god-npc-home-at
                      >
                        {HOURS.map((h) => (
                          <option key={h} value={h} disabled={h === sel.outAt}>
                            {`${String(h).padStart(2, "0")}:00`}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}
          <div>
            <p className="grp">{t("npcHome")}</p>
            <p className="text-[12px] mt-1" data-god-npc-home={sel.home ?? ""}>
              {sel.home ?? t("npcNoHome")}
            </p>
            {o.step === "home" ? (
              <p className="text-[11.5px] mt-1" style={{ color: "var(--amber)" }}>
                {t("npcHomeOn")}
              </p>
            ) : (
              <div className="flex gap-1.5 mt-1">
                <button
                  type="button"
                  className="deck-btn flex-1"
                  onClick={() => tool()?.setStep("home")}
                  data-god-npc-pick-home
                >
                  {t("npcPickHome")}
                </button>
                {sel.home && (
                  <button type="button" className="deck-btn" onClick={() => tool()?.setPicked({ home: undefined })}>
                    {t("npcClear")}
                  </button>
                )}
              </div>
            )}
          </div>
          <div>
            <p className="grp">{t("npcWork")}</p>
            <p className="text-[12px] mt-1" data-god-npc-work={sel.work?.building ?? ""}>
              {sel.work
                ? t("npcWorkAt")
                    .replace("{job}", t(`job_${sel.work.job}` as never))
                    .replace("{work}", sel.work.building)
                : t("npcNoWork")}
            </p>
            {sel.work && (
              <div className="space-y-1.5 mt-1">
                <label className="block text-[12px]">
                  {t("npcJob")}
                  <select
                    className="w-full mt-0.5"
                    value={sel.work.job}
                    onChange={(e) => {
                      const job = e.target.value as Job;
                      tool()?.setWorkField({ job, spot: JOB_SPOTS[job][0] });
                    }}
                    data-god-npc-job
                  >
                    {JOBS.map((j) => (
                      <option key={j} value={j}>
                        {t(`job_${j}` as never)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[12px]">
                  {t("npcSpot")}
                  <select
                    className="w-full mt-0.5"
                    value={sel.work.spot}
                    onChange={(e) => tool()?.setWorkField({ spot: e.target.value as SpotKind })}
                  >
                    {JOB_SPOTS[sel.work.job].map((k) => (
                      <option key={k} value={k}>
                        {t(`spot_${k}` as never)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center gap-1.5 text-[12px]">
                  <span className="flex-1">{t("npcWorkFacing")}</span>
                  <button
                    type="button"
                    className="deck-btn"
                    aria-label={t("npcWorkTurnL")}
                    onClick={() => tool()?.turnWork(-45)}
                    data-god-npc-work-turn="-45"
                  >
                    ⟲
                  </button>
                  <button
                    type="button"
                    className="deck-btn"
                    aria-label={t("npcWorkTurnR")}
                    onClick={() => tool()?.turnWork(45)}
                    data-god-npc-work-turn="45"
                  >
                    ⟳
                  </button>
                </div>
                <label className="block text-[12px]">
                  {t("npcShift").replace("{from}", String(sel.work.from)).replace("{to}", String(sel.work.to))}
                  <div className="flex gap-1.5 mt-0.5">
                    <input
                      type="range"
                      className="slider flex-1"
                      min={0}
                      max={23.5}
                      step={0.5}
                      value={sel.work.from}
                      onChange={(e) => tool()?.setWorkField({ from: Number(e.target.value) })}
                      data-god-npc-from
                    />
                    <input
                      type="range"
                      className="slider flex-1"
                      min={0.5}
                      max={24}
                      step={0.5}
                      value={sel.work.to}
                      onChange={(e) => tool()?.setWorkField({ to: Number(e.target.value) })}
                      data-god-npc-to
                    />
                  </div>
                </label>
              </div>
            )}
            {o.step === "work" ? (
              <p className="text-[11.5px] mt-1" style={{ color: "var(--amber)" }}>
                {t("npcWorkOn")}
              </p>
            ) : (
              <div className="flex gap-1.5 mt-1">
                <button
                  type="button"
                  className="deck-btn flex-1"
                  onClick={() => tool()?.setStep("work")}
                  data-god-npc-pick-work
                >
                  {t("npcPickWork")}
                </button>
                {sel.work && (
                  <button type="button" className="deck-btn" onClick={() => tool()?.setPicked({ work: undefined })}>
                    {t("npcClear")}
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              className="deck-btn danger flex-1"
              onClick={() => tool()?.removePicked()}
              data-god-npc-off
            >
              {t("npcOff")}
            </button>
            <a
              className="deck-btn"
              href={`/admin/npcs?key=${encodeURIComponent(o.sel ?? "")}`}
              target="_blank"
              rel="noopener"
            >
              {t("npcOnPage")}
            </a>
          </div>
        </div>
      )}
    </aside>
  );
}

function VehiclesPanel({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const o = g.vehicles;
  const sel = g.tool === "select" ? o.sel : null;
  const tool = () => w?.god?.vehiclesTool();
  const kind = (sel?.kind ?? o.kind) as CarKind;
  const cur = sel ?? o;
  const [plate, setPlate] = useState(sel?.plate ?? "");
  useEffect(() => setPlate(sel?.plate ?? ""), [sel?.plate]);
  const set = (p: {
    variant?: string;
    colour?: number;
    colour2?: number | null;
    role?: GodState["vehicles"]["role"];
  }) => {
    if (sel) tool()?.setPicked(p);
    else hud.set((s) => ({ god: { ...s.god, vehicles: { ...s.god.vehicles, ...p } } }));
  };
  const pickKind = (k: CarKind) => {
    const v = variantsOf(k)[0] ?? k;
    hud.set((s) => ({
      god: {
        ...s.god,
        vehicles: {
          ...s.god.vehicles,
          kind: k,
          variant: v,
          colour2: null,
          role: ROAD_CARS.has(k) ? s.god.vehicles.role : "",
        },
      },
    }));
  };
  const locked = !!sel?.owned;
  const road = ROAD_CARS.has(kind);
  return (
    <aside className="pointer-events-auto cabinet absolute top-[92px] right-3 w-64 max-h-[calc(100vh-200px)] overflow-y-auto scroll-thin p-3 hidden sm:block">
      <div className="flex items-baseline justify-between">
        <h3 className="title text-[18px]">{sel ? vehicleName(kind, pt) : TOOL_WORDS.vehicles[pt ? 1 : 0]}</h3>
        {!sel && (
          <span className="mono text-[10.5px]" style={{ color: "var(--cream-dim)" }}>
            {t("kinds", VEHICLE_KINDS.length)}
          </span>
        )}
      </div>
      <div className="zigzag w-24 mt-1.5" aria-hidden />
      {!sel && (
        <div className="grid grid-cols-3 gap-1.5 mt-2.5" role="radiogroup" aria-label={TOOL_WORDS.vehicles[pt ? 1 : 0]}>
          {VEHICLE_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className="deck-btn h-16 flex-col gap-0.5 px-1"
              aria-pressed={o.kind === k}
              data-god-vehicle={k}
              onClick={() => pickKind(k)}
            >
              <span className="grid place-items-center h-8 w-full">
                <ItemThumb kind="car" props={{ model: k, variant: nearestColour(o.colour) }} />
              </span>
              <span className="text-[10px] leading-tight text-center">{vehicleName(k, pt)}</span>
            </button>
          ))}
        </div>
      )}
      {sel && (
        <p className="text-[12px] mt-2" style={{ color: locked ? "var(--amber)" : "var(--cream-dim)" }}>
          {locked ? t("ownedNote") : sel.placed ? t("placedNote") : sel.home ? t("homeNote") : ""}
        </p>
      )}
      {!locked && (
        <div className="space-y-2.5 mt-3">
          {variantsOf(kind).length > 1 && (
            <div>
              <p className="grp">{t("variant")}</p>
              <div className="flex flex-wrap gap-1 mt-1">
                {variantsOf(kind).map((v) => (
                  <button
                    key={v}
                    type="button"
                    className="chip"
                    aria-pressed={cur.variant === v}
                    onClick={() => set({ variant: v, ...(!twoToneOf(v) && { colour2: null }) })}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <p className="grp">{t("colour")}</p>
            <div className="flex flex-wrap gap-1 mt-1" role="radiogroup" aria-label={t("colour")}>
              {PAINTS2.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="w-6 h-6 rounded-md"
                  aria-label={hex(c)}
                  aria-pressed={cur.colour === c}
                  style={{
                    background: hex(c),
                    boxShadow: cur.colour === c ? "0 0 0 2px var(--amber)" : "inset 0 0 0 1px var(--edge)",
                  }}
                  onClick={() => set({ colour: c })}
                />
              ))}
            </div>
          </div>
          {road && twoToneOf(cur.variant) && (
            <div>
              <p className="grp">{t("colour2")}</p>
              <div className="flex flex-wrap gap-1 mt-1">
                <button
                  type="button"
                  className="chip"
                  aria-pressed={cur.colour2 === null}
                  onClick={() => set({ colour2: null })}
                >
                  {t("none")}
                </button>
                {PAINTS2.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="w-6 h-6 rounded-md"
                    aria-label={hex(c)}
                    aria-pressed={cur.colour2 === c}
                    style={{
                      background: hex(c),
                      boxShadow: cur.colour2 === c ? "0 0 0 2px var(--amber)" : "inset 0 0 0 1px var(--edge)",
                    }}
                    onClick={() => set({ colour2: c })}
                  />
                ))}
              </div>
            </div>
          )}
          {road && (
            <div>
              <p className="grp">{t("role")}</p>
              <div className="seg mt-1" role="radiogroup" aria-label={t("role")}>
                {(["", "police", "taxi", "rental"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="px-2"
                    aria-pressed={cur.role === r}
                    onClick={() => set({ role: r })}
                  >
                    {t(`role_${r}` as Word)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {sel && road && (
            <label className="flex items-center gap-2">
              <span className="text-[12.5px] w-12" style={{ color: "var(--cream-dim)" }}>
                {t("plate")}
              </span>
              <input
                className="field py-1 text-sm mono flex-1"
                maxLength={8}
                value={plate}
                onChange={(e) => setPlate(e.target.value.toUpperCase())}
                onBlur={() => plate !== sel.plate && tool()?.setPicked({ plate })}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              />
            </label>
          )}
        </div>
      )}
      {sel && (
        <div className="flex flex-wrap gap-1 mt-3">
          {sel.away && (
            <button type="button" className="chip" onClick={() => w?.god?.sendHome()}>
              {t("sendHome")}
            </button>
          )}
          <button type="button" className="chip" onClick={() => w?.god?.turnPicked()}>
            {t("turn")}
          </button>
          {!locked && (
            <button type="button" className="chip" onClick={() => w?.god?.removePicked()}>
              {t("remove")}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}

/** The catalog (the mock 06-things): a kind to put down; its turn, size, words — or the picked
 *  one's, and taking it away. */
function ThingsPanel({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const o = g.things;
  const [q, setQ] = useState("");
  const [text, setText] = useState(o.text);
  useEffect(() => setText(o.text), [o.text]);
  const tool = () => w?.god?.thingsTool();
  const c = catalogThing(o.kind);
  const shown = THINGS.filter((k) => !q || thingName(k.kind, pt).toLowerCase().includes(q.toLowerCase()));
  const commitTurn = (e: React.SyntheticEvent<HTMLInputElement>) => {
    if (o.sel) tool()?.setOpts({ ry: Number(e.currentTarget.value) });
  };
  const commitScale = (e: React.SyntheticEvent<HTMLInputElement>) => {
    if (o.sel) tool()?.setOpts({ s: Number(e.currentTarget.value) });
  };
  const commitHeight = (e: React.SyntheticEvent<HTMLInputElement>) => {
    if (o.sel) tool()?.setOpts({ h: Number(e.currentTarget.value) });
  };
  const [h0, h1] = [GWALL_HEIGHT.min, GWALL_HEIGHT.max];
  return (
    <aside className="pointer-events-auto cabinet absolute top-[92px] right-3 w-64 max-h-[calc(100vh-200px)] overflow-y-auto scroll-thin p-3 hidden sm:block">
      <div className="flex items-baseline justify-between">
        <h3 className="title text-[18px]">{t("things")}</h3>
        <span className="mono text-[10.5px]" style={{ color: "var(--cream-dim)" }}>
          {t("kinds", THINGS.length)}
        </span>
      </div>
      <div className="zigzag w-24 mt-1.5" aria-hidden />
      <input
        className="field mt-2.5 py-1.5 text-sm"
        placeholder={t("find")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="grid grid-cols-3 gap-1.5 mt-2.5" role="radiogroup" aria-label={t("things")}>
        {shown.map((k) => (
          <button
            key={k.kind}
            type="button"
            className="deck-btn h-16 flex-col gap-1 px-1"
            aria-pressed={o.kind === k.kind && !o.sel}
            onClick={() => tool()?.setKind(k.kind)}
          >
            <Icon name={THING_ICONS[k.kind] ?? "pin"} size={17} />
            <span className="text-[10.5px] leading-tight text-center">{thingName(k.kind, pt)}</span>
          </button>
        ))}
      </div>
      <p className="grp mt-3">
        {thingName(o.kind, pt)}
        {o.sel ? ` · ${t("picked")}` : ""}
      </p>
      {o.sel?.locked ? (
        <p className="text-[12px] mt-2" style={{ color: "var(--amber)" }}>
          {o.sel.locked}: {t("stays")}
        </p>
      ) : (
        <div className="space-y-2 mt-2">
          {!c.line && (
            <label className="flex items-center gap-2">
              <span className="text-[12.5px] w-12" style={{ color: "var(--cream-dim)" }}>
                {t("turn")}
              </span>
              <input
                type="range"
                className="slider flex-1"
                min={0}
                max={359}
                value={o.ry}
                style={{ "--v": `${(o.ry / 359) * 100}%` } as React.CSSProperties}
                onChange={(e) => tool()?.setOpts({ ry: Number(e.target.value) }, false)}
                onPointerUp={commitTurn}
                onKeyUp={commitTurn}
              />
              <span className="mono text-[11.5px] w-9">{Math.round(o.ry)}°</span>
            </label>
          )}
          {c.sized && (
            <label className="flex items-center gap-2">
              <span className="text-[12.5px] w-12" style={{ color: "var(--cream-dim)" }}>
                {t("scale")}
              </span>
              <input
                type="range"
                className="slider flex-1"
                min={0.5}
                max={2}
                step={0.1}
                value={o.s}
                style={{ "--v": `${((o.s - 0.5) / 1.5) * 100}%` } as React.CSSProperties}
                onChange={(e) => tool()?.setOpts({ s: Number(e.target.value) }, false)}
                onPointerUp={commitScale}
                onKeyUp={commitScale}
              />
              <span className="mono text-[11.5px] w-9">{o.s.toFixed(1)}</span>
            </label>
          )}
          {o.kind === "gwall" && (
            <label className="flex items-center gap-2">
              <span className="text-[12.5px] w-12" style={{ color: "var(--cream-dim)" }}>
                {t("height")}
              </span>
              <input
                type="range"
                className="slider flex-1"
                aria-label={t("height")}
                min={h0}
                max={h1}
                step={0.1}
                value={o.h}
                style={{ "--v": `${((o.h - h0) / (h1 - h0)) * 100}%` } as React.CSSProperties}
                onChange={(e) => tool()?.setOpts({ h: Number(e.target.value) }, false)}
                onPointerUp={commitHeight}
                onKeyUp={commitHeight}
              />
              <span className="mono text-[11.5px] w-9">{o.h.toFixed(1)} m</span>
            </label>
          )}
          {c.line && !o.sel && (
            <div className="flex items-center gap-2">
              <span className="text-[12.5px] w-12" style={{ color: "var(--cream-dim)" }}>
                {t("angle")}
              </span>
              <div className="seg flex-1" role="radiogroup" aria-label={t("angle")}>
                {([0, 15, 45] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    className="px-2 flex-1"
                    aria-pressed={o.snapA === a}
                    onClick={() => tool()?.setOpts({ snapA: a }, false)}
                  >
                    {a ? `${a}°` : t("anyWay")}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="chip shrink-0"
                aria-pressed={o.curve}
                onClick={() => tool()?.setOpts({ curve: !o.curve }, false)}
              >
                {t("curve")}
              </button>
            </div>
          )}
          {c.text && (
            <label className="block">
              <span className="text-[12.5px]" style={{ color: "var(--cream-dim)" }}>
                {t("words")}
              </span>
              <input
                className="field mt-1 py-1.5 text-sm"
                maxLength={40}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onBlur={() => text !== o.text && tool()?.setOpts({ text })}
                onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
              />
            </label>
          )}
          {o.sel && (
            <button type="button" className="ghost-btn w-full mt-1" onClick={() => tool()?.removePicked()}>
              {t("takeAway")}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}

/** A kind's name (plan 110: every kind's, building-styles.ts KINDS). */
const buildingName = (k: BuildingKind, pt: boolean) => (isKit(k) ? (pt ? BKINDS[k].pt : BKINDS[k].name) : k);
/** Each kind's icon. */
const KIND_ICON: Record<KitKind, IconName> = {
  house: "home",
  townhouses: "bTownhouses",
  apartments: "bApartments",
  farmhouse: "bFarmhouse",
  shop: "bShop",
  cornershop: "bCorner",
  bar: "mug",
  diner: "bDiner",
  hotel: "bHotel",
  gas: "bGas",
  office: "bOffice",
  warehouse: "bWarehouse",
  garage: "bGarage",
  church: "bChurch",
  school: "bSchool",
  police: "bPolice",
  fire: "bFire",
  clinic: "bClinic",
  library: "bLibrary",
  shelter: "bShelter",
  gatehouse: "bGatehouse",
  barn: "bBarn",
  silo: "bSilo",
  shed: "bShed",
  boathouse: "bBoathouse",
};

/** The buildings tool's row: what it does, what's in the way. */
function BuildingsOptions({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const o = g.buildings;
  return (
    <div className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 max-w-[calc(100vw-24px)] sm:max-w-[60vw]">
      <p className="text-[12px] truncate" style={{ color: o.blocked ? "var(--amber)" : "var(--cream-dim)" }}>
        {o.blocked ? W.notThere[pt ? 1 : 0].replace("{why}", o.blocked) : t("buildingsHint")}
      </p>
    </div>
  );
}

/** The buildings panel (the mock 07-buildings; plan 110 F10a): its kinds by group, each with its icon; the new
 *  one's (or the picked one's) style from pictures of each, its four colours from its style's palette, its name,
 *  size, floors, door, whether you walk in, its sign, shut or open — and taking it away. */
function BuildingsPanel({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const o = g.buildings;
  const tool = () => w?.god?.buildingsTool();
  const lim = PREFABS[o.kind] ?? { min: 6, max: 30, floors: 1, minFloors: 1 };
  const kd = isKit(o.kind) ? BKINDS[o.kind] : null;
  const [name, setName] = useState(o.name);
  const [sign, setSign] = useState(o.sign);
  const [, redraw] = useState(0);
  useEffect(() => setName(o.name), [o.name]);
  useEffect(() => setSign(o.sign), [o.sign]);
  useEffect(() => onPictures(() => redraw((n) => n + 1)), []);
  const style = kd?.styles.find((st) => st.id === o.style) ?? null;
  const pal = style ? (PALETTES[style.pal] as Record<string, string[]>) : null;
  const size = (k: "w" | "d") => (
    <input
      type="range"
      className="slider flex-1"
      min={lim.min}
      max={lim.max}
      value={o[k]}
      aria-label={`${t("size")} ${k}`}
      style={{ "--v": `${((o[k] - lim.min) / Math.max(1, lim.max - lim.min)) * 100}%` } as React.CSSProperties}
      onChange={(e) => tool()?.setOpts({ [k]: Number(e.target.value) }, false)}
      onPointerUp={(e) => o.sel && tool()?.setOpts({ [k]: Number(e.currentTarget.value) })}
      onKeyUp={(e) => o.sel && tool()?.setOpts({ [k]: Number(e.currentTarget.value) })}
    />
  );
  const label = (k: Word) => (
    <span className="w-16 shrink-0" style={{ color: "var(--cream-dim)" }}>
      {t(k)}
    </span>
  );
  return (
    <aside className="pointer-events-auto cabinet absolute top-[92px] right-3 w-80 max-h-[calc(100vh-200px)] overflow-y-auto scroll-thin p-3 hidden sm:block">
      <div className="flex items-baseline justify-between">
        <h3 className="title text-[18px]">{t("buildingsT")}</h3>
        <span className="mono text-[10.5px]" style={{ color: "var(--cream-dim)" }}>
          {t("kinds", KIT_KINDS.length)}
        </span>
      </div>
      <div className="zigzag w-24 mt-1.5" aria-hidden />
      {GROUPS.map((gr) => (
        <div key={gr.id} className="mt-2">
          <p className="grp">{pt ? gr.pt : gr.name}</p>
          <div className="grid grid-cols-4 gap-1.5 mt-1" role="radiogroup" aria-label={pt ? gr.pt : gr.name}>
            {gr.kinds.map((k) => (
              <button
                key={k}
                type="button"
                className="deck-btn h-14 flex-col gap-1 px-1"
                aria-pressed={o.kind === k}
                data-kind={k}
                title={buildingName(k, pt)}
                onClick={() => tool()?.setKind(k)}
              >
                <Icon name={KIND_ICON[k]} size={16} />
                <span className="text-[10px] leading-tight text-center line-clamp-2">{buildingName(k, pt)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="grp mt-3">
        {o.sel ? `${o.name} · ${t("picked")}` : t("theNew", buildingName(o.kind, pt).toLowerCase())}
      </p>
      {o.sel?.locked ? (
        <p className="text-[12px] mt-2" style={{ color: "var(--amber)" }}>
          {o.sel.locked}: {t("stays")}
        </p>
      ) : (
        <div className="space-y-2.5 mt-2 text-[12.5px]">
          {kd && (
            <div>
              <p className="text-[11.5px] mb-1" style={{ color: "var(--cream-dim)" }}>
                {t("styleW")}
              </p>
              <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={t("styleW")}>
                <button
                  type="button"
                  className="deck-btn h-auto py-1.5 flex-col gap-1"
                  aria-pressed={!o.style}
                  data-style=""
                  onClick={() => tool()?.setOpts({ style: null, colours: {} })}
                >
                  <span
                    className="h-[62px] flex items-center text-[11px] px-2 text-center"
                    style={{ color: "var(--cream-dim)" }}
                  >
                    {t("seededStyle")}
                  </span>
                  <span className="text-[10.5px]">{t("anyStyle")}</span>
                </button>
                {kd.styles.map((st) => {
                  const url = buildingPicture(o.kind as KitKind, st.id);
                  return (
                    <button
                      key={st.id}
                      type="button"
                      className="deck-btn h-auto py-1.5 flex-col gap-1"
                      aria-pressed={o.style === st.id}
                      data-style={st.id}
                      onClick={() => tool()?.setOpts({ style: st.id, colours: {} })}
                    >
                      {url ? (
                        // biome-ignore lint/performance/noImgElement: a picture drawn here, a data URL
                        <img src={url} alt="" className="h-[62px] w-auto" draggable={false} />
                      ) : (
                        <span className="h-[62px] w-[88px] rounded" style={{ background: "var(--edge)" }} />
                      )}
                      <span className="text-[10.5px] leading-tight text-center">{pt ? st.pt : st.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {pal &&
            (["walls", "trim", "roof", "door"] as const).map((part) => (
              <div key={part} className="flex items-center gap-2">
                {label(part === "walls" ? "wallsC" : part === "trim" ? "trimC" : part === "roof" ? "roofC" : "doorC")}
                <div className="flex flex-wrap gap-1 items-center">
                  {(pal[part] ?? []).map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="w-5 h-5 rounded"
                      aria-label={`${part} ${c}`}
                      aria-pressed={o.colours[part] === c}
                      data-colour={c}
                      style={{
                        background: c,
                        outline: o.colours[part] === c ? "2px solid var(--amber)" : "1px solid var(--edge-2)",
                        outlineOffset: 1,
                      }}
                      onClick={() => tool()?.setOpts({ colours: { ...o.colours, [part]: c } })}
                    />
                  ))}
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={!o.colours[part]}
                    onClick={() => {
                      const c = { ...o.colours };
                      delete c[part];
                      tool()?.setOpts({ colours: c });
                    }}
                  >
                    {t("its")}
                  </button>
                </div>
              </div>
            ))}
          <label className="flex items-center gap-2">
            {label("name")}
            <input
              className="field py-1 text-sm flex-1"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name !== o.name && tool()?.setOpts({ name })}
              onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            />
          </label>
          <div className="flex items-center gap-2">
            {label("size")}
            <div className="flex-1 space-y-1">
              {size("w")}
              {size("d")}
            </div>
            <span className="mono text-[11.5px] w-16 text-right">
              {o.w} × {o.d} m
            </span>
          </div>
          {o.sel && (
            <p className="text-[11px]" style={{ color: "var(--cream-dim)" }}>
              {t("cornerHint")}
            </p>
          )}
          {lim.floors > lim.minFloors && (
            <div className="flex items-center gap-2">
              {label("floors")}
              <div className="seg flex-1">
                {Array.from({ length: lim.floors - lim.minFloors + 1 }, (_, i) => i + lim.minFloors).map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={o.floors === n}
                    onClick={() => tool()?.setOpts({ floors: n })}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-center gap-2">
            {label("door")}
            <div className="seg flex-1">
              {(["n", "e", "s", "w"] as const).map((f) => (
                <button key={f} type="button" aria-pressed={o.face === f} onClick={() => tool()?.setOpts({ face: f })}>
                  {f.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          {kd?.enter && (
            <div className="flex items-center gap-2">
              {label("enterable")}
              <button
                type="button"
                className="sw"
                aria-pressed={o.enter}
                aria-label={t("enterable")}
                onClick={() => tool()?.setOpts({ enter: !o.enter })}
              />
              <span className="text-[11px]" style={{ color: "var(--cream-dim)" }}>
                {o.enter ? t("furnished") : t("emptyInside")}
              </span>
            </div>
          )}
          {kd?.enter && <InsideRow sel={o.sel?.key ?? null} label={label("insideW")} />}
          {kd?.sign && (
            <label className="flex items-center gap-2">
              {label("signW")}
              <input
                className="field py-1 text-sm flex-1"
                maxLength={24}
                value={sign}
                onChange={(e) => setSign(e.target.value)}
                onBlur={() => sign !== o.sign && tool()?.setOpts({ sign })}
                onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
              />
            </label>
          )}
          {kd?.sign && kd.group === "shops" && (
            <div className="flex items-center gap-2">
              {label("vacantW")}
              <button
                type="button"
                className="sw"
                aria-pressed={o.vacant}
                aria-label={t("vacantW")}
                onClick={() => tool()?.setOpts({ vacant: !o.vacant })}
              />
            </div>
          )}
          {o.sel && (
            <button type="button" className="ghost-btn w-full" onClick={() => tool()?.removePicked()}>
              {t("takeAway")}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}

const BIOME_PT: Record<GrowBiome, string> = {
  forest: "Floresta",
  meadow: "Campina",
  hills: "Colinas",
  mountains: "Montanhas",
  lake: "Lago",
  farmland: "Lavoura",
  beach: "Praia e costa",
  desert: "Deserto e cânion",
};
const biomeName = (b: GrowBiome, pt: boolean) => (pt ? BIOME_PT[b] : GROW_NAMES[b]);
/** The land's kinds as the map colours them (art: the grown biomes, the panel's chips too). */
const BIOME_COLOURS: Record<Biome, string> = {
  town: "#b9b2a3",
  field: "#b7c08a",
  forest: "#5f7a48",
  gorge: "#8d7b68",
  alpine: "#9aa3a8",
  lake: "#5b88a3",
  meadow: "#a5bc72",
  hills: "#86955a",
  mountains: "#8e8984",
  farmland: "#c8a95e",
  beach: "#e2cf96",
  desert: "#cc8a50",
};

/** The grow tool's row: what it does, the piece being drawn (its size, what's in the way). */
function GrowOptions({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const o = g.grow;
  const r = o.drawing;
  return (
    <div className="pointer-events-auto cabinet absolute bottom-[86px] left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 px-3 py-2 max-w-[calc(100vw-24px)] sm:max-w-[60vw] flex items-center gap-3">
      {r && (
        <span className="lcd text-[15px] whitespace-nowrap">
          {W.growSize[pt ? 1 : 0].replace("{w}", String(r.x1 - r.x0)).replace("{d}", String(r.z1 - r.z0))}
        </span>
      )}
      <p className="text-[12px] truncate" style={{ color: o.blocked ? "var(--amber)" : "var(--cream-dim)" }}>
        {o.blocked ? W.notThere[pt ? 1 : 0].replace("{why}", o.blocked) : t("growHint")}
      </p>
    </div>
  );
}

/** The grow panel: the next piece's biome and lift — or the picked one's, its name, and taking it
 *  away. */
function GrowPanel({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const o = g.grow;
  const tool = () => w?.god?.growTool();
  const [name, setName] = useState(o.name);
  const [lift, setLift] = useState(o.lift);
  useEffect(() => setName(o.name), [o.name]);
  useEffect(() => setLift(o.lift), [o.lift]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the draft's pieces, again as it changes
  const n = useMemo(() => (w?.god ? growDefs(w.god.draftNow()).length : 0), [w, g.changes, g.undo, g.redo]);
  const L = GROW_LIMITS.lift;
  const rules = W.growRules[pt ? 1 : 0]
    .replace("{snap}", String(GROW_SNAP))
    .replace("{min}", String(GROW_LIMITS.min))
    .replace("{max}", String(GROW_LIMITS.max));
  return (
    <aside className="pointer-events-auto cabinet absolute top-[92px] right-3 w-72 max-h-[calc(100vh-200px)] overflow-y-auto scroll-thin p-3 hidden sm:block">
      <div className="flex items-baseline justify-between">
        <h3 className="title text-[18px]">{t("growT")}</h3>
        <span className="mono text-[10.5px]" style={{ color: "var(--cream-dim)" }}>
          {n === 1 ? t("piece1") : t("pieces", n)}
        </span>
      </div>
      <div className="zigzag w-24 mt-1.5" aria-hidden />
      <p className="grp mt-3">{o.sel ? `${o.name || o.sel} · ${t("picked")}` : t("theNext")}</p>
      <p className="text-[12px] mt-2" style={{ color: "var(--cream-dim)" }}>
        {t("biome")}
      </p>
      <div className="grid grid-cols-2 gap-1.5 mt-1.5" role="radiogroup" aria-label={t("biome")}>
        {GROW_BIOMES.map((b) => (
          <button
            key={b}
            type="button"
            className="deck-btn h-9 justify-start gap-2 px-2"
            aria-pressed={o.biome === b}
            onClick={() => tool()?.setOpts({ biome: b })}
          >
            <span className="w-3.5 h-3.5 rounded-sm shrink-0" style={{ background: BIOME_COLOURS[b] }} aria-hidden />
            <span className="text-[11.5px] truncate">{biomeName(b, pt)}</span>
          </button>
        ))}
      </div>
      <div className="space-y-2.5 mt-3 text-[12.5px]">
        <div className="flex items-center gap-2">
          <span className="w-12" style={{ color: "var(--cream-dim)" }}>
            {t("lift")}
          </span>
          <input
            type="range"
            className="slider flex-1"
            min={-L}
            max={L}
            step={1}
            value={lift}
            aria-label={t("lift")}
            style={{ "--v": `${((lift + L) / (2 * L)) * 100}%` } as React.CSSProperties}
            onChange={(e) => {
              setLift(Number(e.target.value));
              tool()?.setOpts({ lift: Number(e.target.value) }, false);
            }}
            onPointerUp={(e) => o.sel && tool()?.setOpts({ lift: Number(e.currentTarget.value) })}
            onKeyUp={(e) => o.sel && tool()?.setOpts({ lift: Number(e.currentTarget.value) })}
          />
          <span className="mono text-[11.5px] w-14 text-right">
            {lift > 0 ? "+" : ""}
            {lift} m
          </span>
        </div>
        {o.sel && (
          <label className="flex items-center gap-2">
            <span className="w-12" style={{ color: "var(--cream-dim)" }}>
              {t("name")}
            </span>
            <input
              className="field py-1 text-sm flex-1"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name !== o.name && tool()?.setOpts({ name })}
              onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            />
          </label>
        )}
        <p className="text-[11.5px]" style={{ color: "var(--cream-dim)" }}>
          {rules}
        </p>
        {o.sel && (
          <button type="button" className="ghost-btn w-full" onClick={() => tool()?.removePicked()}>
            {t("takeAway")}
          </button>
        )}
      </div>
    </aside>
  );
}

/** The overview map (M): the whole land — each region's reach by its kind (the town, the long
 *  road's band, the pieces grown), the draft's pieces outlined, where the camera looks; a click
 *  sends the camera there. */
function LandMap({ g }: { g: GodState }) {
  const t = useW();
  const w = useWorld();
  const ref = useRef<HTMLCanvasElement>(null);
  // the map's frame: the land's box and a way past it (where the camera may go), metres to px
  const frame = useRef<{ x0: number; z0: number; k: number } | null>(null);
  const sel = g.grow.sel;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the draft's pieces, again as it changes
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const css = getComputedStyle(c);
    const col = (v: string) => css.getPropertyValue(v).trim();
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const cw = c.clientWidth;
      const ch = c.clientHeight;
      if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) {
        c.width = Math.round(cw * dpr);
        c.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const B = landBounds();
      const M = 512;
      const gw = B.x1 - B.x0 + 2 * M;
      const gh = B.z1 - B.z0 + 2 * M;
      const k = Math.min(cw / gw, ch / gh);
      // (the land in the middle of the canvas)
      const x0 = B.x0 - M - (cw / k - gw) / 2;
      const z0 = B.z0 - M - (ch / k - gh) / 2;
      frame.current = { x0, z0, k };
      const X = (x: number) => (x - x0) * k;
      const Z = (z: number) => (z - z0) * k;
      ctx.fillStyle = col("--well");
      ctx.fillRect(0, 0, cw, ch);
      const regions = landRegions();
      // the scenery round each region, faintly; then where anyone may go, by its kind
      ctx.fillStyle = col("--paper");
      ctx.globalAlpha = 0.18;
      for (const r of regions) {
        const d = r.drawn;
        ctx.fillRect(X(d.x0), Z(d.z0), (d.x1 - d.x0) * k, (d.z1 - d.z0) * k);
      }
      ctx.globalAlpha = 0.85;
      for (const r of regions) {
        const R = r.reach;
        if (R.kind === "rect") {
          ctx.fillStyle = BIOME_COLOURS[r.biome];
          ctx.fillRect(X(R.x0), Z(R.z0), Math.max(1, (R.x1 - R.x0) * k), Math.max(1, (R.z1 - R.z0) * k));
        } else {
          ctx.strokeStyle = BIOME_COLOURS[r.biome];
          ctx.lineWidth = Math.max(2, R.half * 2 * k);
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          for (const [i, [x, z]] of R.line.entries()) i ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z));
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      // the ways
      ctx.strokeStyle = col("--graphite");
      ctx.lineCap = "round";
      for (const wy of WAYS) {
        ctx.lineWidth = Math.max(1, wy.w * k);
        ctx.beginPath();
        for (const [i, [x, z]] of wy.line.entries()) i ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z));
        ctx.stroke();
      }
      // the draft's pieces outlined (the picked one heavier), named
      const pieces = w?.god ? growDefs(w.god.draftNow()) : [];
      ctx.strokeStyle = col("--amber");
      ctx.fillStyle = col("--amber");
      ctx.font = "11px ui-monospace, monospace";
      for (const p of pieces) {
        ctx.lineWidth = p.key === sel ? 3 : 1.5;
        ctx.strokeRect(X(p.x0), Z(p.z0), (p.x1 - p.x0) * k, (p.z1 - p.z0) * k);
        if (p.name) ctx.fillText(p.name, X(p.x0) + 4, Z(p.z0) + 13);
      }
      // where the camera looks, and the way it looks
      const at = w?.god?.lookingAt();
      if (at) {
        const yaw = hud.get().god.yaw;
        ctx.strokeStyle = col("--rust");
        ctx.fillStyle = col("--rust");
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(X(at.x), Z(at.z));
        ctx.lineTo(X(at.x) + Math.cos(yaw) * 16, Z(at.z) + Math.sin(yaw) * 16);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(X(at.x), Z(at.z), 5, 0, Math.PI * 2);
        ctx.fill();
      }
      // a kilometre, for scale
      ctx.strokeStyle = col("--cream-dim");
      ctx.fillStyle = col("--cream-dim");
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(12, ch - 14);
      ctx.lineTo(12 + 1000 * k, ch - 14);
      ctx.stroke();
      ctx.fillText("1 km", 12, ch - 20);
    };
    draw();
    // (the camera moves under it: the keys still pan)
    const id = setInterval(draw, 200);
    window.addEventListener("resize", draw);
    return () => {
      clearInterval(id);
      window.removeEventListener("resize", draw);
    };
  }, [w, sel, g.changes, g.undo, g.redo]);
  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const f = frame.current;
    if (!f) return;
    const r = e.currentTarget.getBoundingClientRect();
    w?.god?.lookAt(f.x0 + (e.clientX - r.left) / f.k, f.z0 + (e.clientY - r.top) / f.k);
    w?.god?.toggleMap(false);
  };
  return (
    <div
      className="pointer-events-auto absolute inset-0 grid place-items-center p-3"
      style={{ background: "var(--scrim)" }}
    >
      <section
        className="cabinet w-[min(1100px,100%)] h-[min(820px,100%)] flex flex-col p-4"
        role="dialog"
        aria-label={t("mapT")}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="title text-[22px]">{t("mapT")}</h2>
            <p className="text-[12px] mt-0.5" style={{ color: "var(--cream-dim)" }}>
              {t("mapHint")}
            </p>
          </div>
          <button type="button" className="ghost-btn flex items-center gap-1" onClick={() => w?.god?.toggleMap(false)}>
            <Icon name="close" size={13} /> esc
          </button>
        </div>
        <canvas
          ref={ref}
          className="flex-1 min-h-0 w-full mt-3 rounded cursor-crosshair"
          style={{ border: "1px solid var(--edge-2)" }}
          onClick={click}
        />
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px]"
          style={{ color: "var(--cream-dim)" }}
        >
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full" style={{ background: "var(--rust)" }} aria-hidden />
            {t("you")}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3" style={{ border: "1.5px solid var(--amber)" }} aria-hidden />
            {t("grown")}
          </span>
        </div>
      </section>
    </div>
  );
}

function Pointer({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const p = g.pointer;
  return (
    <div className="pointer-events-auto cabinet absolute bottom-3 right-3 hidden lg:block w-56 px-3 py-2">
      <div className="flex items-baseline justify-between">
        <span className="mono text-[11px] uppercase tracking-[0.1em]" style={{ color: "var(--amber)" }}>
          {t("pointer")}
        </span>
        <span className="mono text-[11px]" style={{ color: "var(--cream-dim)" }}>
          {p ? `x ${p.x} · z ${p.z}` : "—"}
        </span>
      </div>
      <div className="flex items-baseline justify-between mt-1">
        <span className="text-sm">{p ? t("up", p.h.toFixed(1)) : " "}</span>
        <span className="text-[12.5px] text-right" style={{ color: "var(--cream-dim)" }}>
          {p ? (SURFACE_WORDS[p.surface]?.[pt ? 1 : 0] ?? p.surface) : ""}
          {p && (p.wasSurface !== null || p.was !== null) && (
            <>
              {" · "}
              {t(
                "was",
                p.wasSurface !== null
                  ? (SURFACE_WORDS[p.wasSurface]?.[pt ? 1 : 0] ?? p.wasSurface)
                  : (p.was?.toFixed(1) ?? ""),
              )}
            </>
          )}
        </span>
      </div>
      <div className="flex items-center gap-2 mt-2">
        <span className="text-[12.5px]" style={{ color: "var(--cream-dim)" }}>
          {t("snap")}
        </span>
        <div className="seg flex-1" title={t("snapHint")}>
          {([0, 0.5, 1, 4] as const).map((s) => (
            <button key={s} type="button" aria-pressed={g.snap === s} onClick={() => w?.god?.setSnap(s)}>
              {s ? `${s} m` : t("off")}
            </button>
          ))}
        </div>
      </div>
      <p className="text-[11.5px] mt-1" style={{ color: "var(--cream-dim)" }}>
        {t("snapHint")}
      </p>
    </div>
  );
}

function Walking({ g }: { g: GodState }) {
  const t = useW();
  const w = useWorld();
  return (
    <>
      <div className="pointer-events-auto faceplate absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-3 pl-4 pr-2 py-2 max-w-[calc(100vw-24px)]">
        <Icon name="walk" size={16} />
        <span className="mono text-[12px] uppercase tracking-[0.1em] whitespace-nowrap">{t("walking")}</span>
        <span className="text-[13px] hidden sm:inline whitespace-nowrap">
          · {g.changes === 1 ? t("change1") : t("changes", g.changes)} · {t("onlyYou")}
        </span>
        <button
          type="button"
          className="ml-1 rounded-md px-3 py-1.5 text-[12.5px] flex items-center gap-2"
          style={{ background: "var(--ink)", color: "var(--cream)" }}
          onClick={() => w?.god?.walk(false)}
        >
          {t("backUp")} <span className="keycap">Esc</span>
        </button>
      </div>
      <div className="pointer-events-auto cabinet absolute bottom-3 left-3 max-w-72 px-3 py-2 hidden sm:block">
        <p className="text-[13.5px] flex items-start gap-2">
          <span style={{ color: "var(--amber)" }}>
            <Icon name="ear" size={15} />
          </span>
          {t("others")}
        </p>
        <p className="text-[12px] mt-1" style={{ color: "var(--cream-dim)" }}>
          {t("othersSub")}
        </p>
      </div>
    </>
  );
}

/** My drafts (the mock 15-drafts; on a phone a sheet, 18-mobile-drafts): a new one by its name,
 *  each one's changes, when it was saved, the revision it's on; open, rename, duplicate, delete. */
function DraftsPanel({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const god = () => w?.god;
  const [name, setName] = useState("");
  const [menu, setMenu] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<{ id: number; name: string } | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  const list = g.drafts.list;
  const full = (list?.length ?? 0) >= g.drafts.max;
  const make = () => {
    if (!name.trim() || full) return;
    void god()?.newDraft(name);
    setName("");
  };
  const live = g.rev;
  return (
    <section
      className="pointer-events-auto cabinet absolute z-10 left-0 right-0 bottom-0 rounded-b-none sm:rounded-b-[6px] sm:bottom-auto sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:top-[76px] sm:w-[640px] max-h-[78vh] overflow-y-auto scroll-thin p-4 sm:p-5"
      role="dialog"
      aria-label={t("draftsT")}
    >
      <div className="flex items-baseline justify-between">
        <h2 className="title text-[20px] sm:text-[22px]">{t("draftsT")}</h2>
        <span className="mono text-[11px]" style={{ color: "var(--cream-dim)" }}>
          {t("ofMax", list?.length ?? 0).replace("{max}", String(g.drafts.max))}
        </span>
      </div>
      <div className="zigzag w-28 mt-2 mb-3" aria-hidden />
      <div className="flex gap-2">
        <input
          className="field flex-1 py-2 text-sm"
          placeholder={t("newName")}
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") make();
            if (e.key === "Escape") god()?.toggleDrafts(false);
          }}
        />
        <button type="button" className="deck-btn" aria-pressed disabled={!name.trim() || full} onClick={make}>
          <Icon name="plus" size={15} />
          <span className="hidden sm:inline">{t("newDraft")}</span>
          <span className="sm:hidden">{t("newShort")}</span>
        </button>
      </div>
      <p className="text-[12px] mt-1.5 mb-2" style={{ color: "var(--cream-dim)" }}>
        {t("newHint")}
      </p>
      {g.drafts.failed && !list && <p className="text-[13px] py-2">{t("draftsFailed")}</p>}
      {list && !list.length && (
        <p className="text-[13px] py-2" style={{ color: "var(--cream-dim)" }}>
          {t("noDrafts")}
        </p>
      )}
      <ul>
        {list?.map((r, i) => {
          const open = r.id === g.draft.id;
          const old = r.baseRev !== live;
          return (
            <li
              key={r.id}
              className="relative flex items-center gap-3 py-2.5 px-2 rounded"
              style={i ? { borderTop: "1px solid var(--well-edge)" } : undefined}
            >
              <div className="flex-1 min-w-0">
                {renaming?.id === r.id ? (
                  <input
                    className="field py-1 text-sm"
                    // biome-ignore lint/a11y/noAutofocus: the rename's box, opened to type in
                    autoFocus
                    maxLength={60}
                    value={renaming.name}
                    onChange={(e) => setRenaming({ id: r.id, name: e.target.value })}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter") {
                        void god()?.renameDraft(r.id, renaming.name);
                        setRenaming(null);
                      }
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    onBlur={() => setRenaming(null)}
                  />
                ) : (
                  <p className="text-[15px] flex items-center gap-2 min-w-0">
                    <span className="truncate">{r.name}</span>
                    {open && (
                      <span
                        className="mono text-[10.5px] uppercase px-1.5 py-0.5 rounded shrink-0"
                        style={{ color: "var(--amber)", border: "1px solid var(--amber-shade)" }}
                      >
                        {t("openTag")}
                      </span>
                    )}
                  </p>
                )}
                <p className="text-[12px] mt-0.5" style={{ color: "var(--cream-dim)" }}>
                  {t("changesAgo", open ? g.changes : r.changes).replace("{ago}", ago(r.updatedAt, pt))}
                </p>
                <p className="text-[12px]" style={{ color: old && !open ? "var(--warn)" : "var(--cream-dim)" }}>
                  {old && !open ? t("onOld", r.baseRev).replace("{live}", String(live)) : t("onLive", live)}
                </p>
                {sure === r.id && (
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <span className="text-[13px]">{t("sureDelete").replace("{name}", r.name)}</span>
                    <button
                      type="button"
                      className="ghost-btn"
                      style={{ color: "var(--error)" }}
                      onClick={() => {
                        setSure(null);
                        void god()?.deleteDraft(r.id);
                      }}
                    >
                      {t("yesDelete")}
                    </button>
                    <button type="button" className="ghost-btn" onClick={() => setSure(null)}>
                      {t("cancel")}
                    </button>
                  </div>
                )}
              </div>
              {!open && (
                <button
                  type="button"
                  className="ghost-btn flex items-center gap-1"
                  onClick={() => void god()?.openDraft(r.id)}
                >
                  {t("open")}
                </button>
              )}
              <button
                type="button"
                className="ghost-btn px-2"
                aria-label={`${r.name} …`}
                aria-expanded={menu === r.id}
                onClick={() => setMenu(menu === r.id ? null : r.id)}
              >
                ⋯
              </button>
              {menu === r.id && (
                <div
                  className="absolute right-2 top-full z-20 w-44 p-1.5 rounded-[5px] -mt-1"
                  style={{
                    background: "var(--panel)",
                    border: "1px solid var(--edge-cabinet)",
                    boxShadow: "0 10px 24px rgba(0,0,0,.55)",
                  }}
                  role="menu"
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="w-full text-left text-[13.5px] px-2.5 py-2 rounded"
                    onClick={() => {
                      setMenu(null);
                      setRenaming({ id: r.id, name: r.name });
                    }}
                  >
                    {t("rename")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="w-full text-left text-[13.5px] px-2.5 py-2 rounded"
                    disabled={full}
                    onClick={() => {
                      setMenu(null);
                      void god()?.duplicateDraft(r.id);
                    }}
                  >
                    {t("duplicate")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="w-full text-left text-[13.5px] px-2.5 py-2 rounded"
                    style={{ color: "var(--error)", borderTop: "1px solid var(--edge)" }}
                    onClick={() => {
                      setMenu(null);
                      setSure(r.id);
                    }}
                  >
                    {t("deleteIt")}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A new draft's name (the mock 16-named): asked by the first change with none open, or New draft. */
function NameDialog({ g }: { g: GodState }) {
  const t = useW();
  const w = useWorld();
  const n = g.naming;
  if (!n) return null;
  const ok = () => void w?.god?.named(n.name);
  return (
    <div
      className="pointer-events-auto absolute inset-0 grid place-items-center p-3"
      style={{ background: "var(--scrim)" }}
    >
      <section className="cabinet w-[min(440px,100%)] p-5" role="dialog" aria-label={t("nameT")}>
        <h2 className="title text-[20px]">{t("nameT")}</h2>
        <div className="zigzag w-28 mt-2 mb-3" aria-hidden />
        <label className="block">
          <span className="mono text-[11px] uppercase tracking-[0.06em]" style={{ color: "var(--amber)" }}>
            {t("itsName")}
          </span>
          <input
            className="field mt-1.5"
            // biome-ignore lint/a11y/noAutofocus: the dialog's one box
            autoFocus
            maxLength={60}
            value={n.name}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => w?.god?.setNaming(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") ok();
              if (e.key === "Escape") w?.god?.cancelNaming();
            }}
          />
        </label>
        <p className="text-[12px] mt-2" style={{ color: "var(--cream-dim)" }}>
          {t("nameHint")}
        </p>
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" className="deck-btn" onClick={() => w?.god?.cancelNaming()}>
            {t("cancel")}
          </button>
          <button type="button" className="deck-btn" aria-pressed disabled={!n.name.trim()} onClick={ok}>
            <Icon name="check" size={15} />
            {t("makeIt")}
          </button>
        </div>
      </section>
    </div>
  );
}

function PublishDialog({ g }: { g: GodState }) {
  const t = useW();
  const pt = useLang() === "pt";
  const w = useWorld();
  const [note, setNote] = useState(g.draft.name);
  const input = useRef<HTMLInputElement>(null);
  const pub = g.publish;
  // (worked out once the dialog opens: the draft doesn't change under it)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once a draft
  const sum = useMemo<PublishSummary | null>(() => w?.god?.summary() ?? null, [w, g.changes]);
  useEffect(() => input.current?.focus(), []);
  if (!pub || !sum) return null;
  const c = sum.count;
  const sending = pub.state === "sending";
  const problems = pub.state === "refused" ? (pub.problems ?? []) : sum.problems;
  const moves = (m: { add: number; change: number; remove: number }) =>
    [m.add && `+${m.add}`, m.change && `·${m.change}`, m.remove && `−${m.remove}`].filter(Boolean).join(" ") || "0";
  const chunks = (n: number) => (n === 1 ? t("chunk1") : t("chunks", n));
  const stats: [string, string][] = [
    [t("land"), chunks(c.height)],
    [t("painted"), chunks(c.paint)],
    [t("trees"), chunks(c.trees)],
    [t("ways"), moves(c.ways)],
    [t("things"), moves(c.things)],
    [t("buildings"), moves(c.buildings)],
    ...(c.land.add || c.land.change || c.land.remove ? [[t("growT"), moves(c.land)] as [string, string]] : []),
    ...(c.vehicles.add || c.vehicles.change || c.vehicles.remove
      ? [[TOOL_WORDS.vehicles[pt ? 1 : 0], moves(c.vehicles)] as [string, string]]
      : []),
    ...(c.bridges.add || c.bridges.change || c.bridges.remove
      ? [[TOOL_WORDS.bridges[pt ? 1 : 0], moves(c.bridges)] as [string, string]]
      : []),
    // (plan 130: home lots laid, moved, their signs placed, taken away)
    ...(c.depots.add || c.depots.change || c.depots.remove
      ? [[TOOL_WORDS.depots?.[pt ? 1 : 0] ?? "Depots", moves(c.depots)] as [string, string]]
      : []),
    ...(c.homeLots.add || c.homeLots.change || c.homeLots.remove
      ? [[TOOL_WORDS.lots?.[pt ? 1 : 0] ?? "Lots", moves(c.homeLots)] as [string, string]]
      : []),
  ];
  const mb = (b: number) => (b / 1e6).toFixed(b < 1e5 ? 2 : 1);
  return (
    <div
      className="pointer-events-auto absolute inset-0 grid place-items-center p-3"
      style={{ background: "var(--scrim)" }}
    >
      <section
        className="cabinet w-[min(720px,100%)] max-h-[92vh] overflow-y-auto scroll-thin p-5 sm:p-7"
        role="dialog"
        aria-label={g.draft.name ? t("pubNamed", g.draft.name) : t("pubTitle")}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="title text-[26px]">{g.draft.name ? t("pubNamed", g.draft.name) : t("pubTitle")}</h2>
            <div className="zigzag w-48 mt-2" aria-hidden />
          </div>
          <button type="button" className="ghost-btn flex items-center gap-1" onClick={() => w?.god?.closePublish()}>
            <Icon name="close" size={13} /> esc
          </button>
        </div>
        <label className="block mt-5">
          <span className="mono text-[11px] uppercase tracking-[0.12em]" style={{ color: "var(--amber)" }}>
            {t("note")}
          </span>
          <input
            ref={input}
            className="field mt-1.5"
            maxLength={140}
            value={note}
            placeholder={t("notePh")}
            disabled={sending}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !problems.length) void w?.god?.publish(note);
              if (e.key === "Escape") w?.god?.closePublish();
            }}
          />
        </label>
        <div className="grid sm:grid-cols-[1fr_240px] gap-5 mt-5">
          <div>
            <div className="grid grid-cols-3 gap-x-4 gap-y-3">
              {stats.map(([k, v]) => (
                <div key={k}>
                  <p className="title text-[20px] normal-case tracking-normal">{v}</p>
                  <p className="mono text-[10px] uppercase tracking-[0.1em]" style={{ color: "var(--cream-dim)" }}>
                    {k}
                  </p>
                </div>
              ))}
            </div>
            <p className="grp mt-5">{t("checks")}</p>
            <ul className="mt-2 space-y-1.5 text-[13.5px]">
              {problems.length ? (
                problems.slice(0, 6).map((p) => (
                  <li key={p} className="flex gap-2">
                    <span style={{ color: "var(--rust)" }}>✕</span>
                    {p}
                  </li>
                ))
              ) : (
                <li className="flex gap-2">
                  <span style={{ color: "var(--good)" }}>✓</span>
                  {t("rulesOk")}
                </li>
              )}
              <li className="flex gap-2">
                <span style={{ color: sum.bytes > sum.maxBytes ? "var(--rust)" : "var(--good)" }}>
                  {sum.bytes > sum.maxBytes ? "✕" : "✓"}
                </span>
                {W.sizeMb[pt ? 1 : 0].replace("{mb}", mb(sum.bytes)).replace("{max}", mb(sum.maxBytes))}
              </li>
              {sum.issues.slice(0, 4).map((s) => (
                <li key={s} className="flex gap-2">
                  <span style={{ color: "var(--amber)" }}>!</span>
                  {s}
                </li>
              ))}
              {sum.standing > 0 && (
                <li className="flex gap-2">
                  <span style={{ color: "var(--amber)" }}>!</span>
                  {t("standing", sum.standing)}
                </li>
              )}
              {pub.state === "refused" && pub.reason && (
                <li className="flex gap-2" style={{ color: "var(--rust)" }}>
                  <span>!</span>
                  {pub.reason}
                </li>
              )}
            </ul>
          </div>
          <div>
            <ChangeMap chunks={sum.chunks} />
            <p className="text-[12px] mt-1.5" style={{ color: "var(--cream-dim)" }}>
              {t("where")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 mt-6">
          <p className="text-[12.5px]" style={{ color: "var(--cream-dim)" }}>
            {t("everyone")} {t("pubLeaves")}
          </p>
          <div className="flex gap-2">
            <button type="button" className="deck-btn" disabled={sending} onClick={() => w?.god?.closePublish()}>
              {t("cancel")}
            </button>
            <button
              type="button"
              className="deck-btn"
              aria-pressed
              disabled={sending || problems.length > 0 || sum.bytes > sum.maxBytes}
              onClick={() => void w?.god?.publish(note)}
            >
              <Icon name="publish" size={16} />
              {sending ? t("sending") : t("pubRev", g.rev + 1)}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

/** The Grounds drawn small (its ways and buildings), what changes outlined in the lamp's colour. */
function ChangeMap({ chunks }: { chunks: [number, number][] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const css = getComputedStyle(c);
    const col = (v: string) => css.getPropertyValue(v).trim();
    const S = c.width;
    const L = landBounds();
    const gw = L.x1 - L.x0;
    const gh = L.z1 - L.z0;
    const k = S / Math.max(gw, gh);
    const X = (x: number) => (x - L.x0) * k;
    const Z = (z: number) => (z - L.z0) * k;
    g.fillStyle = col("--paper");
    g.fillRect(0, 0, S, S);
    g.strokeStyle = col("--graphite");
    g.lineCap = "round";
    for (const w of WAYS) {
      g.lineWidth = Math.max(1, w.w * k);
      g.beginPath();
      for (const [i, [x, z]] of w.line.entries()) i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z));
      g.stroke();
    }
    g.fillStyle = col("--graphite");
    for (const b of BUILDINGS)
      g.fillRect(X(b.x0), Z(b.z0), Math.max(1, (b.x1 - b.x0) * k), Math.max(1, (b.z1 - b.z0) * k));
    g.fillStyle = col("--amber");
    g.strokeStyle = col("--amber-shade");
    g.lineWidth = 1;
    for (const [cx, cz] of chunks) {
      const x = X(cx * CHUNK);
      const z = Z(cz * CHUNK);
      const s = Math.max(3, CHUNK * k);
      g.globalAlpha = 0.55;
      g.fillRect(x, z, s, s);
      g.globalAlpha = 1;
      g.strokeRect(x, z, s, s);
    }
  }, [chunks]);
  return (
    <canvas
      ref={ref}
      width={240}
      height={240}
      className="w-full aspect-square rounded"
      style={{ border: "1px solid var(--edge-2)" }}
    />
  );
}

/** A building's own inside (plan 112): its storeys and things, and in to build it — once it's published (its space
 *  is the live world's). */
function InsideRow({ sel, label }: { sel: string | null; label: React.ReactNode }) {
  const t = useW();
  const w = useWorld();
  useHud((s) => s.mapVersion);
  const s = sel && w ? w.spaceOf(sel) : null;
  return (
    <div className="flex items-center gap-2">
      {label}
      {s ? (
        <>
          <span className="text-[11px] flex-1" style={{ color: "var(--cream-dim)" }}>
            {t("insideOf").replace("{f}", String(s.floors.length)).replace("{n}", String(s.things))}
          </span>
          <button
            type="button"
            className="ghost-btn h-[28px] px-2 mono text-[11px]"
            onClick={() => sel && w?.goInside(sel)}
          >
            {t("goInside")}
          </button>
        </>
      ) : (
        <span className="text-[11px]" style={{ color: "var(--cream-dim)" }}>
          {t("insideAfter")}
        </span>
      )}
    </div>
  );
}

// (plan 126) the Animals tool's panel: the kind of place, the species, how many, how far round; the picked one taken away
function AnimalsPanel({ g }: { g: GodState }) {
  const pt = useLang() === "pt";
  const w = useWorld();
  const a = g.animals;
  const [, bump] = useState(0);
  const set = (o: Partial<GodState["animals"]>) =>
    hud.set({ god: { ...hud.get().god, animals: { ...hud.get().god.animals, ...o } } });
  const KINDS: [GodState["animals"]["kind"], string, string][] = [
    ["herd", "Herd", "Bando"],
    ["den", "Den", "Toca"],
    ["nest", "Nest", "Ninho"],
    ["empty", "Keep empty", "Manter vazio"],
    // (plan 127, F3b) the dark's: a nest of God mode's own, out every day; a place kept clear of them
    ["dnest", "Dark nest", "Ninho do escuro"],
    ["dclear", "No dark nests", "Sem ninhos do escuro"],
  ];
  const picked = a.sel ? (w?.god?.animalPicked() ?? null) : null;
  const change = (o: Parameters<NonNullable<NonNullable<typeof w>["god"]>["changeAnimalPlace"]>[0]) => {
    w?.god?.changeAnimalPlace(o);
    bump((n) => n + 1);
  };
  const wild = ANIMAL_KINDS.filter((k) => ANIMALS[k].group !== "farm");
  return (
    <aside className="pointer-events-auto cabinet absolute top-16 right-3 w-64 p-3 flex flex-col gap-2 text-[13px]">
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className="deck-btn px-2 py-1"
          aria-pressed={a.layers.animals}
          onClick={() => set({ layers: { ...a.layers, animals: !a.layers.animals } })}
        >
          {pt ? `Animais (${a.inView.land + a.inView.placed})` : `Animals (${a.inView.land + a.inView.placed})`}
        </button>
        <button
          type="button"
          className="deck-btn px-2 py-1"
          aria-pressed={a.layers.dark}
          onClick={() => set({ layers: { ...a.layers, dark: !a.layers.dark } })}
        >
          {pt ? `O escuro (${a.inView.dark})` : `The dark (${a.inView.dark})`}
        </button>
      </div>
      <p className="opacity-70 text-[12px]">
        {pt
          ? `Perto da câmera: ${a.inView.land} da terra, ${a.inView.placed} postos; ${a.inView.dark} ninhos do escuro hoje.`
          : `Near the camera: ${a.inView.land} the land's own, ${a.inView.placed} placed; ${a.inView.dark} dark nests today.`}
      </p>
      <div className="flex flex-wrap gap-1">
        {KINDS.map(([k, en, ptw]) => (
          <button
            key={k}
            type="button"
            className="deck-btn px-2 py-1"
            aria-pressed={a.kind === k}
            onClick={() => set({ kind: k })}
          >
            {pt ? ptw : en}
          </button>
        ))}
      </div>
      {(a.kind === "herd" || a.kind === "den" || a.kind === "nest") && (
        <label className="flex flex-col gap-1">
          {pt ? "Espécie" : "Species"}
          <select
            className="input"
            value={a.species}
            onChange={(e) => set({ species: e.target.value as GodState["animals"]["species"] })}
          >
            {wild.map((k) => (
              <option key={k} value={k}>
                {ANIMALS[k].label[pt ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
      )}
      {(a.kind === "herd" || a.kind === "den" || a.kind === "nest" || a.kind === "dnest") && (
        <label className="flex flex-col gap-1">
          {pt
            ? `Quantos: ${a.kind === "dnest" ? Math.min(4, a.n) : a.n}`
            : `How many: ${a.kind === "dnest" ? Math.min(4, a.n) : a.n}`}
          <input
            type="range"
            min={1}
            max={a.kind === "dnest" ? 4 : 20}
            value={a.kind === "dnest" ? Math.min(4, a.n) : a.n}
            onChange={(e) => set({ n: Number(e.target.value) })}
          />
        </label>
      )}
      {(a.kind === "den" || a.kind === "nest") && (
        <label className="flex flex-col gap-1">
          {pt ? `Filhotes: ${a.young}` : `Young: ${a.young}`}
          <input
            type="range"
            min={0}
            max={6}
            value={a.young}
            onChange={(e) => set({ young: Number(e.target.value) })}
          />
        </label>
      )}
      {(a.kind === "empty" || a.kind === "den" || a.kind === "dclear") && (
        <label className="flex flex-col gap-1">
          {a.kind === "den"
            ? pt
              ? `Território: ${a.r} m`
              : `Territory: ${a.r} m`
            : pt
              ? `Raio: ${a.r} m`
              : `Radius: ${a.r} m`}
          <input
            type="range"
            min={10}
            max={600}
            step={10}
            value={a.r}
            onChange={(e) => set({ r: Number(e.target.value) })}
          />
        </label>
      )}
      <p className="opacity-70">
        {a.moving
          ? pt
            ? "Clique onde ele vai ficar (Esc: não mover)."
            : "Click where it goes (Esc: don't move it)."
          : pt
            ? "Clique no terreno para pôr; clique num lugar para escolher — os da terra também."
            : "Click the land to place; click a place to pick it — the land's own too."}
      </p>
      {picked && (
        <div className="flex flex-col gap-2 border-t border-white/15 pt-2">
          <p className="opacity-80">
            {picked.land ? (pt ? "Da terra: " : "The land's own: ") : ""}
            {picked.species
              ? ANIMALS[picked.species].label[pt ? 1 : 0]
              : picked.kind === "dclear"
                ? pt
                  ? "Sem ninhos"
                  : "Kept clear"
                : pt
                  ? "Ninho do escuro"
                  : "Dark nest"}
          </p>
          {picked.species && picked.kind !== "pen" && (
            <select
              className="input"
              value={picked.species}
              onChange={(e) => change({ species: e.target.value as AnimalKind })}
            >
              {wild.map((k) => (
                <option key={k} value={k}>
                  {ANIMALS[k].label[pt ? 1 : 0]}
                </option>
              ))}
            </select>
          )}
          {picked.kind !== "pen" && picked.kind !== "empty" && picked.kind !== "dclear" && (
            <label className="flex flex-col gap-1">
              {pt ? `Quantos: ${picked.n ?? 1}` : `How many: ${picked.n ?? 1}`}
              <input
                type="range"
                min={1}
                max={picked.kind === "dnest" ? 4 : 20}
                value={picked.n ?? 1}
                onChange={(e) => change({ n: Number(e.target.value) })}
              />
            </label>
          )}
          <div className="flex gap-1">
            <button
              type="button"
              className="deck-btn px-2 py-1"
              aria-pressed={a.moving}
              onClick={() => w?.god?.moveAnimalPlace()}
            >
              {pt ? "Mover" : "Move"}
            </button>
            <button type="button" className="deck-btn px-2 py-1" onClick={() => w?.god?.removeAnimalPlace()}>
              {pt ? "Tirar (Delete)" : "Take away (Delete)"}
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
