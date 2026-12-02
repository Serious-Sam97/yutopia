<?php

namespace App\Services;

use App\Models\MoneyLog;
use App\Models\Wallet;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

// Everyone's money (docs/plan/144-the-jobs.md): the only way a wallet changes. Each change is one transaction — the
// wallet's row locked, the new sums never below zero (short: refused, nothing moved), the move written to the log.
// An admin's change (the Economy page) is handed to the world-server too, so the player's counter moves at once.
class Money
{
    public function __construct(private readonly WorldServer $world) {}

    /** Someone's wallet (an empty one the first time). */
    public function wallet(int $uid): Wallet
    {
        return Wallet::firstOrCreate(['user_id' => $uid], ['cash' => 0, 'bank' => 0]);
    }

    /**
     * Move someone's money: `cash` and `bank` each a change (+ in, − out). Refused (422, nothing moved) when either
     * would go below zero.
     */
    public function change(int $uid, int $cash, int $bank, string $why, ?string $detail = null, ?int $by = null): Wallet
    {
        $this->wallet($uid);

        return DB::transaction(function () use ($uid, $cash, $bank, $why, $detail, $by) {
            /** @var Wallet $w */
            $w = Wallet::where('user_id', $uid)->lockForUpdate()->firstOrFail();
            $c = $w->cash + $cash;
            $b = $w->bank + $bank;
            if ($c < 0 || $b < 0) {
                throw new HttpException(422, $c < 0 ? 'not enough cash' : 'not enough in the bank');
            }
            $w->cash = $c;
            $w->bank = $b;
            $w->save();
            MoneyLog::create([
                'user_id' => $uid,
                'cash' => $cash,
                'bank' => $bank,
                'cash_after' => $c,
                'bank_after' => $b,
                'why' => mb_substr($why, 0, 32),
                'detail' => $detail === null ? null : mb_substr($detail, 0, 160),
                'by_id' => $by,
            ]);

            return $w;
        });
    }

    /** The world-server told (an admin's change made here, not there): the player's counter, the server's copy. */
    public function tellWorld(int $uid, Wallet $w, string $why, int $cash, int $bank): void
    {
        if (! $this->world->enabled()) {
            return;
        }
        try {
            $this->world->post('/internal/money', ['uid' => $uid, 'wallet' => $w->toWorld(), 'why' => $why, 'd' => ['cash' => $cash, 'bank' => $bank]])->throw();
        } catch (Throwable $e) {
            Log::warning('[money] the world server didn\'t take a wallet: '.$e->getMessage());
        }
    }
}
