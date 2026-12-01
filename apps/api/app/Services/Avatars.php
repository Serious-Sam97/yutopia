<?php

namespace App\Services;

use App\Models\Avatar;
use App\Models\User;

class Avatars
{
    // what someone looks like before they open the editor
    public const DEFAULT = [
        'body' => 'regular', 'skin' => '#c68a5e', 'hair' => 'short', 'hairColor' => '#3b2a20',
        'top' => 'tee', 'topColor' => '#b5562f', 'bottom' => 'jeans', 'bottomColor' => '#3d4a5c',
        'accessory' => 'none', 'accessoryColor' => '#e8a33d', 'style' => 'ligne', 'gender' => 'masculine',
        'eyewear' => 'none', 'eyewearColor' => '#2a2420', 'extra' => 'none', 'extraColor' => '#e8a33d',
        'shoes' => 'sneakers', 'shoesColor' => '#efe4cc', 'beard' => 'none', 'gait' => 'calm', 'stance' => 'regular',
        // the wardrobe's second set (docs/plan/60)
        'outer' => 'none', 'outerColor' => '#4f6b5a', 'topPattern' => 'none', 'topColor2' => '#2a2420',
        'bottomPattern' => 'none', 'bottomColor2' => '#2a2420', 'outerPattern' => 'none', 'outerColor2' => '#2a2420',
        'shoesColor2' => '#f4efe6',
        // the face and age on the new body (plan 131): '' from their name's seed, else 24 numbers (−9…9, the face's axes to ±18)
        'face' => '',
        // (plan 138 F5) one slider for the build and the height: '' as `body` has it, their body's own
        'weight' => '', 'height' => '',
    ];

    /** (plan 138 F6) an outfit's slots: the clothes and accessories (body, face and hair are the person's) */
    public const OUTFIT = [
        'top', 'topColor', 'topPattern', 'topColor2', 'outer', 'outerColor', 'outerPattern', 'outerColor2',
        'bottom', 'bottomColor', 'bottomPattern', 'bottomColor2', 'shoes', 'shoesColor', 'shoesColor2',
        'accessory', 'accessoryColor', 'eyewear', 'eyewearColor', 'extra', 'extraColor',
    ];

    /** (plan 138 F6) outfits as sent, kept to their slots: a colour #rrggbb, an option a plain slug, at most five. */
    public static function outfits(array $sent): array
    {
        $out = [];
        foreach (array_slice(array_values($sent), 0, 5) as $o) {
            if (! is_array($o) || ! is_string($o['name'] ?? null) || ! is_array($o['look'] ?? null)) {
                continue;
            }
            $look = [];
            foreach (self::OUTFIT as $k) {
                $v = $o['look'][$k] ?? null;
                if (! is_string($v)) {
                    continue;
                }
                $color = str_contains($k, 'Color');
                if ($color ? preg_match('/^#[0-9a-fA-F]{6}$/', $v) : preg_match('/^[a-zA-Z0-9_-]{1,24}$/', $v)) {
                    $look[$k] = $v;
                }
            }
            $out[] = ['name' => mb_substr(trim($o['name']), 0, 24), 'look' => $look];
        }

        return $out;
    }

    /** Someone's look as others see it (the room, the phone, the admin's list): their saved outfits kept to them. */
    public static function shown(?array $layers): array
    {
        $out = array_merge(self::DEFAULT, $layers ?? []);
        unset($out['outfits'], $out['outfit']);

        return $out;
    }

    /** A user's look as the world takes it (no outfits: plan 138's are only theirs, `own`). */
    public function for(User $user): array
    {
        return self::shown(Avatar::where('user_id', $user->id)->first()?->layers);
    }

    /** A user's own look with their saved outfits (plan 138 F6) — only ever sent to them. */
    public function own(User $user): array
    {
        return array_merge(self::DEFAULT, Avatar::where('user_id', $user->id)->first()?->layers ?? []);
    }
}
