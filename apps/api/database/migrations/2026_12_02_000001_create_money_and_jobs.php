<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// The jobs' ground (docs/plan/144-the-jobs.md): everyone's money — cash on them and the bank — every move of it
// written down (who, how much, why: a bad payout can be undone), and each person's jobs with their ranks' XP.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wallets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('cash')->default(0);
            $table->unsignedBigInteger('bank')->default(0);
            $table->timestamps();
        });

        Schema::create('money_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->bigInteger('cash');
            $table->bigInteger('bank');
            $table->unsignedBigInteger('cash_after');
            $table->unsignedBigInteger('bank_after');
            $table->string('why', 32);
            $table->string('detail', 160)->nullable();
            // an admin's pay: who
            $table->foreignId('by_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['user_id', 'id']);
        });

        Schema::create('job_ranks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('job', 16);
            $table->unsignedInteger('xp')->default(0);
            // hired now (a quit keeps the row: the ranks stay, F4)
            $table->boolean('hired')->default(false);
            $table->boolean('on_duty')->default(false);
            $table->timestamps();
            $table->unique(['user_id', 'job']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('job_ranks');
        Schema::dropIfExists('money_logs');
        Schema::dropIfExists('wallets');
    }
};
