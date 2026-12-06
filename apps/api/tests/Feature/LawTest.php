<?php

use App\Models\User;
use App\Models\World;
use Illuminate\Support\Facades\DB;

// What the law keeps (docs/plan/169-police-in-depth.md, phase 1, F11a): the world server's alone; someone's state
// kept as sent and gone when there's nothing on them; a booking on the record once; the priors of the week.
it('keeps the law\'s state for the world server, and a booking once', function () {
    World::current();
    $bia = User::factory()->create();
    $this->getJson("/api/internal/law/{$bia->id}")->assertUnauthorized();
    internalCall($this, 'GET', "/api/internal/law/{$bia->id}")->assertOk()->assertJsonPath('state', null)->assertJsonPath('priors', 0);

    // wanted, then gone from the world: the stars and what for are kept
    $wanted = ['stars' => 3, 'charges' => ['theft', 'officer'], 'jailLeft' => 0, 'booked' => null, 'strikes' => 0, 'strikeDay' => 0, 'firedTill' => 0];
    internalCall($this, 'PUT', "/api/internal/law/{$bia->id}", $wanted)->assertOk()->assertJsonPath('kept', true);
    internalCall($this, 'GET', "/api/internal/law/{$bia->id}")->assertOk()
        ->assertJsonPath('state.stars', 3)->assertJsonPath('state.charges', ['theft', 'officer'])->assertJsonPath('state.jailLeft', 0);

    // booked: the cell's time left (not a clock: what's left of it), the booking on the record — once
    $at = 1_800_000_000_000;
    $booked = ['by' => 'Ana', 'charges' => ['theft', 'officer'], 'stars' => 3];
    internalCall($this, 'PUT', "/api/internal/law/{$bia->id}", ['stars' => 0, 'charges' => [], 'jailLeft' => 90_000, 'booked' => $booked] + $wanted)->assertOk();
    $rec = ['op' => "book:{$bia->id}:{$at}", 'user' => $bia->id, 'name' => 'Bia', 'charges' => ['theft', 'officer'], 'stars' => 3, 'officer' => 'Ana', 'at' => $at];
    internalCall($this, 'POST', '/api/internal/law/records', $rec)->assertOk()->assertJsonPath('repeat', false);
    internalCall($this, 'POST', '/api/internal/law/records', $rec)->assertOk()->assertJsonPath('repeat', true);
    expect(DB::table('law_records')->count())->toBe(1);
    internalCall($this, 'GET', "/api/internal/law/{$bia->id}?now=".($at + 1000))->assertOk()
        ->assertJsonPath('state.stars', 0)->assertJsonPath('state.jailLeft', 90_000)->assertJsonPath('state.booked.by', 'Ana')->assertJsonPath('priors', 1);
    // (the same number hours later: nothing ran while they were away — the world counts it down, not the calendar)
    internalCall($this, 'GET', "/api/internal/law/{$bia->id}?now=".($at + 6 * 3600_000))->assertJsonPath('state.jailLeft', 90_000);
    // (a prior older than a week isn't one)
    internalCall($this, 'GET', "/api/internal/law/{$bia->id}?now=".($at + 8 * 24 * 3600_000))->assertJsonPath('priors', 0);
    internalCall($this, 'GET', '/api/internal/law/records')->assertOk()->assertJsonCount(1, 'records')
        ->assertJsonPath('records.0.name', 'Bia')->assertJsonPath('records.0.by', 'Ana')->assertJsonPath('records.0.uid', $bia->id);

    // out, nothing on them: no row
    internalCall($this, 'PUT', "/api/internal/law/{$bia->id}", ['stars' => 0, 'charges' => [], 'jailLeft' => 0, 'booked' => null] + $wanted)->assertOk();
    expect(DB::table('law_state')->count())->toBe(0);

    // the badge: strikes of a day, fired till
    internalCall($this, 'PUT', "/api/internal/law/{$bia->id}", ['strikes' => 3, 'strikeDay' => 20_800, 'firedTill' => $at + 86_400_000, 'stars' => 0, 'charges' => [], 'jailLeft' => 0, 'booked' => null])->assertOk();
    internalCall($this, 'GET', "/api/internal/law/{$bia->id}")->assertJsonPath('state.strikes', 3)->assertJsonPath('state.firedTill', $at + 86_400_000);

    // checked: stars out of bounds, a charge that isn't a word; someone who isn't there: not kept
    internalCall($this, 'PUT', "/api/internal/law/{$bia->id}", ['stars' => 9] + $wanted)->assertUnprocessable();
    internalCall($this, 'PUT', "/api/internal/law/{$bia->id}", ['charges' => ['DROP TABLE']] + $wanted)->assertUnprocessable();
    internalCall($this, 'PUT', '/api/internal/law/999999', $wanted)->assertOk()->assertJsonPath('kept', false);
});
