<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Vortex left the phone (2026-12-06): his threads go, and their texts and members with them (cascade).
return new class extends Migration
{
    public function up(): void
    {
        DB::table('threads')->where('kind', 'vortex')->delete();
    }

    public function down(): void
    {
        // (gone for good: nothing to bring back)
    }
};
