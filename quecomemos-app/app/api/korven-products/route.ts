import { NextRequest, NextResponse } from 'next/server';

export interface ExternalProduct {
  name: string;
  type: 'meal' | 'food';
  category?: string;
  area?: string;
  thumb?: string;
  ingredients?: string[];
}

interface TheMealDBMeal {
  strMeal?: string;
  strCategory?: string;
  strArea?: string;
  strMealThumb?: string;
  [key: string]: string | null | undefined;
}

interface TheMealDBIngredient {
  strIngredient?: string;
}

const CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
};

const SEARCH_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
};

function mapMeals(meals: TheMealDBMeal[], maxIngredients = 8): ExternalProduct[] {
  const mapped: ExternalProduct[] = [];
  for (const meal of meals) {
    if (!meal.strMeal?.trim()) continue;
    const seen = new Set<string>();
    const ingredients: string[] = [];
    for (let i = 1; i <= 20 && ingredients.length < maxIngredients; i++) {
      const raw = meal[`strIngredient${i}`]?.trim();
      if (raw && !seen.has(raw.toLowerCase())) {
        seen.add(raw.toLowerCase());
        ingredients.push(raw);
      }
    }
    mapped.push({
      name: meal.strMeal.trim(),
      type: 'meal',
      category: meal.strCategory || undefined,
      area: meal.strArea || undefined,
      thumb: meal.strMealThumb || undefined,
      ingredients,
    });
  }
  return mapped;
}

function mapIngredients(
  ingredients: TheMealDBIngredient[],
  query: string,
  limit: number,
): ExternalProduct[] {
  const normalizedQuery = query.trim().toLowerCase();
  const names: string[] = [];
  for (const item of ingredients) {
    const name = item.strIngredient?.trim();
    if (name) names.push(name);
  }

  let filtered: string[];
  if (normalizedQuery) {
    const startsWith: string[] = [];
    const contains: string[] = [];
    for (const name of names) {
      const lower = name.toLowerCase();
      if (lower.startsWith(normalizedQuery)) {
        startsWith.push(name);
      } else if (lower.includes(normalizedQuery)) {
        contains.push(name);
      }
    }
    filtered = [...startsWith, ...contains].slice(0, limit);
  } else {
    filtered = names.slice(0, limit);
  }

  return filtered.map((ingredientName) => ({
    name: ingredientName,
    type: 'food',
    thumb: `https://www.themealdb.com/images/ingredients/${encodeURIComponent(ingredientName)}-small.png`,
  }));
}

export async function GET(request: NextRequest) {
  try {
    const q = (request.nextUrl.searchParams.get('q') || '').trim();
    const typeParam = request.nextUrl.searchParams.get('type');
    const wantMeals = typeParam !== 'food';
    const wantFoods = typeParam !== 'meal';

    const mealsUrl = `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`;
    const ingredientsUrl = 'https://www.themealdb.com/api/json/v1/1/list.php?i=list';

    const [mealsRes, ingredientsRes] = await Promise.allSettled([
      wantMeals
        ? fetch(mealsUrl, {
            headers: { Accept: 'application/json' },
            next: { revalidate: q ? 300 : 3600 },
          })
        : Promise.resolve(null),
      wantFoods
        ? fetch(ingredientsUrl, {
            headers: { Accept: 'application/json' },
            next: { revalidate: 3600 },
          })
        : Promise.resolve(null),
    ]);

    const products: ExternalProduct[] = [];

    if (mealsRes.status === 'fulfilled' && mealsRes.value && mealsRes.value.ok) {
      const data = await mealsRes.value.json();
      const meals: TheMealDBMeal[] = Array.isArray(data?.meals) ? data.meals : [];
      const limit = q ? 15 : 25;
      products.push(...mapMeals(meals.slice(0, limit), q ? 8 : 5));
    }

    if (ingredientsRes.status === 'fulfilled' && ingredientsRes.value && ingredientsRes.value.ok) {
      const data = await ingredientsRes.value.json();
      const ingredients: TheMealDBIngredient[] = Array.isArray(data?.meals) ? data.meals : [];
      products.push(...mapIngredients(ingredients, q, q ? 15 : 80));
    }

    if (products.length === 0) {
      return NextResponse.json([], {
        headers: q ? SEARCH_CACHE_HEADERS : { 'Cache-Control': 'no-store' },
      });
    }

    return NextResponse.json(products, {
      headers: q ? SEARCH_CACHE_HEADERS : CACHE_HEADERS,
    });
  } catch (error) {
    console.warn('TheMealDB API unavailable:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json([], { headers: { 'Cache-Control': 'no-store' } });
  }
}
