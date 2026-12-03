<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// (docs/plan/150-jobs-core-quality.md, phase 1) Each move of money carries the world-server's own id for it: an answer
// lost on the way (a timeout after the commit) is asked again with the same id and moved once — the repeat answered
// with the first result.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('money_logs', function (Blueprint $table) {
            $table->string('op', 40)->nullable()->unique()->after('by_id');
        });
    }

    public function down(): void
    {
        Schema::table('money_logs', function (Blueprint $table) {
            $table->dropUnique(['op']);
            $table->dropColumn('op');
        });
    }
};
