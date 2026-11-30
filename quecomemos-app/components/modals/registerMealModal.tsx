'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { X, Plus, Clock, Calendar, SlidersHorizontal, Utensils, Check, HeartHandshake, RotateCcw, Loader2, ArrowLeftRight } from 'lucide-react';
import { useUser } from '@/lib/contexts/UserContext';
import { useMeals, Meal } from '@/lib/contexts/MealsContext';
import { API_BASE_URL } from '@/lib/config/api';
import { GroupChallengesService } from '@/lib/services/GroupChallengesService';
import { matchPausedFoodsForMeal } from '@/lib/utils/challengeRules';
import type { ActivePausedChallenge } from '@/lib/types/groupChallenges';
import AddMealForm from '../meal/AddMealForm';
import { MealSearchBar } from '../meal/MealSearchBar';
import { MealPortionSelector, PortionPlateSvg, type PortionData } from '../meal/MealPortionSelector';
import { fetchGroupDietaryInfo } from '@/lib/utils/groupService';
import {
  argentinaDateTimeToISO,
  formatArgentinaHHMM,
  formatArgentinaYMD,
  isValidHHMM,
  isValidYMD,
} from '@/lib/utils/timezone';
import { Group } from '../groups/index';

interface GroupDietaryInfo {
  dietaryRestrictions: Array<{
    DietaryRestrictionID: number;
    name: string;
  }>;
  preferences: Array<{
    PreferenceID: number;
    name: string;
  }>;
}

interface RegisterMealModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (mealData: {
    mealId: number;
    date: string;
    portions?: PortionData;
    mealName?: string;
  }) => void;
  group?: Group | null;
  initialMealId?: number | null;
  initialMeal?: Meal | null;
  momentLabel?: string;
}

const QUICK_PORTIONS = [
  { label: '1/4', fraction: 0.25 },
  { label: '1/2', fraction: 0.5 },
  { label: '3/4', fraction: 0.75 },
  { label: 'Full', fraction: 1 },
];

export function RegisterMealModal({
  isOpen,
  onClose,
  onSubmit,
  group,
  initialMealId = null,
  initialMeal = null,
  momentLabel,
}: RegisterMealModalProps) {
  const { userData } = useUser();
  const { allMeals, addMeal } = useMeals();

  const resolvedInitialMealId = initialMealId ?? initialMeal?.MealID ?? null;

  // Form state (synchronously pre-populated when opened via "Ate this" so ingredients & portions appear on frame 0)
  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(() => {
    if (initialMeal && initialMeal.MealID && initialMeal.mealFoods?.length > 0) {
      return initialMeal;
    }
    if (resolvedInitialMealId) {
      return allMeals.find((m) => m.MealID === resolvedInitialMealId) ?? initialMeal ?? null;
    }
    return null;
  });
  const [loadingInitialMeal, setLoadingInitialMeal] = useState(false);
  const [isChangingMeal, setIsChangingMeal] = useState(false);
  const [mealDate, setMealDate] = useState(() => formatArgentinaYMD());
  const [mealTime, setMealTime] = useState(() => formatArgentinaHHMM());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Group restrictions state
  const [groupDietaryInfo, setGroupDietaryInfo] = useState<GroupDietaryInfo | null>(null);
  const [activePausedChallenges, setActivePausedChallenges] = useState<ActivePausedChallenge[]>([]);

  // Mode: choose existing vs create new
  const [showCreateMeal, setShowCreateMeal] = useState(false);

  // Time mode: defaults to Now (1-click submit)
  const [useCurrentTime, setUseCurrentTime] = useState(true);

  // Portion state
  const [activeFraction, setActiveFraction] = useState<number | null>(1);
  const [showPortionSelector, setShowPortionSelector] = useState(false);
  const [selectedPortions, setSelectedPortions] = useState<PortionData | null>(null);
  const [customBaseRatios, setCustomBaseRatios] = useState<Record<number, number> | null>(null);
  const appliedInitialMealIdRef = useRef<number | null>(
    initialMeal && initialMeal.MealID && initialMeal.mealFoods?.length > 0
      ? initialMeal.MealID
      : null
  );

  const profile = userData?.profile;
  const userRestrictions = userData?.preferences?.dietaryRestrictions || [];
  const groupRestrictions = groupDietaryInfo?.dietaryRestrictions?.map((r) => r.DietaryRestrictionID) || [];
  const isGroupMode = !!group;

  const selectedMealFoods = useMemo(
    () => (Array.isArray(selectedMeal?.mealFoods) ? selectedMeal.mealFoods : []),
    [selectedMeal]
  );

  const fullMealCalories = useMemo(() => {
    if (!selectedMeal) return 0;
    return selectedMealFoods.reduce((sum, mf) => sum + mf.food.kCal * mf.quantity, 0);
  }, [selectedMeal, selectedMealFoods]);

  const effectiveCalories = useMemo(() => {
    if (!selectedMeal) return 0;
    if (selectedPortions) return Math.round(selectedPortions.totalCalories);
    return Math.round(fullMealCalories);
  }, [selectedMeal, selectedPortions, fullMealCalories]);

  const recentMeals = useMemo(() => {
    return [...allMeals]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 4);
  }, [allMeals]);

  useEffect(() => {
    const fetchGroupInfo = async () => {
      if (group && isOpen) {
        try {
          const info = await fetchGroupDietaryInfo(group.GroupID.toString());
          setGroupDietaryInfo(info);
        } catch (err) {
          console.error('Error fetching group dietary info:', err);
        }
      }
    };
    fetchGroupInfo();
  }, [group, isOpen]);

  useEffect(() => {
    if (!isOpen || !profile?.id) return;
    let cancelled = false;
    GroupChallengesService.getActivePausedChallenges(formatArgentinaYMD())
      .then((data) => {
        if (!cancelled && Array.isArray(data)) {
          setActivePausedChallenges(data);
        }
      })
      .catch(() => {
        if (!cancelled) setActivePausedChallenges([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, profile?.id]);

  const mindfulChallengeMatches = useMemo(() => {
    if (!selectedMeal || activePausedChallenges.length === 0) return [];
    const relevantChallenges = group
      ? activePausedChallenges.filter((c) => c.groupId === group.GroupID)
      : activePausedChallenges;

    return relevantChallenges
      .map((challenge) => {
        const matchedItems = matchPausedFoodsForMeal(
          selectedMeal,
          challenge.pausedFoods,
          selectedPortions
        );
        return matchedItems.length > 0 ? { challenge, matchedItems } : null;
      })
      .filter((entry): entry is { challenge: ActivePausedChallenge; matchedItems: string[] } => Boolean(entry));
  }, [selectedMeal, activePausedChallenges, group, selectedPortions]);

  const handleClose = useCallback(() => {
    appliedInitialMealIdRef.current = null;
    setSelectedMeal(null);
    setLoadingInitialMeal(false);
    setIsChangingMeal(false);
    setMealDate(formatArgentinaYMD());
    setMealTime(formatArgentinaHHMM());
    setError(null);
    setShowCreateMeal(false);
    setUseCurrentTime(true);
    setActiveFraction(1);
    setShowPortionSelector(false);
    setSelectedPortions(null);
    setCustomBaseRatios(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) {
      appliedInitialMealIdRef.current = null;
      setLoadingInitialMeal(false);
      setIsChangingMeal(false);
      return;
    }
    if (!resolvedInitialMealId || appliedInitialMealIdRef.current === resolvedInitialMealId) return;

    if (initialMeal && initialMeal.MealID === resolvedInitialMealId && initialMeal.mealFoods?.length > 0) {
      appliedInitialMealIdRef.current = resolvedInitialMealId;
      setSelectedMeal(initialMeal);
      setLoadingInitialMeal(false);
      setIsChangingMeal(false);
      setActiveFraction(1);
      setSelectedPortions(null);
      setCustomBaseRatios(null);
      setShowCreateMeal(false);
      setError(null);
      return;
    }

    const fromContext = allMeals.find((m) => m.MealID === resolvedInitialMealId);
    if (fromContext) {
      appliedInitialMealIdRef.current = resolvedInitialMealId;
      setSelectedMeal(fromContext);
      setLoadingInitialMeal(false);
      setIsChangingMeal(false);
      setActiveFraction(1);
      setSelectedPortions(null);
      setCustomBaseRatios(null);
      setShowCreateMeal(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoadingInitialMeal(true);
    fetch(`${API_BASE_URL}/meals/${resolvedInitialMealId}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((mealData: Meal | null) => {
        if (!cancelled && mealData && mealData.MealID) {
          appliedInitialMealIdRef.current = resolvedInitialMealId;
          setSelectedMeal(mealData);
          setIsChangingMeal(false);
          setActiveFraction(1);
          setSelectedPortions(null);
          setCustomBaseRatios(null);
          setShowCreateMeal(false);
          setError(null);
        }
      })
      .catch(() => {
        // Fallback: user can still pick a meal manually
      })
      .finally(() => {
        if (!cancelled) setLoadingInitialMeal(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, resolvedInitialMealId, initialMeal, allMeals]);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        if (showPortionSelector) setShowPortionSelector(false);
        else handleClose();
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, showPortionSelector, handleClose]);

  const handleSelectMeal = (meal: Meal | null) => {
    setSelectedMeal(meal);
    if (meal) setIsChangingMeal(false);
    setActiveFraction(1);
    setSelectedPortions(null);
    setCustomBaseRatios(null);
    setError(null);
  };

  const buildPortionPayload = (
    meal: Meal,
    fraction: number,
    baseRatios: Record<number, number> | null
  ): PortionData | null => {
    const foods = Array.isArray(meal.mealFoods) ? meal.mealFoods : [];
    const hasCustom =
      baseRatios !== null &&
      Object.values(baseRatios).some((r) => Math.abs(r - 1) > 0.01);
    if (!hasCustom && Math.abs(fraction - 1) < 0.01) {
      return null;
    }
    const baseTotal = foods.reduce((sum, mf) => sum + mf.food.kCal * mf.quantity, 0);
    const foodPortions = foods.map((mf) => {
      const baseRatio = baseRatios ? (baseRatios[mf.food.FoodID] ?? 1) : 1;
      const effectiveFraction = Math.min(1, Math.max(0, baseRatio * fraction));
      return {
        foodId: mf.food.FoodID,
        portionFraction: effectiveFraction,
        absoluteQuantity: Number((mf.quantity * effectiveFraction).toFixed(3)),
      };
    });
    const totalCalories = foods.reduce((sum, mf, idx) => {
      return sum + mf.food.kCal * foodPortions[idx].absoluteQuantity;
    }, 0);
    return {
      mode: 'percentage',
      portionFraction: baseTotal > 0 ? totalCalories / baseTotal : 0,
      foodPortions,
      totalCalories,
    };
  };

  const applyQuickFraction = (fraction: number) => {
    if (!selectedMeal) return;
    setActiveFraction(fraction);
    setSelectedPortions(buildPortionPayload(selectedMeal, fraction, customBaseRatios));
  };

  const getIngredientEffectiveFraction = (foodId: number): number => {
    const existing = selectedPortions?.foodPortions.find((fp) => fp.foodId === foodId);
    if (existing) return existing.portionFraction;
    return activeFraction ?? 1;
  };

  const updateIngredientEffectiveFraction = (foodId: number, nextFraction: number) => {
    if (!selectedMeal) return;
    const foods = Array.isArray(selectedMeal.mealFoods) ? selectedMeal.mealFoods : [];
    const clamped = Math.min(1, Math.max(0, nextFraction));
    const currentMealFraction = activeFraction ?? 1;

    // Build current effective fractions for all foods so changing one never shifts the others
    const currentEffective: Record<number, number> = {};
    for (const mf of foods) {
      currentEffective[mf.food.FoodID] = getIngredientEffectiveFraction(mf.food.FoodID);
    }
    currentEffective[foodId] = clamped;

    let nextMealFraction = currentMealFraction;
    const nextBaseRatios: Record<number, number> = {};

    if (clamped > currentMealFraction + 0.001 || currentMealFraction <= 0) {
      // User raised an ingredient above the overall plate fraction: switch base to full (1)
      nextMealFraction = 1;
      for (const mf of foods) {
        nextBaseRatios[mf.food.FoodID] = currentEffective[mf.food.FoodID];
      }
    } else {
      for (const mf of foods) {
        const eff = currentEffective[mf.food.FoodID];
        nextBaseRatios[mf.food.FoodID] =
          currentMealFraction > 0 ? Math.min(1, eff / currentMealFraction) : eff;
      }
    }

    const hasCustom = Object.values(nextBaseRatios).some((r) => Math.abs(r - 1) > 0.01);
    setActiveFraction(nextMealFraction);
    setCustomBaseRatios(hasCustom ? nextBaseRatios : null);
    setSelectedPortions(
      buildPortionPayload(selectedMeal, nextMealFraction, hasCustom ? nextBaseRatios : null)
    );
  };

  const resetAllIngredients = () => {
    if (!selectedMeal) return;
    setActiveFraction(1);
    setCustomBaseRatios(null);
    setSelectedPortions(null);
  };

  const hasAnyConsumedIngredient = useMemo(() => {
    if (!selectedMeal) return false;
    if (selectedMealFoods.length === 0) return true;
    if (!selectedPortions) return true;
    return selectedPortions.foodPortions.some((fp) => fp.portionFraction > 0);
  }, [selectedMeal, selectedMealFoods.length, selectedPortions]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!selectedMeal) {
      setError('Please select a meal first.');
      return;
    }
    if (!useCurrentTime) {
      if (!mealDate || !mealTime || !isValidYMD(mealDate) || !isValidHHMM(mealTime)) {
        setError('Please enter a valid date and time.');
        return;
      }
      const pickedIso = argentinaDateTimeToISO(mealDate, mealTime);
      if (new Date(pickedIso).getTime() > Date.now() + 60_000) {
        setError('You cannot log a meal in the future.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const finalDateTime = useCurrentTime
        ? new Date().toISOString()
        : argentinaDateTimeToISO(mealDate, mealTime);

      await onSubmit({
        mealId: selectedMeal.MealID,
        date: finalDateTime,
        portions: selectedPortions || undefined,
        mealName: selectedMeal.name,
      });
      handleClose();
    } catch {
      setError('Failed to register meal. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMealAdded = async (newMeal: Meal) => {
    if (profile?.id && newMeal) {
      addMeal(newMeal);
    }
    if (newMeal && newMeal.MealID) {
      handleSelectMeal(newMeal);
    }
    setShowCreateMeal(false);
    setError(null);
  };

  if (!isOpen) return null;

  const isPreselectedMode = Boolean(
    resolvedInitialMealId && selectedMeal && !isChangingMeal && !showCreateMeal
  );

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-card px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Utensils className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-foreground">
                  {group ? `Log Meal for ${group.name}` : 'Log a Meal'}
                </h2>
                {momentLabel && (
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    {momentLabel}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {isPreselectedMode
                  ? 'Customize the ingredients (foods) and portion you ate, then log to History.'
                  : 'Choose your meal, customize the ingredients (foods) and portion you ate, and log to History.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switch Tabs (hidden in compact preselected "Ate this" mode so portions & ingredients appear immediately) */}
        {!isPreselectedMode && (
          <div className="border-b border-border bg-background/60 px-6 py-3">
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/50 p-1">
              <button
                type="button"
                onClick={() => setShowCreateMeal(false)}
                className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                  !showCreateMeal
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Choose Existing Meal
              </button>
              <button
                type="button"
                onClick={() => setShowCreateMeal(true)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                  showCreateMeal
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Create New Meal
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-6">
          {!showCreateMeal ? (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                  {error}
                </div>
              )}

              {group && groupDietaryInfo && (
                <div className="rounded-xl border border-border bg-muted/50 p-3.5 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{group.name}</span> ·{' '}
                  {group.members?.length || 0} members
                  {groupDietaryInfo.dietaryRestrictions.length > 0 && (
                    <>
                      {' · Restrictions: '}
                      <span className="text-foreground">
                        {groupDietaryInfo.dietaryRestrictions.map((r) => r.name).join(', ')}
                      </span>
                    </>
                  )}
                </div>
              )}

              {/* Step 1: Select Meal (compact banner when preselected via "Ate this", full search bar otherwise) */}
              <div className="space-y-3">
                {loadingInitialMeal && !selectedMeal ? (
                  <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 py-6 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    Loading meal ingredients &amp; portions...
                  </div>
                ) : isPreselectedMode && selectedMeal ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-bold text-foreground">
                        {selectedMeal.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {selectedMealFoods.length}{' '}
                        {selectedMealFoods.length === 1 ? 'ingredient' : 'ingredients'} · Full meal:{' '}
                        <span className="font-semibold text-foreground">
                          {Math.round(fullMealCalories)} kcal
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsChangingMeal(true)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5 text-muted-foreground" />
                      Change meal
                    </button>
                  </div>
                ) : (
                  <>
                    <MealSearchBar
                      allMeals={allMeals}
                      selectedMeal={selectedMeal}
                      onMealSelect={handleSelectMeal}
                      userRestrictions={userRestrictions}
                      groupRestrictions={groupRestrictions}
                      isGroupMode={isGroupMode}
                      showCreateButton={true}
                      onCreateClick={() => setShowCreateMeal(true)}
                      showAdvancedFilters={true}
                    />

                    {/* Quick-pick chips for recent meals */}
                    {!selectedMeal && recentMeals.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium text-muted-foreground">Quick pick:</p>
                        <div className="flex flex-wrap gap-2">
                          {recentMeals.map((meal) => (
                            <button
                              key={meal.MealID}
                              type="button"
                              onClick={() => handleSelectMeal(meal)}
                              className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary hover:bg-primary/10"
                            >
                              {meal.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {selectedMeal && mindfulChallengeMatches.length > 0 && (
                  <div
                    role="status"
                    className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
                  >
                    <div className="flex items-start gap-2.5">
                      <HeartHandshake className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                      <div className="space-y-1">
                        <p className="font-semibold text-amber-900 dark:text-amber-200">
                          Mindful check-in · Active challenge
                        </p>
                        {mindfulChallengeMatches.map(({ challenge, matchedItems }) => (
                          <p key={challenge.ChallengeID} className="text-muted-foreground">
                            This meal includes{' '}
                            <span className="font-semibold text-foreground">
                              {matchedItems.join(', ')}
                            </span>
                            , which you&apos;re taking a break from in{' '}
                            <span className="font-semibold text-foreground">{challenge.name}</span>{' '}
                            ({challenge.groupName}).
                          </p>
                        ))}
                        <p className="pt-0.5 text-[11px] text-muted-foreground">
                          Logging honestly always counts — no guilt and no lockouts. You can still log this meal or pick another option.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Inline Portion Pills + Dynamic Plate SVG + Inline Customizable Ingredients (Foods) */}
              {selectedMeal && (
                <div className="space-y-4 rounded-xl border border-border bg-background p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Portion &amp; Ingredients You Ate
                    </span>
                    <div className="flex items-center gap-3">
                      {(customBaseRatios || (activeFraction !== null && activeFraction < 1)) && (
                        <button
                          type="button"
                          onClick={resetAllIngredients}
                          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset all
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowPortionSelector(true)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Exact units
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
                    <div className="grid w-full flex-1 grid-cols-4 gap-2">
                      {QUICK_PORTIONS.map((opt) => {
                        const isActive = activeFraction === opt.fraction;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => applyQuickFraction(opt.fraction)}
                            className={`h-11 rounded-xl border text-xs font-semibold transition-all ${
                              isActive
                                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                                : 'border-border bg-card text-foreground hover:border-primary/60 hover:bg-muted'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <PortionPlateSvg
                      size="md"
                      percentage={
                        selectedPortions
                          ? Math.round(selectedPortions.portionFraction * 100)
                          : Math.round((activeFraction ?? 1) * 100)
                      }
                    />
                  </div>

                  {/* Inline per-ingredient (foods) customizable sliders */}
                  {selectedMealFoods.length > 0 && (
                    <div className="space-y-2.5 border-t border-border pt-3.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-foreground">
                          Ingredients ({selectedMealFoods.length})
                        </span>
                        <span className="font-medium text-muted-foreground">
                          Uncheck or slide to adjust each food
                        </span>
                      </div>

                      <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                        {selectedMealFoods.map((mf) => {
                          const effFraction = getIngredientEffectiveFraction(mf.food.FoodID);
                          const pct = Math.round(effFraction * 100);
                          const isIncluded = effFraction > 0;
                          const consumedQty = Number((mf.quantity * effFraction).toFixed(2));
                          const consumedKcal = Math.round(mf.food.kCal * mf.quantity * effFraction);
                          return (
                            <div
                              key={mf.food.FoodID}
                              className={`rounded-xl border p-2.5 transition-colors ${
                                isIncluded
                                  ? 'border-border bg-card'
                                  : 'border-border/60 bg-muted/40 opacity-75'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <label className="flex min-w-0 cursor-pointer items-center gap-2 text-xs font-semibold text-foreground">
                                  <input
                                    type="checkbox"
                                    checked={isIncluded}
                                    onChange={(e) => {
                                      updateIngredientEffectiveFraction(
                                        mf.food.FoodID,
                                        e.target.checked ? (activeFraction ?? 1) : 0
                                      );
                                    }}
                                    className="h-4 w-4 rounded border-border accent-primary"
                                  />
                                  <span className={`truncate ${!isIncluded ? 'line-through text-muted-foreground' : ''}`}>
                                    {mf.food.name}
                                  </span>
                                </label>
                                <div className="flex shrink-0 items-center gap-2 text-[11px] tabular-nums">
                                  <span className="text-muted-foreground">
                                    {consumedQty}/{mf.quantity} · {pct}%
                                  </span>
                                  <span className={`font-semibold ${isIncluded ? 'text-primary' : 'text-muted-foreground'}`}>
                                    {isIncluded ? `${consumedKcal} kcal` : 'Skipped'}
                                  </span>
                                </div>
                              </div>
                              <div className="mt-1.5 flex items-center gap-2 pl-6">
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={5}
                                  value={pct}
                                  aria-label={`Portion percentage for ${mf.food.name}`}
                                  onChange={(e) =>
                                    updateIngredientEffectiveFraction(
                                      mf.food.FoodID,
                                      Number(e.target.value) / 100
                                    )
                                  }
                                  className="h-1.5 w-full cursor-pointer accent-primary"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {!hasAnyConsumedIngredient && (
                        <p className="text-xs font-medium text-destructive">
                          Select at least one ingredient above 0% to log this meal.
                        </p>
                      )}
                    </div>
                  )}

                  {customBaseRatios && selectedPortions && hasAnyConsumedIngredient && (
                    <p className="flex items-center gap-1 text-xs font-medium text-primary">
                      <Check className="h-3.5 w-3.5" />
                      Custom ingredient breakdown active ({Math.round(selectedPortions.portionFraction * 100)}% ·{' '}
                      {effectiveCalories} kcal)
                    </p>
                  )}
                </div>
              )}

              {/* Step 3: When (Now by default, optional date/time) */}
              <div className="space-y-3 rounded-xl border border-border bg-background p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    When
                  </span>
                  <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setUseCurrentTime(true)}
                      className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                        useCurrentTime
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setUseCurrentTime(false)}
                      className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                        !useCurrentTime
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Calendar className="h-3 w-3" />
                      Pick date &amp; time
                    </button>
                  </div>
                </div>

                {!useCurrentTime && (
                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <div>
                      <label htmlFor="mealDate" className="mb-1 block text-xs font-medium text-muted-foreground">
                        Date
                      </label>
                      <input
                        type="date"
                        id="mealDate"
                        value={mealDate}
                        onChange={(e) => setMealDate(e.target.value)}
                        max={formatArgentinaYMD()}
                        className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                        disabled={isSubmitting}
                      />
                    </div>
                    <div>
                      <label htmlFor="mealTime" className="mb-1 block text-xs font-medium text-muted-foreground">
                        Time
                      </label>
                      <input
                        type="time"
                        id="mealTime"
                        value={mealTime}
                        onChange={(e) => setMealTime(e.target.value)}
                        className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                        disabled={isSubmitting}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Single Clear Submit Button */}
              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  !selectedMeal ||
                  !hasAnyConsumedIngredient ||
                  (!useCurrentTime && (!mealDate || !mealTime))
                }
                className="w-full rounded-xl bg-secondary py-3.5 text-sm font-bold text-secondary-foreground shadow-sm transition-colors hover:bg-secondary/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting
                  ? 'Logging meal...'
                  : selectedMeal
                    ? `Log Meal (${effectiveCalories} kcal)`
                    : 'Select a meal to log'}
              </button>
            </form>
          ) : (
            <AddMealForm
              onFoodAdded={(meal) => handleMealAdded(meal as Meal)}
              onClose={() => setShowCreateMeal(false)}
              initialMealName={undefined}
            />
          )}
        </div>
      </div>

      {/* Optional Custom Ingredient Breakdown Modal */}
      {showPortionSelector && selectedMeal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowPortionSelector(false)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-foreground">Customize Ingredients</h3>
                <p className="text-xs text-muted-foreground">
                  Fine-tune how much of {selectedMeal.name} you consumed
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPortionSelector(false)}
                className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6">
              <MealPortionSelector
                meal={{
                  mealId: selectedMeal.MealID,
                  name: selectedMeal.name,
                  description: selectedMeal.description,
                  mealFoods: selectedMealFoods.map((mf) => ({
                    foodId: mf.food.FoodID,
                    foodName: mf.food.name,
                    quantity: mf.quantity,
                    svgLink: mf.food.svgLink,
                    kCal: mf.food.kCal,
                  })),
                  totalCalories: fullMealCalories,
                }}
                initialPortions={selectedPortions}
                initialMealFraction={activeFraction ?? 1}
                initialBaseRatios={customBaseRatios}
                confirmLabel="Save"
                onConfirm={(portionData) => {
                  const chosenFraction = portionData.selectedMealFraction ?? activeFraction ?? 1;
                  setSelectedPortions(portionData);
                  setActiveFraction(chosenFraction);
                  if (portionData.baseIngredientRatios) {
                    const hasCustom = Object.values(portionData.baseIngredientRatios).some(
                      (r) => Math.abs(r - 1) > 0.01
                    );
                    setCustomBaseRatios(hasCustom ? portionData.baseIngredientRatios : null);
                  }
                  setShowPortionSelector(false);
                }}
                onCancel={() => setShowPortionSelector(false)}
                loading={false}
                profileId={profile?.id}
                date={
                  !useCurrentTime && mealDate && mealTime
                    ? new Date(`${mealDate}T${mealTime}`)
                    : new Date()
                }
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
