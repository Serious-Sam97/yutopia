<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

// One move of someone's money (docs/plan/144-the-jobs.md guardrails): how much each way, what it left, why, an
// admin's name when it was theirs.
class MoneyLog extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['user_id', 'cash', 'bank', 'cash_after', 'bank_after', 'why', 'detail', 'by_id', 'op'];

    protected function casts(): array
    {
        return [
            'cash' => 'integer',
            'bank' => 'integer',
            'cash_after' => 'integer',
            'bank_after' => 'integer',
            'created_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function by(): BelongsTo
    {
        return $this->belongsTo(User::class, 'by_id');
    }

    public function toWorld(): array
    {
        return [
            'id' => $this->id,
            'cash' => $this->cash,
            'bank' => $this->bank,
            'cashAfter' => $this->cash_after,
            'bankAfter' => $this->bank_after,
            'why' => $this->why,
            'detail' => $this->detail,
            'at' => $this->created_at?->getTimestampMs(),
        ];
    }
}
