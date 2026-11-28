<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// The neutral gender retired (2026-11-27, the user: every one saved as it becomes masculine — the man): people's
// avatars (avatars.layers) and the cast's looks (npcs.def → look.gender).
return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('avatars')->get(['id', 'layers']) as $row) {
            $layers = json_decode($row->layers, true);
            if (is_array($layers) && ($layers['gender'] ?? null) === 'neutral') {
                $layers['gender'] = 'masculine';
                DB::table('avatars')->where('id', $row->id)->update(['layers' => json_encode($layers)]);
            }
        }
        foreach (DB::table('npcs')->get(['id', 'def']) as $row) {
            $def = json_decode($row->def, true);
            if (is_array($def) && is_array($def['look'] ?? null) && ($def['look']['gender'] ?? null) === 'neutral') {
                $def['look']['gender'] = 'masculine';
                DB::table('npcs')->where('id', $row->id)->update(['def' => json_encode($def)]);
            }
        }
    }

    public function down(): void
    {
        // (who was neutral isn't kept: nothing to put back)
    }
};
