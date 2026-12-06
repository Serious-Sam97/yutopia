<?php

use App\Http\Controllers\AdminController;
use App\Http\Controllers\AnimalTrustController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\BiosController;
use App\Http\Controllers\CrimeController;
use App\Http\Controllers\DarkController;
use App\Http\Controllers\E2eController;
use App\Http\Controllers\GamesController;
use App\Http\Controllers\GroundsController;
use App\Http\Controllers\InternalController;
use App\Http\Controllers\InviteController;
use App\Http\Controllers\LawController;
use App\Http\Controllers\MoneyController;
use App\Http\Controllers\NpcBondsController;
use App\Http\Controllers\NpcsController;
use App\Http\Controllers\PerfController;
use App\Http\Controllers\PhoneController;
use App\Http\Controllers\SessionController;
use App\Http\Controllers\UploadsController;
use App\Http\Controllers\VortexOSController;
use App\Http\Controllers\WorldController;
use Illuminate\Support\Facades\Route;

// Yutopia's API. Everything is under /api (same origin as the client in production).
// A plain throttle:N,M counts per person across every route that uses the same
// numbers, so the busy ones (a disc's hundred pieces) have prefixes of their own.

Route::middleware('throttle:auth')->group(function () {
    Route::post('/login', [AuthController::class, 'login']);
    Route::post('/register', [AuthController::class, 'register']);
    Route::post('/forgot-password', [AuthController::class, 'forgotPassword']);
    Route::post('/reset-password', [AuthController::class, 'resetPassword']);
});

Route::middleware('throttle:api')->group(function () {
    Route::get('/config', [AuthController::class, 'config']);
    Route::get('/invites/{code}', [AuthController::class, 'invite'])->where('code', '[A-Za-z0-9]{8,40}');
});

Route::middleware(['auth:sanctum', 'throttle:api'])->group(function () {
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::post('/session', SessionController::class)->middleware('throttle:60,1,session');

    Route::get('/avatar', [WorldController::class, 'showAvatar']);
    Route::put('/avatar', [WorldController::class, 'updateAvatar']);
    Route::get('/setups', [WorldController::class, 'setups']);
    Route::post('/setups', [WorldController::class, 'saveSetup'])->middleware('throttle:30,1,setups');
    Route::delete('/setups/{setupId}', [WorldController::class, 'deleteSetup'])->whereNumber('setupId');
    // (plan 130 phase 12) house blueprints: a person's own
    Route::get('/blueprints', [WorldController::class, 'blueprints']);
    Route::post('/blueprints', [WorldController::class, 'saveBlueprint'])->middleware('throttle:20,1,blueprints');
    Route::delete('/blueprints/{blueprintId}', [WorldController::class, 'deleteBlueprint'])->whereNumber('blueprintId');
    Route::get('/members', [WorldController::class, 'members']);

    // VortexOS on the computers: sign in with Yutopia (a one-time code its backend redeems)
    Route::post('/vortexos/handoff', [VortexOSController::class, 'handoff'])->middleware('throttle:30,1,vortexos');

    // the game room: the cartridges and discs people bring, and the saves of what's played
    Route::get('/games', [GamesController::class, 'index']);
    Route::post('/games', [GamesController::class, 'store'])->middleware('throttle:20,1,games');
    Route::delete('/games/{gameId}', [GamesController::class, 'destroy'])->whereNumber('gameId');
    Route::get('/games/{gameId}/rom', [GamesController::class, 'rom'])->whereNumber('gameId')->middleware('throttle:60,1,rom');
    // bringing a game in chunks (discs: hundreds of MB, maybe a .cue and its tracks)
    Route::post('/games/uploads', [UploadsController::class, 'start'])->middleware('throttle:20,1,uploads');
    Route::get('/games/uploads/{uploadId}', [UploadsController::class, 'show']);
    Route::post('/games/uploads/{uploadId}/finish', [UploadsController::class, 'finish'])->middleware('throttle:20,1,uploads');
    Route::delete('/games/uploads/{uploadId}', [UploadsController::class, 'cancel']);
    // the disc console's BIOS (known retail dumps only)
    Route::get('/bios', [BiosController::class, 'index']);
    Route::post('/bios', [BiosController::class, 'store'])->middleware('throttle:20,1,bios');
    Route::get('/bios/{biosId}/file', [BiosController::class, 'file'])->whereNumber('biosId')->middleware('throttle:60,1,bios-file');
    Route::delete('/bios/{biosId}', [BiosController::class, 'destroy'])->whereNumber('biosId');
    Route::get('/saves/{game}', [GamesController::class, 'saveInfo']);
    Route::get('/saves/{game}/{kind}', [GamesController::class, 'saveFile'])->whereIn('kind', ['state', 'sram']);
    Route::post('/saves/{game}', [GamesController::class, 'putSave'])->middleware('throttle:60,1,saves');

    // (plan 144) my bank statement: the phone's Bank app
    Route::get('/money', [MoneyController::class, 'mine']);

    // god mode's edits to the Grounds as published (docs/plan/53-the-god-mode.md): everyone in lays them
    Route::get('/world/edits', [GroundsController::class, 'published']);

    // the e2e suite's fixtures (YUTOPIA_E2E=1 only)
    Route::post('/e2e/world', [E2eController::class, 'world']);

    Route::middleware('admin')->prefix('admin')->group(function () {
        // how the game runs for everyone (docs/plan/39-the-telemetry.md)
        Route::get('/perf/summary', [PerfController::class, 'summary']);
        Route::get('/perf/player/{user}', [PerfController::class, 'player'])->whereNumber('user');
        Route::get('/perf/spots', [PerfController::class, 'spots']);
        Route::get('/invites', [InviteController::class, 'index']);
        Route::post('/invites', [InviteController::class, 'store']);
        Route::delete('/invites/{invite}', [InviteController::class, 'destroy']);
        // Run the place (docs/plan/48-the-admin.md): everyone, a role, what admins did
        Route::get('/members', [AdminController::class, 'members']);
        Route::patch('/members/{user}', [AdminController::class, 'update'])->whereNumber('user');
        Route::get('/log', [AdminController::class, 'log']);
        // god mode (docs/plan/53-the-god-mode.md): my drafts (by name: plan 55), the history
        Route::get('/grounds/drafts', [GroundsController::class, 'drafts']);
        Route::post('/grounds/drafts', [GroundsController::class, 'createDraft'])->middleware('throttle:30,1,grounds-draft-new');
        Route::get('/grounds/drafts/{id}', [GroundsController::class, 'draft'])->whereNumber('id');
        Route::put('/grounds/drafts/{id}', [GroundsController::class, 'putDraft'])->whereNumber('id')->middleware('throttle:120,1,grounds-draft');
        Route::delete('/grounds/drafts/{id}', [GroundsController::class, 'deleteDraft'])->whereNumber('id');
        Route::get('/grounds/revisions', [GroundsController::class, 'revisions']);
        Route::get('/grounds/revisions/{rev}', [GroundsController::class, 'revision'])->whereNumber('rev');
        // the world's cast (docs/plan/120-god-mode-npcs.md): every NPC, the town's live on save
        Route::get('/npcs', [NpcsController::class, 'index']);
        Route::post('/npcs', [NpcsController::class, 'store'])->middleware('throttle:60,1,npcs-new');
        Route::put('/npcs/{npcKey}', [NpcsController::class, 'update'])->where('npcKey', '[a-z0-9][a-z0-9-]{0,39}')->middleware('throttle:240,1,npcs');
        Route::delete('/npcs/{npcKey}', [NpcsController::class, 'destroy'])->where('npcKey', '[a-z0-9][a-z0-9-]{0,39}');
        // the economy (docs/plan/144-the-jobs.md, phase 3b): its settings, everyone's money and its log, a pay
        Route::get('/economy', [MoneyController::class, 'economy']);
        Route::put('/economy', [MoneyController::class, 'putEconomy'])->middleware('throttle:60,1,economy');
        Route::get('/money', [MoneyController::class, 'ledger']);
        Route::post('/money/pay', [MoneyController::class, 'pay'])->middleware('throttle:60,1,money-pay');
    });
});

// a disc's pieces and files go out of the general ceiling (a disc alone is ~110 of them)
Route::middleware('auth:sanctum')->group(function () {
    Route::get('/games/{gameId}/files/{index}', [GamesController::class, 'file'])->whereNumber(['gameId', 'index'])->middleware('throttle:240,1,files');
    Route::put('/games/uploads/{uploadId}/{file}/{n}', [UploadsController::class, 'chunk'])->whereNumber(['file', 'n'])->middleware('throttle:600,1,chunks');
});

// the phone (docs/plan/21-cellphone.md): settings, contacts, threads, texts,
// photos, Vortex; photo files are signed URLs (an <img src> has no token)
Route::middleware(['auth:sanctum', 'throttle:api'])->prefix('phone')->group(function () {
    Route::get('/', [PhoneController::class, 'show']);
    Route::put('/', [PhoneController::class, 'update'])->middleware('throttle:60,1,phone');
    Route::get('/contacts', [PhoneController::class, 'contacts']);
    Route::post('/contacts', [PhoneController::class, 'addContact'])->middleware('throttle:30,1,contacts');
    Route::delete('/contacts/{userId}', [PhoneController::class, 'removeContact'])->whereNumber('userId');
    Route::get('/users/{userId}', [PhoneController::class, 'lookup'])->whereNumber('userId')->middleware('throttle:30,1,lookup');
    Route::get('/threads', [PhoneController::class, 'threads']);
    Route::post('/threads', [PhoneController::class, 'open'])->middleware('throttle:60,1,threads');
    Route::patch('/threads/{threadId}', [PhoneController::class, 'editThread'])->whereNumber('threadId');
    Route::delete('/threads/{threadId}/members/me', [PhoneController::class, 'leave'])->whereNumber('threadId');
    Route::get('/threads/{threadId}/messages', [PhoneController::class, 'messages'])->whereNumber('threadId');
    Route::post('/threads/{threadId}/messages', [PhoneController::class, 'send'])->whereNumber('threadId')->middleware('throttle:40,1,send');
    Route::post('/threads/{threadId}/read', [PhoneController::class, 'read'])->whereNumber('threadId');
    Route::post('/threads/{threadId}/typing', [PhoneController::class, 'typing'])->whereNumber('threadId')->middleware('throttle:40,1,typing');
    Route::post('/messages/{messageId}/react', [PhoneController::class, 'react'])->whereNumber('messageId')->middleware('throttle:60,1,react');
    Route::get('/calls', [PhoneController::class, 'calls']);
    Route::get('/photos', [PhoneController::class, 'photos']);
    Route::post('/photos', [PhoneController::class, 'upload'])->middleware('throttle:30,1,photos');
    Route::patch('/photos/{photoId}', [PhoneController::class, 'editPhoto'])->whereNumber('photoId');
    Route::post('/photos/{photoId}/keep', [PhoneController::class, 'keep'])->whereNumber('photoId')->middleware('throttle:30,1,keep');
    Route::delete('/photos/{photoId}', [PhoneController::class, 'deletePhoto'])->whereNumber('photoId');
    Route::post('/vortex', [PhoneController::class, 'vortexText'])->middleware('throttle:20,1,vortex');
    Route::post('/vortex/lines', [PhoneController::class, 'vortexLine'])->middleware('throttle:30,1,vortex-lines');
    Route::post('/vortex/call', [PhoneController::class, 'vortexCall'])->middleware('throttle:30,1,vortex-call');
});
Route::get('/photos/{photo}', [PhoneController::class, 'photoFile'])
    ->whereNumber('photo')->name('photo')->middleware('signed:relative');

// VortexOS's backend (signed with VORTEXOS_SHARED_SECRET, its own scheme)
Route::post('/internal/vortexos/handoff', [VortexOSController::class, 'redeem'])->middleware('throttle:60,1,vortexos-redeem');

// the world-server (HMAC-signed, see VerifyInternalSignature; never throttled)
Route::middleware('internal')->prefix('internal')->group(function () {
    Route::get('/ping', [InternalController::class, 'ping']);
    Route::get('/world', [InternalController::class, 'world']);
    Route::get('/members', [InternalController::class, 'members']);
    Route::post('/admin-log', [InternalController::class, 'adminLog']);
    Route::post('/world/seed', [InternalController::class, 'seed']);
    Route::put('/world/layout', [InternalController::class, 'layout']);
    Route::put('/world/structure', [InternalController::class, 'structure']);
    Route::put('/world/playlists', [InternalController::class, 'playlists']);
    // the Kart Park's record (docs/plan/46-the-karts.md): best lap, the last races, wins
    Route::put('/world/karts', [InternalController::class, 'karts']);
    // the Strike Park's ranks and stats by account (docs/plan/115-the-strike-park-again.md, phase 96)
    Route::put('/world/strike', [InternalController::class, 'strike']);
    // (plan 148) the builders': the trees cut (stumps, saplings) and the contracts on the board
    Route::put('/world/builder', [InternalController::class, 'builder']);
    // (plan 149) the detectives': the cases open, God mode's written cases
    Route::put('/world/detective', [InternalController::class, 'detective']);
    // the world's sound an admin set (docs/plan/63-the-steps.md): the steps' volume, who, when
    Route::put('/world/sound', [InternalController::class, 'sound']);
    // the weather as last saved (docs/plan/65-the-weather.md): the ground, when, an admin's call
    Route::put('/world/weather', [InternalController::class, 'weather']);
    Route::put('/world/vortex', [InternalController::class, 'putVortex']);
    // god mode (docs/plan/53-the-god-mode.md): an admin's draft (by its id), a revision, the next one
    Route::get('/grounds/drafts/{id}', [GroundsController::class, 'internalDraft'])->whereNumber('id');
    Route::get('/grounds/revisions/{rev}', [GroundsController::class, 'internalRevision'])->whereNumber('rev');
    Route::post('/grounds/revisions', [GroundsController::class, 'publish']);
    // the cast's town people, once (docs/plan/120-god-mode-npcs.md)
    Route::post('/npcs/seed', [NpcsController::class, 'seed']);
    // how the NPCs feel about people (docs/plan/123-npcs-alive.md): all of them, and the changed kept
    Route::get('/npc-bonds', [NpcBondsController::class, 'index']);
    Route::put('/npc-bonds', [NpcBondsController::class, 'put']);
    // the animals' trust (docs/plan/126-animal-life.md): a person's when they come, the changed kept
    Route::get('/animal-trust', [AnimalTrustController::class, 'index']);
    Route::put('/animal-trust', [AnimalTrustController::class, 'put']);
    // the dark (docs/plan/30-the-dark.md): the Grounds' loot, someone's pockets
    Route::put('/world/loot', [DarkController::class, 'loot']);
    Route::get('/survivors/{userId}', [DarkController::class, 'survivor'])->whereNumber('userId');
    Route::put('/survivors/{userId}', [DarkController::class, 'saveSurvivor'])->whereNumber('userId');
    // what the law keeps (docs/plan/169-police-in-depth.md, phase 1): someone's state, a booking on the record
    Route::get('/law/records', [LawController::class, 'records']);
    Route::post('/law/records', [LawController::class, 'record']);
    Route::get('/law/{userId}', [LawController::class, 'show'])->whereNumber('userId');
    Route::put('/law/{userId}', [LawController::class, 'put'])->whereNumber('userId');
    // what a criminal's work keeps (docs/plan/170-criminal-in-depth.md, phase 1): someone's hot cash and goods, the
    // town's day (wallets emptied, tills' cash left)
    Route::get('/crime/day/{day}', [CrimeController::class, 'day'])->whereNumber('day');
    Route::put('/crime/day/{day}', [CrimeController::class, 'putDay'])->whereNumber('day');
    Route::get('/crime/{userId}', [CrimeController::class, 'show'])->whereNumber('userId');
    Route::put('/crime/{userId}', [CrimeController::class, 'put'])->whereNumber('userId');
    // the jobs' ground (docs/plan/144-the-jobs.md): someone's wallet and jobs, a change of their money, their jobs
    Route::get('/money/{userId}', [MoneyController::class, 'show'])->whereNumber('userId');
    Route::post('/money', [MoneyController::class, 'change']);
    Route::put('/jobs/{userId}', [MoneyController::class, 'putJobs'])->whereNumber('userId');
    Route::put('/objects', [InternalController::class, 'upsertObject']);
    Route::delete('/objects/{uid}', [InternalController::class, 'deleteObject']);
    Route::post('/desk', [InternalController::class, 'desk']);
    Route::get('/spawn/{userId}', [InternalController::class, 'spawn'])->whereNumber('userId');
    Route::put('/spawn/{userId}', [InternalController::class, 'putSpawn'])->whereNumber('userId');
    Route::get('/last-spot/{userId}', [InternalController::class, 'lastSpot'])->whereNumber('userId');
    Route::put('/last-spots', [InternalController::class, 'putLastSpots']);
    Route::post('/perf-reports', [InternalController::class, 'perfReports']);
    Route::post('/presence', [InternalController::class, 'presence']);
    Route::post('/vortex', [InternalController::class, 'vortex']);
    Route::get('/games/{gameId}', [InternalController::class, 'game'])->whereNumber('gameId');
    Route::post('/phone/calls', [PhoneController::class, 'callLog']);
    // (plan 173) a job's person texts someone (their own thread)
    Route::post('/phone/npc-text', [PhoneController::class, 'npcText']);
    // the GPS: who someone's contacts are (only they see where someone sharing is)
    Route::get('/phone/contacts/{userId}', [PhoneController::class, 'contactIds'])->whereNumber('userId');
    // (plan 173) whom someone may ring: the same rule as a text (contacts, a conversation already, a group together)
    Route::get('/phone/reachable/{userId}', [PhoneController::class, 'reachableIds'])->whereNumber('userId');
    // pets belong to a person; those out in the world, everyone's (the world-server's start)
    Route::get('/pets-out', [InternalController::class, 'petsOut']);
    Route::prefix('pets/{userId}')->whereNumber('userId')->group(function () {
        Route::get('/', [InternalController::class, 'pets']);
        Route::post('/', [InternalController::class, 'createPet']);
        Route::put('/{petId}', [InternalController::class, 'savePet'])->whereNumber('petId');
        Route::delete('/{petId}', [InternalController::class, 'deletePet'])->whereNumber('petId');
    });
});
