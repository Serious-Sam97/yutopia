<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

// What a criminal's work keeps (docs/plan/170-criminal-in-depth.md, phase 1, F11a), the world server's: someone's hot
// cash and goods when they come, and as they change; the town's day — the wallets emptied, each till's cash left — read
// when the world wakes and written as it changes (older days dropped).
class CrimeController extends Controller
{
    public const KIND = '/^[a-z]{2,16}$/';

    public const KEY = '/^[A-Za-z0-9:_.-]{1,64}$/';

    public function show(int $userId): JsonResponse
    {
        $s = DB::table('crime_state')->where('user_id', $userId)->first();

        return response()->json(['state' => $s ? [
            'hot' => (int) $s->hot,
            'hotAt' => (int) $s->hot_at,
            'goods' => json_decode($s->goods, true) ?: [],
        ] : null]);
    }

    public function put(Request $request, int $userId): JsonResponse
    {
        $data = $request->validate([
            'hot' => ['required', 'integer', 'between:0,1000000'],
            'hotAt' => ['required', 'integer', 'min:0'],
            'goods' => ['present', 'array', 'max:40'],
            'goods.*.kind' => ['required', 'string', 'regex:'.self::KIND],
            'goods.*.n' => ['required', 'integer', 'between:0,100000'],
            'goods.*.at' => ['required', 'integer', 'min:0'],
        ]);
        if (! DB::table('users')->where('id', $userId)->exists()) {
            return response()->json(['kept' => false]);
        }
        // (nothing on them: no row kept)
        if (! $data['hot'] && ! $data['goods']) {
            DB::table('crime_state')->where('user_id', $userId)->delete();

            return response()->json(['kept' => true]);
        }
        $goods = array_map(fn ($g) => ['kind' => $g['kind'], 'n' => (int) $g['n'], 'at' => (int) $g['at']], array_values($data['goods']));
        DB::table('crime_state')->updateOrInsert(['user_id' => $userId], [
            'hot' => $data['hot'],
            'hot_at' => $data['hotAt'],
            'goods' => json_encode($goods),
            'updated_at' => now(),
            'created_at' => now(),
        ]);

        return response()->json(['kept' => true]);
    }

    public function day(int $day): JsonResponse
    {
        $d = DB::table('crime_days')->where('day', $day)->first();

        return response()->json([
            'wallets' => $d ? (json_decode($d->wallets, true) ?: []) : [],
            'tills' => $d ? (object) (json_decode($d->tills, true) ?: []) : (object) [],
        ]);
    }

    public function putDay(Request $request, int $day): JsonResponse
    {
        $data = $request->validate([
            'wallets' => ['present', 'array', 'max:2000'],
            'wallets.*' => ['string', 'regex:'.self::KEY],
            'tills' => ['present', 'array', 'max:400'],
            'tills.*' => ['integer', 'between:0,100000'],
        ]);
        foreach (array_keys($data['tills']) as $k) {
            abort_unless(preg_match(self::KEY, (string) $k) === 1, 422);
        }
        DB::table('crime_days')->where('day', '<', $day)->delete();
        DB::table('crime_days')->updateOrInsert(['day' => $day], [
            'wallets' => json_encode(array_values(array_unique($data['wallets']))),
            'tills' => json_encode((object) $data['tills']),
            'updated_at' => now(),
            'created_at' => now(),
        ]);

        return response()->json(['kept' => true]);
    }
}
