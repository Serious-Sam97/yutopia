<?php

namespace App\Http\Controllers;

use App\Models\AdminAction;
use App\Models\JobRank;
use App\Models\MoneyLog;
use App\Models\User;
use App\Models\Wallet;
use App\Services\Economy;
use App\Services\Money;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

// The jobs' ground (docs/plan/144-the-jobs.md): money and jobs.
// - The world-server's (/api/internal, signed): someone's wallet and jobs when they come in, a change of their money
//   (the server decides every one: pay, a drop picked up, the ATM), their jobs saved.
// - The admin's Economy page (/api/admin): the settings, everyone's money, the log, a pay given or taken back.
// - The player's own (/api/money): their bank statement.
class MoneyController extends Controller
{
    public function __construct(private readonly Money $money, private readonly Economy $economy) {}

    // ── the world-server's ──────────────────────────────────────────────────

    public function show(int $userId): JsonResponse
    {
        User::findOrFail($userId);

        return response()->json([
            'wallet' => $this->money->wallet($userId)->toWorld(),
            'jobs' => JobRank::where('user_id', $userId)->orderBy('job')->get()->map->toWorld(),
        ]);
    }

    public function change(Request $request): JsonResponse
    {
        $data = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'cash' => ['required', 'integer', 'between:-100000000,100000000'],
            'bank' => ['required', 'integer', 'between:-100000000,100000000'],
            'why' => ['required', 'string', 'regex:/^[a-z0-9:_-]{1,32}$/'],
            'detail' => ['sometimes', 'nullable', 'string', 'max:160'],
            'by' => ['sometimes', 'nullable', 'integer', 'exists:users,id'],
            // (plan 150) the change's own id: asked again, moved once
            'op' => ['sometimes', 'nullable', 'string', 'regex:/^[A-Za-z0-9-]{8,40}$/'],
        ]);
        $w = $this->money->change($data['user_id'], $data['cash'], $data['bank'], $data['why'], $data['detail'] ?? null, $data['by'] ?? null, $data['op'] ?? null);

        return response()->json(['wallet' => $w->toWorld(), 'repeat' => $w->repeat]);
    }

    public function putJobs(Request $request, int $userId): JsonResponse
    {
        User::findOrFail($userId);
        $data = $request->validate([
            'jobs' => ['present', 'array', 'max:'.count(JobRank::JOBS)],
            'jobs.*.job' => ['required', 'string', Rule::in(JobRank::JOBS), 'distinct'],
            'jobs.*.xp' => ['required', 'integer', 'between:0,100000000'],
            'jobs.*.hired' => ['required', 'boolean'],
            'jobs.*.onDuty' => ['required', 'boolean'],
        ]);
        // (F4.2a) never police and criminal both hired
        foreach (JobRank::APART as [$a, $b]) {
            $hired = collect($data['jobs'])->where('hired', true)->pluck('job');
            abort_if($hired->contains($a) && $hired->contains($b), 422, "$a and $b can't both be held");
        }
        foreach ($data['jobs'] as $j) {
            JobRank::updateOrCreate(['user_id' => $userId, 'job' => $j['job']], [
                'xp' => $j['xp'],
                'hired' => $j['hired'],
                // (off duty when not hired)
                'on_duty' => $j['hired'] && $j['onDuty'],
            ]);
        }

        return response()->json(['jobs' => JobRank::where('user_id', $userId)->orderBy('job')->get()->map->toWorld()]);
    }

    // ── the player's own ────────────────────────────────────────────────────

    /** My bank statement: my money and its last 30 moves (the phone's Bank app). */
    public function mine(Request $request): JsonResponse
    {
        $uid = $request->user()->id;

        return response()->json([
            'wallet' => $this->money->wallet($uid)->toWorld(),
            'log' => MoneyLog::where('user_id', $uid)->orderByDesc('id')->limit(30)->get()->map->toWorld(),
            // (plan 150) each job's pay (with its rank bonuses): today's, and all of it
            'pay' => self::payByJob(MoneyLog::where('user_id', $uid)),
        ]);
    }

    /**
     * (plan 150) What the jobs paid, per job — today (the server's day) and in all — over a log query.
     *
     * @return array<string, array{today: int, total: int}>
     */
    private static function payByJob($q): array
    {
        $out = [];
        foreach (JobRank::JOBS as $j) {
            $out[$j] = ['today' => 0, 'total' => 0];
        }
        $rows = (clone $q)->where(fn ($w) => $w->where('why', 'like', 'pay:%')->orWhere('why', 'like', 'rank:%'))
            ->selectRaw('why, SUM(cash + bank) as n, SUM(CASE WHEN created_at >= ? THEN cash + bank ELSE 0 END) as t', [now()->startOfDay()])
            ->groupBy('why')->get();
        foreach ($rows as $r) {
            $j = explode(':', $r->why)[1] ?? '';
            if (isset($out[$j])) {
                $out[$j]['total'] += (int) $r->n;
                $out[$j]['today'] += (int) $r->t;
            }
        }

        return $out;
    }

    // ── the admin's Economy page ────────────────────────────────────────────

    public function economy(): JsonResponse
    {
        return response()->json(['economy' => $this->economy->get()]);
    }

    public function putEconomy(Request $request): JsonResponse
    {
        $data = $request->validate(Economy::rules());
        $clean = $this->economy->put($data['economy']);
        AdminAction::record($request->user(), 'economy', null, 'settings saved');

        return response()->json(['economy' => $clean]);
    }

    /** Everyone's money (richest first) and the last moves of anyone's (or one person's: `user`). */
    public function ledger(Request $request): JsonResponse
    {
        $user = (int) $request->query('user', 0);
        $wallets = Wallet::with([])->get()->keyBy('user_id');
        $people = User::orderBy('name')->get(['id', 'name'])->map(fn (User $u) => [
            'id' => $u->id,
            'name' => $u->name,
            'cash' => (int) ($wallets[$u->id]->cash ?? 0),
            'bank' => (int) ($wallets[$u->id]->bank ?? 0),
        ])->sortByDesc(fn ($p) => $p['cash'] + $p['bank'])->values();
        $log = MoneyLog::with(['user:id,name', 'by:id,name'])
            ->when($user > 0, fn ($q) => $q->where('user_id', $user))
            ->orderByDesc('id')->limit(80)->get()
            ->map(fn (MoneyLog $l) => $l->toWorld() + ['user' => $l->user?->name, 'userId' => $l->user_id, 'by' => $l->by?->name]);

        // (plan 150) the money's flow: what each job paid today (and in all), what's out there now
        $flow = [
            'jobs' => self::payByJob(MoneyLog::query()),
            'cash' => (int) Wallet::sum('cash'),
            'bank' => (int) Wallet::sum('bank'),
            'today' => [
                'in' => (int) MoneyLog::where('created_at', '>=', now()->startOfDay())->whereNot('why', 'atm')->where(fn ($w) => $w->where('cash', '>', 0)->orWhere('bank', '>', 0))->selectRaw('SUM(CASE WHEN cash > 0 THEN cash ELSE 0 END + CASE WHEN bank > 0 THEN bank ELSE 0 END) as n')->value('n'),
                'out' => (int) MoneyLog::where('created_at', '>=', now()->startOfDay())->whereNot('why', 'atm')->selectRaw('SUM(CASE WHEN cash < 0 THEN -cash ELSE 0 END + CASE WHEN bank < 0 THEN -bank ELSE 0 END) as n')->value('n'),
            ],
        ];

        return response()->json(['people' => $people, 'log' => $log, 'flow' => $flow]);
    }

    /** An admin's pay to someone (or taken back: a minus — a bad payout undone), into their cash or bank. */
    public function pay(Request $request): JsonResponse
    {
        $data = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'amount' => ['required', 'integer', 'between:-100000000,100000000', 'not_in:0'],
            'to' => ['required', Rule::in(['cash', 'bank'])],
            'note' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);
        $me = $request->user();
        $cash = $data['to'] === 'cash' ? $data['amount'] : 0;
        $bank = $data['to'] === 'bank' ? $data['amount'] : 0;
        $w = $this->money->change($data['user_id'], $cash, $bank, 'admin', $data['note'] ?? null, $me->id);
        $this->money->tellWorld($data['user_id'], $w, 'admin', $cash, $bank);
        $target = User::find($data['user_id']);
        AdminAction::record($me, 'pay', $target, ($data['amount'] > 0 ? '+' : '').$data['amount'].' § to '.$data['to']);

        return response()->json(['wallet' => $w->toWorld()]);
    }
}
