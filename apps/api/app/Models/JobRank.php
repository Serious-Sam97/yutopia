<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

// Someone's job (docs/plan/144-the-jobs.md): hired or not (a quit keeps the XP), on duty, its XP (the rank's from it:
// shared jobs.ts rankOf). Any number of jobs (F4b), on duty in all of them together (F4.1b).
class JobRank extends Model
{
    /** shared jobs.ts JOB_IDS */
    public const JOBS = ['transport', 'police', 'criminal', 'builder', 'detective'];

    /** (F4.2a) never both on one person */
    public const APART = [['police', 'criminal']];

    protected $fillable = ['user_id', 'job', 'xp', 'hired', 'on_duty'];

    protected function casts(): array
    {
        return ['xp' => 'integer', 'hired' => 'boolean', 'on_duty' => 'boolean'];
    }

    public function toWorld(): array
    {
        return ['job' => $this->job, 'xp' => $this->xp, 'hired' => $this->hired, 'onDuty' => $this->on_duty];
    }
}
