'use client';

import Link from 'next/link';
import { Check, Flame, HeartHandshake, Loader2, Utensils } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { openRegisterMealModal } from '@/components/common/navbar-register-meal-button';

interface ChallengeCheckInStatusProps {
  isAutoTracked: boolean;
  todayCompleted: boolean;
  todayPausedFoodLogged?: boolean;
  onCheckIn?: () => void | Promise<void>;
  onRegisterMeal?: () => void;
  loading?: boolean;
  actionLabel?: string;
  autoActionLabel?: string;
  fullWidth?: boolean;
}

/**
 * Shared presenter for daily challenge completion status across Home, Group Dashboard, and Challenges.
 * Enforces one single UI criterion:
 * - Auto-tracked challenges (with pausedFoods) never render a manual check-in button;
 *   when pending today, they provide a direct button to register a meal, or a clear History
 *   link if a meal containing a paused food was already logged today.
 * - Manual challenges render a check-in action until completed today.
 */
export function ChallengeCheckInStatus({
  isAutoTracked,
  todayCompleted,
  todayPausedFoodLogged = false,
  onCheckIn,
  onRegisterMeal,
  loading = false,
  actionLabel = 'Check in today',
  autoActionLabel = "Register meal to complete today",
  fullWidth = false,
}: ChallengeCheckInStatusProps) {
  if (isAutoTracked) {
    if (todayCompleted) {
      return (
        <span
          title="Auto-tracked from today's logged meals"
          className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1.5 text-xs font-semibold text-primary"
        >
          <Check className="h-3.5 w-3.5 shrink-0" />
          Completed today
        </span>
      );
    }
    if (todayPausedFoodLogged) {
      return (
        <Link
          href="/protected/history"
          title="A meal logged today includes a paused food — review or adjust it in History"
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-500/20 dark:text-amber-200 ${fullWidth ? 'w-full' : ''}`}
        >
          <HeartHandshake className="h-3.5 w-3.5 shrink-0" />
          Paused food logged today · Review in History
        </Link>
      );
    }
    return (
      <Button
        type="button"
        size="sm"
        onClick={() => (onRegisterMeal ? onRegisterMeal() : openRegisterMealModal())}
        title="Log at least 1 meal today without paused foods to complete today's challenge"
        className={`bg-primary text-primary-foreground hover:bg-primary/90 ${fullWidth ? 'w-full' : ''}`}
      >
        <Utensils className="mr-1.5 h-3.5 w-3.5 shrink-0" />
        {autoActionLabel}
      </Button>
    );
  }

  if (todayCompleted) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1.5 text-xs font-semibold text-primary">
        <Check className="h-3.5 w-3.5 shrink-0" />
        Completed today
      </span>
    );
  }

  return (
    <Button
      size="sm"
      onClick={() => void onCheckIn?.()}
      disabled={loading || !onCheckIn}
      className={`bg-primary text-primary-foreground hover:bg-primary/90 ${fullWidth ? 'w-full' : ''}`}
    >
      {loading ? (
        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
      ) : (
        <Flame className="mr-1.5 h-3.5 w-3.5" />
      )}
      {actionLabel}
    </Button>
  );
}
