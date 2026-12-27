import { Flame, Shield, Sparkles, Zap } from 'lucide-react';
import { getDifficultyMeta } from '../game/difficulty';
import { DifficultyLevel } from '../game/types';

interface DifficultyBadgeProps {
  difficulty: DifficultyLevel;
  showMultiplier?: boolean;
  size?: 'sm' | 'md';
}

export function DifficultyBadge({
  difficulty,
  showMultiplier = false,
  size = 'sm',
}: DifficultyBadgeProps) {
  const meta = getDifficultyMeta(difficulty);

  const toneClasses =
    difficulty === 'easy'
      ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-300'
      : difficulty === 'normal'
        ? 'border-white/15 bg-white/[0.06] text-zinc-200'
        : difficulty === 'hard'
          ? 'border-orange-500/50 bg-orange-500/15 text-orange-300'
          : 'border-amber-400/55 bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-rose-500/20 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.18)]';

  const sizeClasses =
    size === 'md'
      ? 'px-2.5 py-1 text-xs gap-1.5'
      : 'px-2 py-0.5 text-[11px] gap-1';

  const iconSize = size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3';

  return (
    <span
      data-testid="difficulty-badge"
      data-difficulty={difficulty}
      className={`inline-flex shrink-0 items-center rounded-md border font-semibold tracking-wide whitespace-nowrap ${toneClasses} ${sizeClasses}`}
    >
      {difficulty === 'easy' && (
        <Sparkles className={iconSize} aria-hidden="true" />
      )}
      {difficulty === 'normal' && (
        <Shield className={iconSize} aria-hidden="true" />
      )}
      {difficulty === 'hard' && (
        <Zap className={iconSize} aria-hidden="true" />
      )}
      {difficulty === 'legend' && (
        <Flame className={iconSize} aria-hidden="true" />
      )}
      <span>{meta.shortLabel}</span>
      {showMultiplier && meta.multiplier > 1 && (
        <span className="font-mono opacity-90">· {meta.multiplierLabel}</span>
      )}
    </span>
  );
}
