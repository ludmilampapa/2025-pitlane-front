'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Utensils } from 'lucide-react';
import { RegisterMealModal } from '@/components/modals';
import { useUser } from '@/lib/contexts/UserContext';
import { useMeals, type Meal } from '@/lib/contexts/MealsContext';
import { useCalorieProgressContext } from '@/lib/contexts/CalorieProgressContext';
import { useGlobalNotification } from '@/lib/contexts/NotificationContext';
import { MealService, type RegisterMealData } from '@/lib/services/MealService';
import { triggerBadgeCheck } from '@/components/common/BadgeUnlockWatcher';

export const OPEN_REGISTER_MEAL_EVENT = 'qc:open-register-meal';

export interface OpenRegisterMealOptions {
  momentLabel?: string;
  initialMealId?: number;
  initialMeal?: Meal | null;
}

export function openRegisterMealModal(options?: OpenRegisterMealOptions): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<OpenRegisterMealOptions>(OPEN_REGISTER_MEAL_EVENT, {
        detail: options || {},
      })
    );
  }
}

export function NavbarRegisterMealButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [activeMomentLabel, setActiveMomentLabel] = useState<string | undefined>(undefined);
  const [activeInitialMealId, setActiveInitialMealId] = useState<number | null>(null);
  const [activeInitialMeal, setActiveInitialMeal] = useState<Meal | null>(null);
  const { userData } = useUser();
  const { allMeals, fetchAllMeals } = useMeals();
  const { triggerRefresh } = useCalorieProgressContext();
  const { showSuccess, showError } = useGlobalNotification();

  const profileId = userData?.profile?.id;

  const handleOpen = useCallback(
    (options?: OpenRegisterMealOptions) => {
      if (profileId && allMeals.length === 0) {
        void fetchAllMeals(profileId);
      }
      setActiveMomentLabel(options?.momentLabel);
      setActiveInitialMealId(options?.initialMealId ?? options?.initialMeal?.MealID ?? null);
      setActiveInitialMeal(options?.initialMeal ?? null);
      setIsOpen(true);
    },
    [profileId, allMeals.length, fetchAllMeals]
  );

  useEffect(() => {
    const onOpenEvent = (event: Event) => {
      const customEvent = event as CustomEvent<OpenRegisterMealOptions | undefined>;
      handleOpen(customEvent.detail);
    };
    window.addEventListener(OPEN_REGISTER_MEAL_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener(OPEN_REGISTER_MEAL_EVENT, onOpenEvent);
    };
  }, [handleOpen]);

  const handleSubmit = async (mealData: RegisterMealData & { mealName?: string }) => {
    if (!profileId) {
      showError('Sign in required', 'Please sign in to register a meal.');
      return;
    }

    const meal = allMeals.find((m) => m.MealID === mealData.mealId);
    const mealName = mealData.mealName || meal?.name || 'Meal';

    const result = await MealService.registerIndividualMeal(
      mealData,
      profileId,
      mealName,
      triggerRefresh,
      activeMomentLabel ? { momentLabel: activeMomentLabel } : undefined
    );

    if (result.success) {
      showSuccess(
        activeMomentLabel ? `${activeMomentLabel} logged!` : 'Meal logged!',
        `${mealName} was added to your History.`,
        <Utensils className="h-6 w-6" />
      );
      triggerBadgeCheck();
      setActiveMomentLabel(undefined);
      setActiveInitialMealId(null);
      setActiveInitialMeal(null);
      setIsOpen(false);
    } else {
      showError('Could not register meal', result.error || 'Please try again.');
      throw new Error(result.error || 'Could not register meal');
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => handleOpen(undefined)}
        className="hidden rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 sm:inline-flex"
      >
        Register a meal
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <RegisterMealModal
            isOpen={isOpen}
            onClose={() => {
              setIsOpen(false);
              setActiveMomentLabel(undefined);
              setActiveInitialMealId(null);
              setActiveInitialMeal(null);
            }}
            onSubmit={handleSubmit}
            initialMealId={activeInitialMealId}
            initialMeal={activeInitialMeal}
            momentLabel={activeMomentLabel}
          />,
          document.body
        )}
    </>
  );
}
