<?php

namespace App\Http\Controllers;

use App\Models\Avatar;
use App\Models\HouseBlueprint;
use App\Models\Setup;
use App\Models\User;
use App\Services\Avatars;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

// People's own things in the world: their look, their saved build-mode setups,
// and who's around to hand a room or a desk to.
class WorldController extends Controller
{
    public function __construct(private readonly Avatars $avatars) {}

    public function showAvatar(Request $request): JsonResponse
    {
        $user = $request->user();

        // (`saved`: a look of their own yet — plan 138 F9: a new player's first is made at /create)
        return response()->json([
            'avatar' => $this->avatars->own($user),
            'saved' => Avatar::where('user_id', $user->id)->exists(),
        ]);
    }

    public function updateAvatar(Request $request): JsonResponse
    {
        $hex = ['required', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'];
        $slug = ['required', 'string', 'alpha_dash', 'max:24'];
        $layers = $request->validate([
            'body' => $slug, 'skin' => $hex, 'hair' => $slug, 'hairColor' => $hex,
            'top' => $slug, 'topColor' => $hex, 'bottom' => $slug, 'bottomColor' => $hex,
            'accessory' => $slug, 'accessoryColor' => $hex,
            // drawing style: Ligne claire only now — City-pop (from a browser
            // still open on the old editor) is taken and saved as Ligne claire
            'style' => ['sometimes', 'string', 'in:citypop,ligne'],
            // the man or the woman (neutral retired 2026-11-27)
            'gender' => ['sometimes', 'string', 'in:feminine,masculine'],
            // glasses, one more thing (scarf, earrings…) and shoes have slots of their own
            'eyewear' => ['sometimes', ...$slug], 'eyewearColor' => ['sometimes', ...$hex],
            'extra' => ['sometimes', ...$slug], 'extraColor' => ['sometimes', ...$hex],
            'shoes' => ['sometimes', ...$slug], 'shoesColor' => ['sometimes', ...$hex],
            // facial hair, in the hair's colour
            'beard' => ['sometimes', ...$slug],
            // how they walk (plan 58, 4e): calm, bouncy, heavy
            'gait' => ['sometimes', ...$slug],
            // on a board, the foot forward (plan 103): regular, goofy
            'stance' => ['sometimes', ...$slug],
            // the wardrobe's second set (docs/plan/60): a layer over the top, each garment's pattern
            // and its second colour, the shoes' second colour
            'outer' => ['sometimes', ...$slug], 'outerColor' => ['sometimes', ...$hex],
            'topPattern' => ['sometimes', ...$slug], 'topColor2' => ['sometimes', ...$hex],
            'bottomPattern' => ['sometimes', ...$slug], 'bottomColor2' => ['sometimes', ...$hex],
            'outerPattern' => ['sometimes', ...$slug], 'outerColor2' => ['sometimes', ...$hex],
            'shoesColor2' => ['sometimes', ...$hex],
            // the face and age on the new body (plan 131): empty — from their name — or 24 numbers (−9…9; plan 138: the
            // face.s axes to ±18, the client keeps each to its reach; plan 139: up to 31 more, the parts. shapes)
            'face' => ['sometimes', 'nullable', 'string', 'regex:/^-?[0-9]{1,2}(,-?[0-9]{1,2}){21},-?[0-9],-?[0-9](,-?[0-9]{1,2}){0,31}$/'],
            // (plan 138 F5) the build as one slider −10…10 and the height −8…8 (%): empty — as `body` has it, their own
            'weight' => ['sometimes', 'nullable', 'string', 'regex:/^(-?([0-9]|10))?$/'],
            'height' => ['sometimes', 'nullable', 'string', 'regex:/^(-?[0-8])?$/'],
            // (plan 138 F6) up to five named outfits: the clothes and accessories of each (Avatars::OUTFIT), and the one worn
            'outfits' => ['sometimes', 'array', 'max:5'],
            'outfits.*.name' => ['required', 'string', 'max:24'],
            'outfits.*.look' => ['required', 'array'],
            'outfit' => ['sometimes', 'integer', 'min:0', 'max:4'],
        ]);
        $layers['face'] ??= '';
        $layers['weight'] ??= '';
        $layers['height'] ??= '';
        if (isset($layers['outfits'])) {
            $layers['outfits'] = Avatars::outfits($layers['outfits']);
        }
        $layers['style'] = 'ligne';
        $user = $request->user();
        // (plan 138 F6: a look saved without its outfits keeps the ones saved before)
        $had = Avatar::where('user_id', $user->id)->first()?->layers ?? [];
        foreach (['outfits', 'outfit'] as $k) {
            if (! array_key_exists($k, $layers) && array_key_exists($k, $had)) {
                $layers[$k] = $had[$k];
            }
        }
        Avatar::updateOrCreate(['user_id' => $user->id], ['layers' => $layers]);

        return response()->json(['avatar' => $this->avatars->own($user)]);
    }

    // "My setups": groups of things saved in build mode, placed again anywhere.
    // The world checks every placement as usual; this only keeps the list.
    public function setups(Request $request): JsonResponse
    {
        $list = Setup::where('user_id', $request->user()->id)->latest('id')->get(['id', 'name', 'items']);

        return response()->json(['setups' => $list]);
    }

    public function saveSetup(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:40'],
            'items' => ['required', 'array', 'min:1', 'max:40'],
            'items.*.kind' => ['required', 'string', 'alpha_dash', 'max:32'],
            'items.*.dx' => ['required', 'numeric', 'between:0,16'],
            'items.*.dy' => ['required', 'numeric', 'between:0,16'],
            'items.*.yaw' => ['required', 'numeric', 'between:-7,7'],
            'items.*.props' => ['sometimes', 'nullable', 'array'],
        ]);
        abort_if(strlen(json_encode($data['items'])) > 16000, 422, 'That setup is too big.');
        $user = $request->user();
        abort_if(Setup::where('user_id', $user->id)->count() >= Setup::MAX, 422, 'You have plenty of setups already.');
        $items = array_map(fn (array $i) => [
            'kind' => $i['kind'], 'dx' => $i['dx'], 'dy' => $i['dy'], 'yaw' => $i['yaw'], 'props' => $i['props'] ?? null,
        ], $data['items']);
        $setup = Setup::create(['user_id' => $user->id, 'name' => trim($data['name']), 'items' => $items]);

        return response()->json(['setup' => $setup->only(['id', 'name', 'items'])], 201);
    }

    public function deleteSetup(Request $request, int $setupId): JsonResponse
    {
        Setup::where('user_id', $request->user()->id)->findOrFail($setupId)->delete();

        return response()->json(['ok' => true]);
    }

    // (plan 130 phase 12) A person's house blueprints: listed (names and sizes; one asked for whole), saved, deleted.
    public function blueprints(Request $request): JsonResponse
    {
        $list = HouseBlueprint::where('user_id', $request->user()->id)->latest('id')->get(['id', 'name', 'data', 'created_at']);

        return response()->json(['blueprints' => $list]);
    }

    public function saveBlueprint(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:40'],
            'data' => ['required', 'array'],
            'data.v' => ['required', 'integer'],
            'data.w' => ['required', 'numeric', 'between:1,200'],
            'data.d' => ['required', 'numeric', 'between:1,200'],
            'data.found' => ['required', 'numeric', 'between:0,2'],
            'data.storeys' => ['required', 'array', 'min:1', 'max:8'],
            'data.things' => ['present', 'array', 'max:2000'],
        ]);
        abort_if(strlen(json_encode($data['data'])) > HouseBlueprint::MAX_BYTES, 422, 'That house is too big to save.');
        $user = $request->user();
        abort_if(HouseBlueprint::where('user_id', $user->id)->count() >= HouseBlueprint::MAX, 422, 'You have plenty of blueprints already.');
        $bp = HouseBlueprint::create(['user_id' => $user->id, 'name' => trim($data['name']), 'data' => $data['data']]);

        return response()->json(['blueprint' => $bp->only(['id', 'name', 'data'])], 201);
    }

    public function deleteBlueprint(Request $request, int $blueprintId): JsonResponse
    {
        HouseBlueprint::where('user_id', $request->user()->id)->findOrFail($blueprintId)->delete();

        return response()->json(['ok' => true]);
    }

    // People who can be given a room or a desk: everyone with an account.
    public function members(): JsonResponse
    {
        $people = User::orderBy('name')->limit(2000)->get(['id', 'name'])->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name]);

        return response()->json(['members' => $people]);
    }
}
