<?php

namespace App\Services;

use App\Models\MoneyLog;
use App\Models\Wallet;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

// Everyone's money (docs/plan/144-the-jobs.md): the only way a wallet changes. Each change is one transaction — the
// wallet's row locked, the new sums never below zero (short: refused, nothing moved), the move written to the log.
// An admin's change (the Economy page) is handed to the world-server too, so the player's counter moves at once.
// (plan 150) A change with an op id is made once: asked again (an answer lost on the way) it's answered with the first
// result — the wallet as that change left it — and nothing moves.
class Money
{
    public function __construct(private readonly WorldServer $world) {}

    /** Someone's wallet (an empty one the first time). */
    public function wallet(int $uid): Wallet
    {
        $w = Wallet::where('user_id', $uid)->first();
        if ($w) {
            return $w;
        }
        // (two calls at once for someone new: one makes it, the other's insert does nothing — never a 500 on the index)
        Wallet::query()->insertOrIgnore(['user_id' => $uid, 'cash' => 0, 'bank' => 0, 'created_at' => now(), 'updated_at' => now()]);

        return Wallet::where('user_id', $uid)->firstOrFail();
    }

    /**
     * Move someone's money: `cash` and `bank` each a change (+ in, − out). Refused (422, nothing moved) when either
     * would go below zero. `op`: the change's own id (a repeat: the first result, `repeat` set on the wallet).
     */
    public function change(int $uid, int $cash, int $bank, string $why, ?string $detail = null, ?int $by = null, ?string $op = null): Wallet
    {
        $this->wallet($uid);
        try {
            return $this->move($uid, $cash, $bank, $why, $detail, $by, $op);
        } catch (UniqueConstraintViolationException $e) {
            // (two of the same op at once: the other made it first)
            $first = $op === null ? null : $this->first($uid, $op);
            if ($first) {
                return $first;
            }
            throw $e;
        }
    }

    /** The wallet as an earlier change with this op id left it (null: none yet). */
    private function first(int $uid, string $op): ?Wallet
    {
        $log = MoneyLog::where('op', $op)->first();
        if (! $log) {
            return null;
        }
        // (an op id is the world-server's own: another person's can't be answered with this one's money)
        abort_if($log->user_id !== $uid, 422, 'that op is someone else\'s');
        $w = new Wallet(['user_id' => $uid]);
        $w->cash = $log->cash_after;
        $w->bank = $log->bank_after;
        $w->repeat = true;

        return $w;
    }

    private function move(int $uid, int $cash, int $bank, string $why, ?string $detail, ?int $by, ?string $op): Wallet
    {
        return DB::transaction(function () use ($uid, $cash, $bank, $why, $detail, $by, $op) {
            /** @var Wallet $w */
            $w = Wallet::where('user_id', $uid)->lockForUpdate()->firstOrFail();
            // (locked: an earlier one with this op is in by now if it ever will be)
            if ($op !== null && ($first = $this->first($uid, $op))) {
                return $first;
            }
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
                'op' => $op,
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
