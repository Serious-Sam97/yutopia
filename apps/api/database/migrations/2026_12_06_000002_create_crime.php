<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// What a criminal's work keeps (docs/plan/170-criminal-in-depth.md, phase 1, F11a), the world server's: a person's
// hot cash (and when it was last added to: the fence's cut goes by its heat) and the goods taken (a watch, a phone,
// jewellery — each its worth and when); and the town's day: the wallets emptied and what's left in each till, by the
// world's day (yesterday's rows go when today's is written).
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crime_state', function (Blueprint $table) {
            $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
            $table->unsignedInteger('hot')->default(0);
            $table->unsignedBigInteger('hot_at')->default(0);
            $table->json('goods');
            $table->timestamps();
        });
        Schema::create('crime_days', function (Blueprint $table) {
            $table->integer('day')->primary();
            $table->json('wallets');
            $table->json('tills');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('crime_days');
        Schema::dropIfExists('crime_state');
    }
};
