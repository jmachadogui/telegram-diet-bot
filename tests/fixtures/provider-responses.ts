import type { MealEstimate, ParsedMeal } from "../../src/application/types.js";

export const directEstimateParsedMeal: ParsedMeal = {
  needsClarification: false,
  items: [
    { name: "arroz", quantity: 1, unit: "porcao" },
    { name: "feijao", quantity: 1, unit: "concha" },
    { name: "peito de frango", quantity: 1, unit: "porcao" }
  ]
};

export const directEstimateMealEstimate: MealEstimate = {
  totalCalories: 690,
  items: [
    {
      inputName: "arroz",
      matchedName: "Arroz branco cozido",
      quantity: 1,
      unit: "porcao",
      calories: 250,
      providerFoodId: "fatsecret-arroz"
    },
    {
      inputName: "feijao",
      matchedName: "Feijao carioca",
      quantity: 1,
      unit: "concha",
      calories: 160,
      providerFoodId: "fatsecret-feijao"
    },
    {
      inputName: "peito de frango",
      matchedName: "Peito de frango grelhado",
      quantity: 1,
      unit: "porcao",
      calories: 280,
      providerFoodId: "fatsecret-frango"
    }
  ],
  missingItems: [],
  hasCompleteBreakdown: true
};

export const clarificationParsedMeal: ParsedMeal = {
  needsClarification: true,
  clarificationQuestion: "Foi um pedaco pequeno, medio ou grande?",
  items: [{ name: "pizza", quantity: 1, unit: "pedaco" }]
};
