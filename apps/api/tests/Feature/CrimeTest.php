<?php

use App\Models\User;
use App\Models\World;
use Illuminate\Support\Facades\DB;

// What a criminal's work keeps (docs/plan/170-criminal-in-depth.md, phase 1, F11a): the world server's alone; hot
// cash and goods kept as sent, gone when there's nothing; the town's day kept by day, yesterday's dropped.
it('keeps hot cash, goods and the town\'s day for the world server', function () {
    World::current();
    $bia = User::factory()->create();
    $this->getJson("/api/internal/crime/{$bia->id}")->assertUnauthorized();
    internalCall($this, 'GET', "/api/internal/crime/{$bia->id}")->assertOk()->assertJsonPath('state', null);

    $at = 1_800_000_000_000;
    $state = ['hot' => 340, 'hotAt' => $at, 'goods' => [['kind' => 'watch', 'n' => 80, 'at' => $at], ['kind' => 'phone', 'n' => 45, 'at' => $at + 5]]];
    internalCall($this, 'PUT', "/api/internal/crime/{$bia->id}", $state)->assertOk()->assertJsonPath('kept', true);
    internalCall($this, 'GET', "/api/internal/crime/{$bia->id}")->assertOk()
        ->assertJsonPath('state.hot', 340)->assertJsonPath('state.hotAt', $at)
        ->assertJsonPath('state.goods.0.kind', 'watch')->assertJsonPath('state.goods.1.n', 45);
    // goods alone are kept; nothing at all: no row
    internalCall($this, 'PUT', "/api/internal/crime/{$bia->id}", ['hot' => 0, 'hotAt' => 0, 'goods' => [$state['goods'][0]]])->assertOk();
    internalCall($this, 'GET', "/api/internal/crime/{$bia->id}")->assertJsonPath('state.hot', 0)->assertJsonCount(1, 'state.goods');
    internalCall($this, 'PUT', "/api/internal/crime/{$bia->id}", ['hot' => 0, 'hotAt' => 0, 'goods' => []])->assertOk();
    expect(DB::table('crime_state')->count())->toBe(0);
    // checked: a kind that isn't a word, hot out of bounds; someone who isn't there: not kept
    internalCall($this, 'PUT', "/api/internal/crime/{$bia->id}", ['hot' => 1, 'hotAt' => 0, 'goods' => [['kind' => 'DROP TABLE', 'n' => 1, 'at' => 0]]])->assertUnprocessable();
    internalCall($this, 'PUT', "/api/internal/crime/{$bia->id}", ['hot' => -5, 'hotAt' => 0, 'goods' => []])->assertUnprocessable();
    internalCall($this, 'PUT', '/api/internal/crime/999999', $state)->assertOk()->assertJsonPath('kept', false);

    // the town's day: wallets emptied, tills' cash left — by the day; a new day drops the old
    internalCall($this, 'GET', '/api/internal/crime/day/20800')->assertOk()->assertJsonPath('wallets', []);
    internalCall($this, 'PUT', '/api/internal/crime/day/20800', ['wallets' => ['town:baker', 'town:baker', 'cast:12'], 'tills' => ['market' => 120, 'bar' => 0]])->assertOk();
    internalCall($this, 'GET', '/api/internal/crime/day/20800')->assertOk()
        ->assertJsonPath('wallets', ['town:baker', 'cast:12'])->assertJsonPath('tills.market', 120)->assertJsonPath('tills.bar', 0);
    internalCall($this, 'PUT', '/api/internal/crime/day/20801', ['wallets' => [], 'tills' => []])->assertOk();
    expect(DB::table('crime_days')->count())->toBe(1);
    internalCall($this, 'GET', '/api/internal/crime/day/20800')->assertJsonPath('wallets', []);
    internalCall($this, 'PUT', '/api/internal/crime/day/20801', ['wallets' => ['x y'], 'tills' => []])->assertUnprocessable();
    internalCall($this, 'PUT', '/api/internal/crime/day/20801', ['wallets' => [], 'tills' => ['bad key' => 3]])->assertUnprocessable();
});
