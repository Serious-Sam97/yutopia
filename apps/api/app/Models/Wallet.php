<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

// Someone's money (docs/plan/144-the-jobs.md, F2a): `cash` on them — lost in part when they go down, taken in a
// hold-up — and `bank`, safe. Changed only through App\Services\Money (every move logged).
class Wallet extends Model
{
    protected $fillable = ['user_id', 'cash', 'bank'];

    /** (plan 150) answered from an earlier change with the same op id: nothing moved this time */
    public bool $repeat = false;

    protected function casts(): array
    {
        return ['cash' => 'integer', 'bank' => 'integer'];
    }

    /** As the world-server and the client read it. */
    public function toWorld(): array
    {
        return ['cash' => (int) $this->cash, 'bank' => (int) $this->bank];
    }
}
