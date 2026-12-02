// God mode's interface text (docs/plan/53-the-god-mode.md, EN · PT-BR), loaded with its chunk
// (world/god/controller.ts calls addStrings) so the world page stays within its budget. The tag
// over a body in god mode ("building") stays on the page: everyone sees it.
export const GOD_STRINGS = {
  godIn: ["God mode · only you see your draft until you publish", "Modo deus · só você vê seu rascunho até publicar"],
  godKept: ["“{name}” kept: {n} changes, for next time", "“{name}” guardado: {n} mudanças, para a próxima"],
  godSaved: ["Saved: {name}", "Salvo: {name}"],
  godDraftN: ["Draft {n}", "Rascunho {n}"],
  godDraftCopy: ["{name} · copy", "{name} · cópia"],
  godDraftFailed: ["The draft: {why}", "O rascunho: {why}"],
  godDraftGone: ["That draft couldn't be opened", "Esse rascunho não pôde ser aberto"],
  godDraftDeleted: ["Deleted: {name}", "Apagado: {name}"],
  godMerged: [
    "Revision {rev} was published: your draft is up to date with it. Where both changed the same thing, yours was kept: {what}.",
    "A revisão {rev} foi publicada: seu rascunho foi atualizado. Onde os dois mudaram a mesma coisa, o seu ficou: {what}.",
  ],
  godOverlap_height: ["the land in {n} chunks", "o terreno em {n} blocos"],
  godOverlap_paint: ["the paint in {n} chunks", "a pintura em {n} blocos"],
  godOverlap_trees: ["the trees in {n} chunks", "as árvores em {n} blocos"],
  godOverlap_ways: ["{n} ways", "{n} vias"],
  godOverlap_things: ["{n} things", "{n} coisas"],
  godOverlap_buildings: ["{n} buildings", "{n} prédios"],
  godOverlap_land: ["{n} pieces of land", "{n} pedaços de terra"],
  godPublished: ["Revision {rev} published: everyone has it now", "Revisão {rev} publicada: todos já a têm"],
  godSaveFailed: ["The draft couldn't be saved: try again", "O rascunho não pôde ser salvo: tente de novo"],
  godToolSoon: ["{tool} comes in the next phase of god mode", "{tool} chega na próxima fase do modo deus"],
  godWayLocked: [
    "{why}: it can be widened or lit, not moved nor taken away",
    "{why}: pode ser alargada ou iluminada, não movida nem tirada",
  ],
  godWayBlocked: ["Not there: {why}", "Não aí: {why}"],
  godThingLocked: ["{why}: it stays where it is", "{why}: fica onde está"],
  godThingBlocked: ["Not there: {why}", "Não aí: {why}"],
  godWayRemoved: ["{name} taken away (undo brings it back)", "{name} tirada (desfazer a traz de volta)"],
  godTool_select: ["Select", "Selecionar"],
  godTool_land: ["Land", "Terreno"],
  godTool_paint: ["Paint", "Pintar"],
  godTool_roads: ["Roads", "Vias"],
  godTool_nature: ["Nature", "Natureza"],
  godTool_things: ["Things", "Coisas"],
  godTool_buildings: ["Buildings", "Prédios"],
  godTool_grow: ["Grow", "Crescer"],
  godTool_vehicles: ["Vehicles", "Veículos"],
  godTool_bridges: ["Bridges", "Pontes"],
  godTool_npcs: ["NPCs", "NPCs"],
  godBridgeOnWay: [
    "A bridge goes on a road, a street or a trail: click on one where it starts",
    "Uma ponte vai numa estrada, rua ou trilha: clique numa onde ela começa",
  ],
  godBridgeNoRoom: [
    "No room for a bridge there: {n} m at least, not over another",
    "Não cabe uma ponte aí: {n} m no mínimo, sem passar por cima de outra",
  ],
  godVehicleInUse: [
    "Someone's in it: it can be picked once it's parked",
    "Tem alguém nele: dá para pegar quando estiver estacionado",
  ],
  godVehicleOwned: [
    "Someone's own: it can be moved, not changed nor taken away",
    "É de alguém: dá para mover, não mudar nem tirar",
  ],
  godVehicleOff: ["off the land", "fora do terreno"],
  godVehicleWater: ["in the water", "na água"],
  godVehicleBuilding: ["in a building", "dentro de um prédio"],
  godVehicleOther: ["another vehicle stands there", "já tem outro veículo aí"],
  godLandBlocked: ["No land there: {why}", "Sem terra aí: {why}"],
  godLandStays: ["It stays: {why}", "Ele fica: {why}"],
  // (plan 121) the NPCs tool
  godNpcOff: ["off the land", "fora do terreno"],
  godNpcWater: ["in the water", "na água"],
  godNpcBuilding: [
    "inside a building's walls (pick its storey to put them in it)",
    "dentro das paredes de um prédio (escolha o andar dele para colocar lá dentro)",
  ],
  godNpcFloorOff: ["off this floor", "fora deste andar"],
  godNpcPlaced: ["{name} placed: publish to put them in the world", "{name} colocado: publique para pôr no mundo"],
  godNpcNoHome: [
    "Not a home: click a town building you can walk into",
    "Não é uma casa: clique num prédio da cidade em que dá para entrar",
  ],
  godNpcHome: ["{name} lives in {home} now", "{name} agora mora em {home}"],
  godNpcNoWork: [
    "Not a workplace: click inside a town building's storey (pick the storey first) or a building you can walk into",
    "Não é um trabalho: clique dentro do andar de um prédio da cidade (escolha o andar antes) ou num prédio em que dá para entrar",
  ],
  godNpcWork: ["{name} works at {work} now ({job})", "{name} agora trabalha em {work} ({job})"],
  godNpcVortex: ["Vortex keeps his own ways: he isn't placed", "O Vortex continua com o jeito dele: não é colocado"],
  godNpcCastFailed: ["The cast couldn't be loaded", "Não deu para carregar o elenco"],
  // (plan 143) drivers
  godNpcNoCar: [
    "Not a vehicle: click a car placed in God mode (or one of the town's)",
    "Não é um veículo: clique num carro colocado no Modo Deus (ou num da cidade)",
  ],
  godNpcNeedBus: [
    "A bus driver drives a bus: place one with Vehicles first",
    "Motorista de ônibus dirige ônibus: coloque um em Veículos antes",
  ],
  godNpcNoBus: ["A bus goes to a bus driver", "Ônibus é para motorista de ônibus"],
  godNpcCarTaken: ["{name} drives that one", "{name} já dirige esse"],
  godNpcCar: ["{name} drives {car} now", "{name} agora dirige {car}"],
  godNpcNoRoad: ["Not a road: click a road or street", "Não é uma rua: clique numa estrada ou rua"],
} as const;

export type GodKey = keyof typeof GOD_STRINGS;
