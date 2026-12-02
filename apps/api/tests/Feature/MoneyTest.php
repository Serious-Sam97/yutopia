<?php

use App\Models\AdminAction;
use App\Models\JobRank;
use App\Models\MoneyLog;
use App\Models\User;
use App\Models\Wallet;
use App\Models\World;

// The jobs' ground (docs/plan/144-the-jobs.md): money moved only by the world-server (or an admin), never below zero,
// every move logged; someone's jobs kept; the economy's settings an admin's.

function economy(array $over = []): array
{
    return array_replace_recursive([
        'pay' => ['transport' => 1, 'police' => 1, 'criminal' => 1, 'builder' => 1, 'detective' => 1],
        'rankBonus' => 1,
        'drop' => ['on' => true, 'share' => 0.25],
        'costs' => [
            'build' => ['on' => false, 'materials' => true, 'money' => false, 'builderOff' => 0.25],
            'fines' => ['on' => false, 'perStar' => 250],
            'clinic' => ['on' => false, 'fee' => 100],
            'shops' => ['on' => false],
        ],
    ], $over);
}

it('starts everyone at nothing, pays, moves cash to the bank and logs each move', function () {
    $ana = User::factory()->create();
    internalCall($this, 'GET', "/api/internal/money/{$ana->id}")->assertOk()
        ->assertJsonPath('wallet', ['cash' => 0, 'bank' => 0])->assertJsonPath('jobs', []);

    internalCall($this, 'POST', '/api/internal/money', ['user_id' => $ana->id, 'cash' => 0, 'bank' => 500, 'why' => 'pay:detective', 'detail' => 'a case'])
        ->assertOk()->assertJsonPath('wallet', ['cash' => 0, 'bank' => 500]);
    // (the ATM: 200 out of the bank into her hand)
    internalCall($this, 'POST', '/api/internal/money', ['user_id' => $ana->id, 'cash' => 200, 'bank' => -200, 'why' => 'atm'])
        ->assertOk()->assertJsonPath('wallet', ['cash' => 200, 'bank' => 300]);

    $log = MoneyLog::where('user_id', $ana->id)->orderBy('id')->get();
    expect($log)->toHaveCount(2);
    expect($log[0]->only(['cash', 'bank', 'cash_after', 'bank_after', 'why', 'detail']))
        ->toBe(['cash' => 0, 'bank' => 500, 'cash_after' => 0, 'bank_after' => 500, 'why' => 'pay:detective', 'detail' => 'a case']);
    expect($log[1]->only(['cash_after', 'bank_after', 'why']))->toBe(['cash_after' => 200, 'bank_after' => 300, 'why' => 'atm']);
});

it('never goes below zero: a change that would is refused whole, nothing moved, nothing logged', function () {
    $ana = User::factory()->create();
    internalCall($this, 'POST', '/api/internal/money', ['user_id' => $ana->id, 'cash' => 100, 'bank' => 0, 'why' => 'admin'])->assertOk();
    internalCall($this, 'POST', '/api/internal/money', ['user_id' => $ana->id, 'cash' => -101, 'bank' => 0, 'why' => 'drop'])->assertStatus(422);
    // (the cash part fine, the bank part short: neither)
    internalCall($this, 'POST', '/api/internal/money', ['user_id' => $ana->id, 'cash' => -50, 'bank' => -1, 'why' => 'atm'])->assertStatus(422);
    expect(Wallet::where('user_id', $ana->id)->first()->toWorld())->toBe(['cash' => 100, 'bank' => 0]);
    expect(MoneyLog::where('user_id', $ana->id)->count())->toBe(1);
    // (a why the server never sends: refused)
    internalCall($this, 'POST', '/api/internal/money', ['user_id' => $ana->id, 'cash' => 1, 'bank' => 0, 'why' => 'Give Me'])->assertStatus(422);
});

it('only the world-server moves money: unsigned or a player\'s token is refused', function () {
    $ana = User::factory()->create();
    $this->postJson('/api/internal/money', ['user_id' => $ana->id, 'cash' => 1000, 'bank' => 0, 'why' => 'admin'])->assertUnauthorized();
    $this->actingAs($ana)->postJson('/api/admin/money/pay', ['user_id' => $ana->id, 'amount' => 1000, 'to' => 'bank'])->assertForbidden();
    expect(Wallet::where('user_id', $ana->id)->value('bank') ?? 0)->toBe(0);
});

it('keeps someone\'s jobs: any number, a quit keeps the XP, never police and criminal both', function () {
    $ana = User::factory()->create();
    $jobs = [
        ['job' => 'detective', 'xp' => 120, 'hired' => true, 'onDuty' => true],
        ['job' => 'transport', 'xp' => 0, 'hired' => true, 'onDuty' => true],
    ];
    internalCall($this, 'PUT', "/api/internal/jobs/{$ana->id}", ['jobs' => $jobs])->assertOk();
    $back = internalCall($this, 'GET', "/api/internal/money/{$ana->id}")->json('jobs');
    expect($back)->toBe([
        ['job' => 'detective', 'xp' => 120, 'hired' => true, 'onDuty' => true],
        ['job' => 'transport', 'xp' => 0, 'hired' => true, 'onDuty' => true],
    ]);
    // quit the detective's: off duty, its XP kept
    internalCall($this, 'PUT', "/api/internal/jobs/{$ana->id}", ['jobs' => [['job' => 'detective', 'xp' => 120, 'hired' => false, 'onDuty' => true]]])->assertOk();
    expect(JobRank::where('user_id', $ana->id)->where('job', 'detective')->first()->only(['xp', 'hired', 'on_duty']))
        ->toBe(['xp' => 120, 'hired' => false, 'on_duty' => false]);
    // (F4.2a)
    internalCall($this, 'PUT', "/api/internal/jobs/{$ana->id}", ['jobs' => [
        ['job' => 'police', 'xp' => 0, 'hired' => true, 'onDuty' => false],
        ['job' => 'criminal', 'xp' => 0, 'hired' => true, 'onDuty' => false],
    ]])->assertStatus(422);
    internalCall($this, 'PUT', "/api/internal/jobs/{$ana->id}", ['jobs' => [['job' => 'pilot', 'xp' => 0, 'hired' => true, 'onDuty' => false]]])->assertStatus(422);
});

it('lets an admin set the economy, see everyone\'s money and pay someone (or take a bad payout back)', function () {
    $admin = User::factory()->create(['is_admin' => true]);
    $bia = User::factory()->create(['name' => 'Bia']);
    $this->actingAs($admin)->getJson('/api/admin/economy')->assertOk()->assertJsonPath('economy', null);

    $e = economy(['costs' => ['clinic' => ['on' => true, 'fee' => 80]], 'pay' => ['police' => 1.5]]);
    $e['stray'] = 'kept out';
    $this->actingAs($admin)->putJson('/api/admin/economy', ['economy' => $e])->assertOk()
        ->assertJsonPath('economy.costs.clinic', ['on' => true, 'fee' => 80])
        ->assertJsonPath('economy.pay.police', 1.5)
        ->assertJsonMissingPath('economy.stray');
    expect(World::current()->settings['economy']['costs']['clinic']['fee'])->toBe(80);
    // what the world-server reads when its room opens
    internalCall($this, 'GET', '/api/internal/world')->assertOk()->assertJsonPath('economy.costs.clinic.on', true);
    // past its bounds: refused
    $this->actingAs($admin)->putJson('/api/admin/economy', ['economy' => economy(['drop' => ['share' => 2]])])->assertUnprocessable();

    $this->actingAs($admin)->postJson('/api/admin/money/pay', ['user_id' => $bia->id, 'amount' => 900, 'to' => 'bank', 'note' => 'welcome'])
        ->assertOk()->assertJsonPath('wallet', ['cash' => 0, 'bank' => 900]);
    $this->actingAs($admin)->postJson('/api/admin/money/pay', ['user_id' => $bia->id, 'amount' => -300, 'to' => 'bank'])
        ->assertOk()->assertJsonPath('wallet.bank', 600);
    $this->actingAs($admin)->postJson('/api/admin/money/pay', ['user_id' => $bia->id, 'amount' => -601, 'to' => 'bank'])->assertStatus(422);

    $ledger = $this->actingAs($admin)->getJson('/api/admin/money')->assertOk();
    expect(collect($ledger->json('people'))->firstWhere('id', $bia->id))->toMatchArray(['name' => 'Bia', 'cash' => 0, 'bank' => 600]);
    expect($ledger->json('log.0'))->toMatchArray(['user' => 'Bia', 'by' => $admin->name, 'bank' => -300, 'why' => 'admin']);
    expect(AdminAction::where('kind', 'pay')->count())->toBe(2);

    // her own statement, newest first
    $this->actingAs($bia)->getJson('/api/money')->assertOk()
        ->assertJsonPath('wallet.bank', 600)->assertJsonPath('log.0.bank', -300)->assertJsonPath('log.1.detail', 'welcome');
});
