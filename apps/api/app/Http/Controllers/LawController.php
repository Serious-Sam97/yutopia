<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

// What the law keeps (docs/plan/169-police-in-depth.md, phase 1, F11a), the world server's: someone's state when they
// come (their stars and what for, the cell's time left, the badge's strikes and fired till) with their priors this
// week; the state as it changes; a booking on the record, once by its op; the last bookings for the station's board.
class LawController extends Controller
{
    public const CHARGE = '/^[a-z]{2,16}$/';

    /** a week, ms: the priors that lengthen a cell's time */
    public const PRIORS_MS = 7 * 24 * 3600 * 1000;

    public function show(Request $request, int $userId): JsonResponse
    {
        $s = DB::table('law_state')->where('user_id', $userId)->first();
        $now = (int) $request->query('now', (string) (int) (microtime(true) * 1000));

        return response()->json([
            'state' => $s ? [
                'stars' => (int) $s->stars,
                'charges' => json_decode($s->charges, true) ?: [],
                'jailLeft' => (int) $s->jail_left,
                'booked' => $s->booked ? json_decode($s->booked, true) : null,
                'strikes' => (int) $s->strikes,
                'strikeDay' => (int) $s->strike_day,
                'firedTill' => (int) $s->fired_till,
            ] : null,
            'priors' => DB::table('law_records')->where('user_id', $userId)->where('at', '>', $now - self::PRIORS_MS)->count(),
        ]);
    }

    public function put(Request $request, int $userId): JsonResponse
    {
        $data = $request->validate([
            'stars' => ['required', 'integer', 'between:0,5'],
            'charges' => ['present', 'array', 'max:6'],
            'charges.*' => ['string', 'regex:'.self::CHARGE],
            'jailLeft' => ['required', 'integer', 'between:0,3600000'],
            'booked' => ['present', 'nullable', 'array'],
            'booked.by' => ['required_with:booked', 'string', 'max:64'],
            'booked.charges' => ['required_with:booked', 'array', 'max:6'],
            'booked.charges.*' => ['string', 'regex:'.self::CHARGE],
            'booked.stars' => ['required_with:booked', 'integer', 'between:0,5'],
            'strikes' => ['required', 'integer', 'between:0,9'],
            'strikeDay' => ['required', 'integer'],
            'firedTill' => ['required', 'integer', 'min:0'],
        ]);
        // (someone gone meanwhile: theirs not written)
        if (! DB::table('users')->where('id', $userId)->exists()) {
            return response()->json(['kept' => false]);
        }
        $row = [
            'stars' => $data['stars'],
            'charges' => json_encode(array_values($data['charges'])),
            'jail_left' => $data['jailLeft'],
            'booked' => $data['booked'] ? json_encode($data['booked']) : null,
            'strikes' => $data['strikes'],
            'strike_day' => $data['strikeDay'],
            'fired_till' => $data['firedTill'],
            'updated_at' => now(),
        ];
        // (nothing on them: no row kept)
        if (! $row['stars'] && ! $row['jail_left'] && ! $row['strikes'] && ! $row['fired_till']) {
            DB::table('law_state')->where('user_id', $userId)->delete();

            return response()->json(['kept' => true]);
        }
        DB::table('law_state')->updateOrInsert(['user_id' => $userId], $row + ['created_at' => now()]);

        return response()->json(['kept' => true]);
    }

    /** A booking on the record — once: the same op again is the same row. */
    public function record(Request $request): JsonResponse
    {
        $data = $request->validate([
            'op' => ['required', 'string', 'regex:/^[A-Za-z0-9:_.-]{4,64}$/'],
            'user' => ['required', 'integer', 'min:1'],
            'name' => ['required', 'string', 'max:64'],
            'charges' => ['required', 'array', 'min:1', 'max:6'],
            'charges.*' => ['string', 'regex:'.self::CHARGE],
            'stars' => ['required', 'integer', 'between:1,5'],
            'officer' => ['required', 'string', 'max:64'],
            'at' => ['required', 'integer', 'min:0'],
        ]);
        if (! DB::table('users')->where('id', $data['user'])->exists()) {
            return response()->json(['kept' => false]);
        }
        $new = DB::table('law_records')->insertOrIgnore([
            'op' => $data['op'],
            'user_id' => $data['user'],
            'name' => $data['name'],
            'charges' => json_encode(array_values($data['charges'])),
            'stars' => $data['stars'],
            'officer' => $data['officer'],
            'at' => $data['at'],
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return response()->json(['kept' => true, 'repeat' => $new === 0]);
    }

    /** The last bookings (the station's board, the MDT's records): the newest last. */
    public function records(): JsonResponse
    {
        $rows = DB::table('law_records')->orderByDesc('at')->limit(60)->get(['user_id', 'name', 'charges', 'stars', 'officer', 'at']);

        return response()->json(['records' => $rows->reverse()->map(fn ($r) => [
            'uid' => (int) $r->user_id,
            'name' => (string) $r->name,
            'charges' => json_decode($r->charges, true) ?: [],
            'stars' => (int) $r->stars,
            'by' => (string) $r->officer,
            'at' => (int) $r->at,
        ])->values()]);
    }
}
