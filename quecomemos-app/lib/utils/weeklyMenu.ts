import type { WeeklyMenuEntry } from '@/lib/types/groupChallenges';
import type { Meal } from '@/lib/contexts/MealsContext';
import { addDaysYMD, formatYMDDisplay } from '@/lib/utils/timezone';

export const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/**
 * Formats a Monday-to-Sunday date range label (e.g. "Nov 23 – Nov 29" or "Nov 23 – Nov 29, 2026").
 */
export function formatWeekRangeLabel(weekStartYMD: string, includeYear = false): string {
  const endYMD = addDaysYMD(weekStartYMD, 6);
  const startLabel = formatYMDDisplay(weekStartYMD, 'en-US', { month: 'short', day: 'numeric' });
  const endLabel = formatYMDDisplay(endYMD, 'en-US', { month: 'short', day: 'numeric' });
  return includeYear ? `${startLabel} – ${endLabel}, ${endYMD.slice(0, 4)}` : `${startLabel} – ${endLabel}`;
}

/**
 * Computes total rounded calories for any meal-like object with mealFoods.
 */
export function getMealCalories(
  meal: { mealFoods?: Array<{ quantity?: number; food?: { kCal?: number } }> } | null | undefined
): number {
  if (!meal?.mealFoods?.length) return 0;
  return Math.round(
    meal.mealFoods.reduce(
      (sum, mf) => sum + (mf.quantity || 1) * (mf.food?.kCal || 0),
      0
    )
  );
}

/**
 * Computes total rounded calories for a weekly menu entry.
 */
export function getEntryCalories(entry: WeeklyMenuEntry | undefined): number {
  return getMealCalories(entry?.meal);
}

/**
 * Indexes weekly menu entries by `${YYYY-MM-DD}_${moment}` for O(1) slot lookups.
 */
export function indexEntriesBySlot(entries: WeeklyMenuEntry[]): Map<string, WeeklyMenuEntry> {
  const map = new Map<string, WeeklyMenuEntry>();
  entries.forEach((entry) => {
    map.set(`${entry.date.slice(0, 10)}_${entry.moment}`, entry);
  });
  return map;
}

export interface TodayConsumptionSummary {
  ConsumptionID: number;
  name: string;
  description?: string | null;
  totalKcal?: number;
  consumptionMeals?: Array<{
    mealId?: number;
    meal?: { MealID?: number; name?: string };
  }>;
}

const ALL_MOMENT_LABELS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

function hasMomentTag(consumption: TodayConsumptionSummary, momentLower: string): boolean {
  const text = `${consumption.name || ''} ${consumption.description || ''}`.toLowerCase();
  return (
    text.includes(`(${momentLower})`) ||
    text.includes(`logged for ${momentLower}`)
  );
}

/**
 * Matches one of today's individual consumptions against a menu slot (Breakfast/Lunch/Dinner).
 * Priority: explicit moment tag first, then planned mealId match (excluding consumptions tagged for another moment).
 */
export function findLoggedConsumptionForSlot(
  consumptions: TodayConsumptionSummary[],
  momentLabel: string,
  plannedMealId?: number | null
): TodayConsumptionSummary | null {
  if (!Array.isArray(consumptions) || consumptions.length === 0) return null;
  const targetLower = momentLabel.trim().toLowerCase();

  const byMoment = consumptions.find((c) => hasMomentTag(c, targetLower));
  if (byMoment) return byMoment;

  if (plannedMealId) {
    const otherMoments = ALL_MOMENT_LABELS.filter((m) => m !== targetLower);
    const byMealId = consumptions.find((c) => {
      const taggedOther = otherMoments.some((other) => hasMomentTag(c, other));
      if (taggedOther) return false;
      return Boolean(
        c.consumptionMeals?.some(
          (cm) => cm.mealId === plannedMealId || cm.meal?.MealID === plannedMealId
        )
      );
    });
    if (byMealId) return byMealId;
  }

  return null;
}

export function getLoggedDishName(consumption: TodayConsumptionSummary): string {
  const mealName = consumption.consumptionMeals?.[0]?.meal?.name;
  if (mealName && mealName.trim()) return mealName.trim();
  return (consumption.name || 'Meal')
    .replace(/\s*\((breakfast|lunch|dinner|snack)\)\s*$/i, '')
    .replace(/^Consumption of\s+/i, '')
    .replace(/\s+at\s+\d.*$/i, '')
    .trim();
}

/**
 * Converts a WeeklyMenuEntry's embedded meal (which already includes mealFoods + FoodID + kCal)
 * into a Meal object so RegisterMealModal can display ingredients & portions immediately on frame 0.
 */
export function menuEntryMealToMeal(entry: WeeklyMenuEntry | null | undefined): Meal | null {
  const meal = entry?.meal;
  if (!meal || !meal.MealID || !Array.isArray(meal.mealFoods)) return null;

  const validFoods = meal.mealFoods.filter(
    (mf): mf is { quantity: number; food: { FoodID: number; name: string; kCal: number } } =>
      typeof mf.food?.FoodID === 'number' && typeof mf.food?.name === 'string'
  );
  if (validFoods.length === 0) return null;

  return {
    MealID: meal.MealID,
    name: meal.name,
    description: meal.description ?? undefined,
    createdAt: '',
    updatedAt: '',
    profileId: '',
    profile: { id: '', role: 'user' },
    mealFoods: validFoods.map((mf) => ({
      quantity: mf.quantity || 1,
      food: {
        FoodID: mf.food.FoodID,
        name: mf.food.name,
        kCal: mf.food.kCal || 0,
      },
    })),
  };
}
