<?php

namespace App\Services;

use App\Models\World;
use Illuminate\Support\Facades\Log;
use Throwable;

// The economy's settings (docs/plan/144-the-jobs.md, phase 3b — the user: "all these options about costs and money on
// the admin panel so I have control"): each job's pay, the ranks' bonuses, the drop when someone goes down, and every
// cost — all costs off till an admin turns them on. Kept in the world's settings; the world-server takes them live.
// The shape and its defaults are shared jobs.ts's (DEFAULT_ECONOMY, parseEconomy): what's stored is cleaned there too.
class Economy
{
    public function __construct(private readonly WorldServer $world) {}

    public const JOBS = ['transport', 'police', 'criminal', 'builder', 'detective'];

    /** As stored (null: never set — the shared defaults). */
    public function get(): ?array
    {
        return World::current()->settings['economy'] ?? null;
    }

    /** Validation rules for a whole economy (shared jobs.ts Economy). */
    public static function rules(): array
    {
        $r = [
            'economy' => ['required', 'array'],
            'economy.pay' => ['required', 'array'],
            'economy.rankBonus' => ['required', 'numeric', 'between:0,5'],
            'economy.drop' => ['required', 'array'],
            'economy.drop.on' => ['required', 'boolean'],
            'economy.drop.share' => ['required', 'numeric', 'between:0,1'],
            'economy.costs' => ['required', 'array'],
            'economy.costs.build' => ['required', 'array'],
            'economy.costs.build.on' => ['required', 'boolean'],
            'economy.costs.build.materials' => ['required', 'boolean'],
            'economy.costs.build.money' => ['required', 'boolean'],
            'economy.costs.build.builderOff' => ['required', 'numeric', 'between:0,1'],
            'economy.costs.build.scale' => ['sometimes', 'numeric', 'between:0,10'],
            'economy.costs.build.prices' => ['sometimes', 'array'],
            'economy.costs.build.prices.planks' => ['sometimes', 'integer', 'between:0,10000'],
            'economy.costs.build.prices.bricks' => ['sometimes', 'integer', 'between:0,10000'],
            'economy.costs.build.prices.glass' => ['sometimes', 'integer', 'between:0,10000'],
            'economy.costs.build.refund' => ['sometimes', 'numeric', 'between:0,1'],
            'economy.costs.fines' => ['required', 'array'],
            'economy.costs.fines.on' => ['required', 'boolean'],
            'economy.costs.fines.perStar' => ['required', 'integer', 'between:0,100000'],
            'economy.costs.clinic' => ['required', 'array'],
            'economy.costs.clinic.on' => ['required', 'boolean'],
            'economy.costs.clinic.fee' => ['required', 'integer', 'between:0,100000'],
            'economy.costs.shops' => ['required', 'array'],
            'economy.costs.shops.on' => ['required', 'boolean'],
            // (plan 168 F11a: a load not delivered is paid for — older pages don't send it)
            'economy.costs.loads' => ['sometimes', 'array'],
            'economy.costs.loads.on' => ['sometimes', 'boolean'],
        ];
        foreach (self::JOBS as $j) {
            $r["economy.pay.$j"] = ['required', 'numeric', 'between:0,5'];
        }

        return $r;
    }

    /** Only the keys the rules know (a stray key isn't kept). */
    public static function clean(array $e): array
    {
        $pay = [];
        foreach (self::JOBS as $j) {
            $pay[$j] = (float) $e['pay'][$j];
        }
        $c = $e['costs'];

        return [
            'pay' => $pay,
            'rankBonus' => (float) $e['rankBonus'],
            'drop' => ['on' => (bool) $e['drop']['on'], 'share' => (float) $e['drop']['share']],
            'costs' => [
                'build' => [
                    'on' => (bool) $c['build']['on'],
                    'materials' => (bool) $c['build']['materials'],
                    'money' => (bool) $c['build']['money'],
                    'builderOff' => (float) $c['build']['builderOff'],
                    // (plan 148: the materials' scale, their prices, the refund — the defaults when a page leaves them out)
                    'scale' => (float) ($c['build']['scale'] ?? 1),
                    'prices' => [
                        'planks' => (int) ($c['build']['prices']['planks'] ?? 4),
                        'bricks' => (int) ($c['build']['prices']['bricks'] ?? 3),
                        'glass' => (int) ($c['build']['prices']['glass'] ?? 12),
                    ],
                    'refund' => (float) ($c['build']['refund'] ?? 0.5),
                ],
                'fines' => ['on' => (bool) $c['fines']['on'], 'perStar' => (int) $c['fines']['perStar']],
                'clinic' => ['on' => (bool) $c['clinic']['on'], 'fee' => (int) $c['clinic']['fee']],
                'shops' => ['on' => (bool) $c['shops']['on']],
                'loads' => ['on' => (bool) ($c['loads']['on'] ?? false)],
            ],
        ];
    }

    public function put(array $economy): array
    {
        $clean = self::clean($economy);
        $world = World::current();
        $world->settings = array_merge($world->settings ?? [], ['economy' => $clean]);
        $world->save();
        $this->tellWorld($clean);

        return $clean;
    }

    private function tellWorld(array $economy): void
    {
        if (! $this->world->enabled()) {
            return;
        }
        try {
            $this->world->post('/internal/economy', ['economy' => $economy, 'at' => (int) floor(microtime(true) * 1000)])->throw();
        } catch (Throwable $e) {
            Log::warning('[economy] the world server didn\'t take the settings: '.$e->getMessage());
        }
    }
}
