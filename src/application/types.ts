export type MealItem = {
  name: string;
  quantity: number;
  unit: string;
};

export type ParsedMeal = {
  needsClarification: boolean;
  clarificationQuestion?: string;
  items: MealItem[];
};

export type MealParserInput = {
  text: string;
  chatId: string;
};

export interface MealParser {
  parsePtBrMeal(input: MealParserInput): Promise<ParsedMeal>;
}

export type MealEstimateItem = {
  inputName: string;
  matchedName: string;
  quantity: number;
  unit: string;
  calories: number;
  providerFoodId: string;
  servingDescription?: string;
};

export type MealEstimateMissingItem = {
  inputName: string;
  normalizedQuery: string;
  reason: "no_match" | "missing_calories";
};

export type MealEstimate = {
  totalCalories: number;
  items: MealEstimateItem[];
  missingItems: MealEstimateMissingItem[];
  hasCompleteBreakdown: boolean;
};

export interface NutritionClient {
  estimateCalories(items: MealItem[]): Promise<MealEstimate>;
}
