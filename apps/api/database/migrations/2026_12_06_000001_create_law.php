<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// What the law keeps (docs/plan/169-police-in-depth.md, phase 1, F11a), the world server's: a person's state — the
// stars on them and what for, what's left of their time in the cell (ms, counted only while they're in the world), the
// badge's strikes (and the day they're of) and fired till — and the record: one row a booking (charges, stars, the
// officer, when), written once by its op.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('law_state', function (Blueprint $table) {
            $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('stars')->default(0);
            $table->json('charges');
            $table->unsignedInteger('jail_left')->default(0);
            $table->json('booked')->nullable();
            $table->unsignedTinyInteger('strikes')->default(0);
            $table->integer('strike_day')->default(0);
            $table->unsignedBigInteger('fired_till')->default(0);
            $table->timestamps();
        });
        Schema::create('law_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('op', 64)->unique();
            $table->string('name', 64);
            $table->json('charges');
            $table->unsignedTinyInteger('stars');
            $table->string('officer', 64);
            $table->unsignedBigInteger('at');
            $table->timestamps();
            $table->index(['user_id', 'at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('law_records');
        Schema::dropIfExists('law_state');
    }
};
