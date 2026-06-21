import type { MealEstimate, MealEstimateItem, MealEstimateMissingItem, MealItem } from "../../application/types.js";
import { FatSecretNutritionError } from "./errors.js";

export type FatSecretSearchFood = {
  foodId: string;
  foodName: string;
  foodDescription?: string;
};

export type FatSecretServing = {
  servingDescription?: string;
  metricServingAmount?: number;
  metricServingUnit?: string;
  numberOfUnits?: number;
  measurementDescription?: string;
  calories: number;
};

export type FatSecretFoodDetail = {
  foodId: string;
  foodName: string;
  servings: FatSecretServing[];
};

export type FatSecretLookupResult = {
  inputItem: MealItem;
  normalizedQuery: string;
  searchFood?: FatSecretSearchFood;
  foodDetail?: FatSecretFoodDetail;
};

const STAPLE_QUERY_MAP: Array<[RegExp, string]> = [
  [/\barroz\b/u, "arroz cozido"],
  [/\bfeijao\b/u, "feijao cozido"],
  [/\bpeito de frango\b/u, "peito de frango grelhado"],
  [/\bfrango\b/u, "frango grelhado"],
  [/\bbatata frita\b/u, "batata frita"],
  [/\bpizza\b/u, "pizza"],
  [/\bwhey\b/u, "whey protein"],
  [/\bleite\b/u, "leite"],
  [/\btorrada\b/u, "torrada"],
  [/\bhamburguer\b/u, "hamburguer"]
];

export function normalizeFatSecretQuery(item: MealItem): string {
  const normalizedName = normalizeText(item.name);

  for (const [pattern, query] of STAPLE_QUERY_MAP) {
    if (pattern.test(normalizedName)) {
      return query;
    }
  }

  return normalizedName;
}

export function readFatSecretSearchFood(payload: unknown): FatSecretSearchFood | undefined {
  assertNoFatSecretError(payload);

  if (!isRecord(payload) || !isRecord(payload.foods)) {
    throw validationError("FatSecret search response is missing foods");
  }

  const totalResults = parseOptionalNumber(payload.foods.total_results);
  if (totalResults === 0) {
    return undefined;
  }

  const firstFood = firstRecord(payload.foods.food);
  if (firstFood === undefined) {
    return undefined;
  }

  if (typeof firstFood.food_id !== "string" || firstFood.food_id.trim().length === 0) {
    throw validationError("FatSecret search food is missing food_id");
  }

  if (typeof firstFood.food_name !== "string" || firstFood.food_name.trim().length === 0) {
    throw validationError("FatSecret search food is missing food_name");
  }

  const result: FatSecretSearchFood = {
    foodId: firstFood.food_id.trim(),
    foodName: firstFood.food_name.trim()
  };

  if (typeof firstFood.food_description === "string" && firstFood.food_description.trim().length > 0) {
    result.foodDescription = firstFood.food_description.trim();
  }

  return result;
}

export function readFatSecretFoodDetail(payload: unknown): FatSecretFoodDetail {
  assertNoFatSecretError(payload);

  if (!isRecord(payload) || !isRecord(payload.food)) {
    throw validationError("FatSecret detail response is missing food");
  }

  const { food } = payload;
  if (typeof food.food_id !== "string" || food.food_id.trim().length === 0) {
    throw validationError("FatSecret detail food is missing food_id");
  }

  if (typeof food.food_name !== "string" || food.food_name.trim().length === 0) {
    throw validationError("FatSecret detail food is missing food_name");
  }

  const servingsContainer = isRecord(food.servings) ? food.servings : undefined;
  const servings = normalizeServings(servingsContainer?.serving);
  if (servings.length === 0) {
    throw validationError("FatSecret detail food is missing servings with calories");
  }

  return {
    foodId: food.food_id.trim(),
    foodName: food.food_name.trim(),
    servings
  };
}

export function normalizeFatSecretMealEstimate(lookups: FatSecretLookupResult[]): MealEstimate {
  const items: MealEstimateItem[] = [];
  const missingItems: MealEstimateMissingItem[] = [];

  for (const lookup of lookups) {
    if (lookup.searchFood === undefined) {
      missingItems.push({
        inputName: lookup.inputItem.name,
        normalizedQuery: lookup.normalizedQuery,
        reason: "no_match"
      });
      continue;
    }

    const itemEstimate = estimateLookupItem(lookup);
    if (itemEstimate === undefined) {
      missingItems.push({
        inputName: lookup.inputItem.name,
        normalizedQuery: lookup.normalizedQuery,
        reason: "missing_calories"
      });
      continue;
    }

    items.push(itemEstimate);
  }

  return {
    totalCalories: items.reduce((total, item) => total + item.calories, 0),
    items,
    missingItems,
    hasCompleteBreakdown: missingItems.length === 0
  };
}

function estimateLookupItem(lookup: FatSecretLookupResult): MealEstimateItem | undefined {
  if (lookup.searchFood === undefined) {
    return undefined;
  }

  const serving = chooseServing(lookup.inputItem, lookup.foodDetail?.servings ?? []);
  const caloriesPerServing = serving?.calories ?? parseCaloriesFromDescription(lookup.searchFood.foodDescription);
  if (caloriesPerServing === undefined) {
    return undefined;
  }

  const multiplier = serving === undefined ? lookup.inputItem.quantity : calculateServingMultiplier(lookup.inputItem, serving);
  const calories = Math.round(caloriesPerServing * multiplier);
  const result: MealEstimateItem = {
    inputName: lookup.inputItem.name,
    matchedName: lookup.foodDetail?.foodName ?? lookup.searchFood.foodName,
    quantity: lookup.inputItem.quantity,
    unit: lookup.inputItem.unit,
    calories,
    providerFoodId: lookup.searchFood.foodId
  };

  if (serving?.servingDescription !== undefined) {
    result.servingDescription = serving.servingDescription;
  }

  return result;
}

function chooseServing(item: MealItem, servings: FatSecretServing[]): FatSecretServing | undefined {
  if (servings.length === 0) {
    return undefined;
  }

  const unit = normalizeText(item.unit);
  if (isGramUnit(unit)) {
    const gramServing = servings.find((serving) => serving.metricServingUnit === "g" && serving.metricServingAmount !== undefined);
    if (gramServing !== undefined) {
      return gramServing;
    }
  }

  if (isMilliliterUnit(unit)) {
    const mlServing = servings.find((serving) => serving.metricServingUnit === "ml" && serving.metricServingAmount !== undefined);
    if (mlServing !== undefined) {
      return mlServing;
    }
  }

  return servings[0];
}

function calculateServingMultiplier(item: MealItem, serving: FatSecretServing): number {
  const unit = normalizeText(item.unit);
  if (isGramUnit(unit) && serving.metricServingUnit === "g" && serving.metricServingAmount !== undefined) {
    return item.quantity / serving.metricServingAmount;
  }

  if (isMilliliterUnit(unit) && serving.metricServingUnit === "ml" && serving.metricServingAmount !== undefined) {
    return item.quantity / serving.metricServingAmount;
  }

  return item.quantity;
}

function normalizeServings(value: unknown): FatSecretServing[] {
  const records = Array.isArray(value) ? value.filter(isRecord) : isRecord(value) ? [value] : [];
  const servings: FatSecretServing[] = [];

  for (const record of records) {
    const calories = parseOptionalNumber(record.calories);
    if (calories === undefined) {
      continue;
    }

    const serving: FatSecretServing = {
      calories
    };
    if (typeof record.serving_description === "string" && record.serving_description.trim().length > 0) {
      serving.servingDescription = record.serving_description.trim();
    }
    const metricServingAmount = parseOptionalNumber(record.metric_serving_amount);
    if (metricServingAmount !== undefined) {
      serving.metricServingAmount = metricServingAmount;
    }
    if (typeof record.metric_serving_unit === "string" && record.metric_serving_unit.trim().length > 0) {
      serving.metricServingUnit = normalizeText(record.metric_serving_unit);
    }
    const numberOfUnits = parseOptionalNumber(record.number_of_units);
    if (numberOfUnits !== undefined) {
      serving.numberOfUnits = numberOfUnits;
    }
    if (typeof record.measurement_description === "string" && record.measurement_description.trim().length > 0) {
      serving.measurementDescription = normalizeText(record.measurement_description);
    }

    servings.push(serving);
  }

  return servings;
}

function assertNoFatSecretError(payload: unknown): void {
  if (!isRecord(payload) || !isRecord(payload.error)) {
    return;
  }

  const code = typeof payload.error.code === "string" ? payload.error.code : "";
  if (code === "13" || code === "14") {
    throw new FatSecretNutritionError("FatSecret authentication failed", "fatsecret_auth_error", false);
  }

  throw new FatSecretNutritionError("FatSecret provider returned an error", "fatsecret_provider_error", false);
}

function parseCaloriesFromDescription(description: string | undefined): number | undefined {
  const match = description?.match(/Calories:\s*([\d.]+)\s*kcal/iu);
  if (match?.[1] === undefined) {
    return undefined;
  }

  return parseRequiredNumber(match[1]);
}

function firstRecord(value: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(value)) {
    return value.find(isRecord);
  }

  return isRecord(value) ? value : undefined;
}

function parseOptionalNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    return parseRequiredNumber(value);
  }

  return undefined;
}

function parseRequiredNumber(value: string | number): number | undefined {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function isGramUnit(unit: string): boolean {
  return unit === "g" || unit === "grama" || unit === "gramas";
}

function isMilliliterUnit(unit: string): boolean {
  return unit === "ml" || unit === "mililitro" || unit === "mililitros";
}

function normalizeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/\s+/gu, " ");
}

function validationError(message: string): FatSecretNutritionError {
  return new FatSecretNutritionError(message, "fatsecret_response_validation_error", false);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
