import { describe, expect, it } from "vitest";

import type { MealItem } from "../../src/application/types.js";
import { FatSecretClient } from "../../src/integrations/fatsecret/client.js";
import { FatSecretNutritionError } from "../../src/integrations/fatsecret/errors.js";
import {
  normalizeFatSecretMealEstimate,
  normalizeFatSecretQuery,
  readFatSecretFoodDetail,
  readFatSecretSearchFood
} from "../../src/integrations/fatsecret/normalizers.js";

describe("FatSecret normalizers", () => {
  it("normalizes curated PT-BR staple food names before provider lookup", () => {
    expect(normalizeFatSecretQuery({ name: "Feijão", quantity: 100, unit: "g" })).toBe("feijao cozido");
    expect(normalizeFatSecretQuery({ name: "Peito de frango", quantity: 100, unit: "g" })).toBe("peito de frango grelhado");
  });

  it("computes the expected total calories when multiple matched food items are returned", () => {
    const estimate = normalizeFatSecretMealEstimate([
      {
        inputItem: { name: "arroz", quantity: 100, unit: "g" },
        normalizedQuery: "arroz cozido",
        searchFood: { foodId: "1", foodName: "Arroz cozido" },
        foodDetail: {
          foodId: "1",
          foodName: "Arroz cozido",
          servings: [{ calories: 128, metricServingAmount: 100, metricServingUnit: "g", servingDescription: "100 g" }]
        }
      },
      {
        inputItem: { name: "feijao", quantity: 100, unit: "g" },
        normalizedQuery: "feijao cozido",
        searchFood: { foodId: "2", foodName: "Feijao cozido" },
        foodDetail: {
          foodId: "2",
          foodName: "Feijao cozido",
          servings: [{ calories: 76, metricServingAmount: 100, metricServingUnit: "g", servingDescription: "100 g" }]
        }
      },
      {
        inputItem: { name: "peito de frango", quantity: 120, unit: "g" },
        normalizedQuery: "peito de frango grelhado",
        searchFood: { foodId: "3", foodName: "Peito de frango grelhado" },
        foodDetail: {
          foodId: "3",
          foodName: "Peito de frango grelhado",
          servings: [{ calories: 165, metricServingAmount: 100, metricServingUnit: "g", servingDescription: "100 g" }]
        }
      }
    ]);

    expect(estimate).toEqual({
      totalCalories: 402,
      hasCompleteBreakdown: true,
      missingItems: [],
      items: [
        {
          inputName: "arroz",
          matchedName: "Arroz cozido",
          quantity: 100,
          unit: "g",
          calories: 128,
          providerFoodId: "1",
          servingDescription: "100 g"
        },
        {
          inputName: "feijao",
          matchedName: "Feijao cozido",
          quantity: 100,
          unit: "g",
          calories: 76,
          providerFoodId: "2",
          servingDescription: "100 g"
        },
        {
          inputName: "peito de frango",
          matchedName: "Peito de frango grelhado",
          quantity: 120,
          unit: "g",
          calories: 198,
          providerFoodId: "3",
          servingDescription: "100 g"
        }
      ]
    });
  });

  it("returns a normalized no-match result without crashing the application contract", () => {
    const estimate = normalizeFatSecretMealEstimate([
      {
        inputItem: { name: "comida inventada", quantity: 1, unit: "porcao" },
        normalizedQuery: "comida inventada"
      }
    ]);

    expect(estimate).toEqual({
      totalCalories: 0,
      items: [],
      missingItems: [
        {
          inputName: "comida inventada",
          normalizedQuery: "comida inventada",
          reason: "no_match"
        }
      ],
      hasCompleteBreakdown: false
    });
  });

  it("uses search-description calories when detailed servings are unavailable", () => {
    expect(
      normalizeFatSecretMealEstimate([
        {
          inputItem: { name: "pizza", quantity: 2, unit: "pedaco" },
          normalizedQuery: "pizza",
          searchFood: {
            foodId: "10",
            foodName: "Pizza",
            foodDescription: "Per 1 serving - Calories: 285kcal | Fat: 10.00g"
          }
        }
      ])
    ).toMatchObject({
      totalCalories: 570,
      hasCompleteBreakdown: true,
      items: [{ inputName: "pizza", calories: 570 }]
    });
  });

  it("marks matched foods without calories as missing calorie data", () => {
    expect(
      normalizeFatSecretMealEstimate([
        {
          inputItem: { name: "torrada", quantity: 1, unit: "unidade" },
          normalizedQuery: "torrada",
          searchFood: {
            foodId: "11",
            foodName: "Torrada",
            foodDescription: "Per 1 serving - Fat: 1.00g"
          }
        }
      ])
    ).toEqual({
      totalCalories: 0,
      items: [],
      missingItems: [{ inputName: "torrada", normalizedQuery: "torrada", reason: "missing_calories" }],
      hasCompleteBreakdown: false
    });
  });

  it("scales milliliter servings and falls back to the first serving for non-metric units", () => {
    const estimate = normalizeFatSecretMealEstimate([
      {
        inputItem: { name: "leite", quantity: 200, unit: "ml" },
        normalizedQuery: "leite",
        searchFood: { foodId: "20", foodName: "Leite" },
        foodDetail: {
          foodId: "20",
          foodName: "Leite",
          servings: [{ calories: 60, metricServingAmount: 100, metricServingUnit: "ml", servingDescription: "100 ml" }]
        }
      },
      {
        inputItem: { name: "hamburguer", quantity: 1, unit: "unidade" },
        normalizedQuery: "hamburguer",
        searchFood: { foodId: "21", foodName: "Hamburguer" },
        foodDetail: {
          foodId: "21",
          foodName: "Hamburguer",
          servings: [{ calories: 300, servingDescription: "1 unidade" }]
        }
      }
    ]);

    expect(estimate.totalCalories).toBe(420);
    expect(estimate.items).toMatchObject([{ calories: 120 }, { calories: 300 }]);
  });

  it("reads provider search and detail payload variants used by FatSecret JSON responses", () => {
    expect(
      readFatSecretSearchFood({
        foods: {
          total_results: "1",
          food: {
            food_id: "1",
            food_name: "Arroz cozido",
            food_description: "Per 100g - Calories: 128kcal | Fat: 0.28g"
          }
        }
      })
    ).toEqual({
      foodId: "1",
      foodName: "Arroz cozido",
      foodDescription: "Per 100g - Calories: 128kcal | Fat: 0.28g"
    });

    expect(
      readFatSecretFoodDetail({
        food: {
          food_id: "1",
          food_name: "Arroz cozido",
          servings: {
            serving: {
              serving_description: "100 g",
              metric_serving_amount: "100",
              metric_serving_unit: "g",
              calories: "128"
            }
          }
        }
      })
    ).toEqual({
      foodId: "1",
      foodName: "Arroz cozido",
      servings: [{ calories: 128, metricServingAmount: 100, metricServingUnit: "g", servingDescription: "100 g" }]
    });
  });

  it("handles array search payloads and validates malformed provider payloads", () => {
    expect(
      readFatSecretSearchFood({
        foods: {
          food: [
            {
              food_id: "2",
              food_name: "Feijao cozido"
            }
          ]
        }
      })
    ).toEqual({
      foodId: "2",
      foodName: "Feijao cozido"
    });

    expect(readFatSecretSearchFood({ foods: { total_results: "1" } })).toBeUndefined();
    expect(() => readFatSecretSearchFood({})).toThrow(
      new FatSecretNutritionError("FatSecret search response is missing foods", "fatsecret_response_validation_error", false)
    );
    expect(() => readFatSecretSearchFood({ foods: { food: { food_name: "Arroz" } } })).toThrow(
      new FatSecretNutritionError("FatSecret search food is missing food_id", "fatsecret_response_validation_error", false)
    );
    expect(() => readFatSecretSearchFood({ foods: { food: { food_id: "1" } } })).toThrow(
      new FatSecretNutritionError("FatSecret search food is missing food_name", "fatsecret_response_validation_error", false)
    );
  });

  it("validates malformed detail payloads and provider body errors", () => {
    expect(() => readFatSecretFoodDetail({})).toThrow(
      new FatSecretNutritionError("FatSecret detail response is missing food", "fatsecret_response_validation_error", false)
    );
    expect(() => readFatSecretFoodDetail({ food: { food_name: "Arroz" } })).toThrow(
      new FatSecretNutritionError("FatSecret detail food is missing food_id", "fatsecret_response_validation_error", false)
    );
    expect(() => readFatSecretFoodDetail({ food: { food_id: "1" } })).toThrow(
      new FatSecretNutritionError("FatSecret detail food is missing food_name", "fatsecret_response_validation_error", false)
    );
    expect(() =>
      readFatSecretFoodDetail({
        food: {
          food_id: "1",
          food_name: "Arroz",
          servings: { serving: { calories: "invalid" } }
        }
      })
    ).toThrow(
      new FatSecretNutritionError("FatSecret detail food is missing servings with calories", "fatsecret_response_validation_error", false)
    );
    expect(() => readFatSecretSearchFood({ error: { code: "107", message: "bad parameter" } })).toThrow(
      new FatSecretNutritionError("FatSecret provider returned an error", "fatsecret_provider_error", false)
    );
  });
});

describe("FatSecret client", () => {
  it("requires client credentials at construction time", () => {
    expect(() => new FatSecretClient({ clientId: "", clientSecret: "secret" })).toThrow("FatSecret client credentials are required");
    expect(() => new FatSecretClient({ clientId: "client", clientSecret: "" })).toThrow("FatSecret client credentials are required");
  });

  it("authenticates, looks up staple foods, and returns normalized item-level calories", async () => {
    const searchExpressions: string[] = [];
    const client = new FatSecretClient({
      clientId: "client-id",
      clientSecret: "client-secret",
      fetch: (url, init) => {
        if (urlToString(url).includes("oauth")) {
          return Promise.resolve(Response.json({ access_token: "access-token", expires_in: 86400 }));
        }

        const body = searchParamsFromBody(init);
        const method = body.get("method");
        if (method === "foods.search") {
          const searchExpression = body.get("search_expression") ?? "";
          searchExpressions.push(searchExpression);
          return Promise.resolve(Response.json(searchPayload(foodIdForSearch(searchExpression), searchExpression)));
        }

        if (method === "food.get.v5") {
          return Promise.resolve(Response.json(detailPayload(body.get("food_id") ?? "")));
        }

        return Promise.resolve(new Response("unexpected", { status: 500 }));
      }
    });

    const items: MealItem[] = [
      { name: "arroz", quantity: 100, unit: "g" },
      { name: "feijao", quantity: 100, unit: "g" },
      { name: "frango", quantity: 120, unit: "g" }
    ];

    await expect(client.estimateCalories(items)).resolves.toMatchObject({
      totalCalories: 402,
      hasCompleteBreakdown: true,
      missingItems: [],
      items: [
        { inputName: "arroz", matchedName: "arroz cozido", calories: 128 },
        { inputName: "feijao", matchedName: "feijao cozido", calories: 76 },
        { inputName: "frango", matchedName: "frango grelhado", calories: 198 }
      ]
    });
    expect(searchExpressions).toEqual(["arroz cozido", "feijao cozido", "frango grelhado"]);
  });

  it("does not request food details when search returns empty matches", async () => {
    let detailCalls = 0;
    const client = new FatSecretClient({
      clientId: "client-id",
      clientSecret: "client-secret",
      fetch: (url, init) => {
        if (urlToString(url).includes("oauth")) {
          return Promise.resolve(Response.json({ access_token: "access-token", expires_in: 86400 }));
        }

        const body = searchParamsFromBody(init);
        if (body.get("method") === "food.get.v5") {
          detailCalls += 1;
        }

        return Promise.resolve(Response.json({ foods: { total_results: "0" } }));
      }
    });

    await expect(client.estimateCalories([{ name: "comida inventada", quantity: 1, unit: "porcao" }])).resolves.toEqual({
      totalCalories: 0,
      items: [],
      missingItems: [
        {
          inputName: "comida inventada",
          normalizedQuery: "comida inventada",
          reason: "no_match"
        }
      ],
      hasCompleteBreakdown: false
    });
    expect(detailCalls).toBe(0);
  });

  it("maps rate-limit failures into a stable application error code", async () => {
    const client = new FatSecretClient({
      clientId: "client-id",
      clientSecret: "client-secret",
      maxRetries: 0,
      fetch: (url) => {
        if (urlToString(url).includes("oauth")) {
          return Promise.resolve(Response.json({ access_token: "access-token", expires_in: 86400 }));
        }

        return Promise.resolve(new Response("too many requests", { status: 429 }));
      }
    });

    await expect(client.estimateCalories([{ name: "arroz", quantity: 100, unit: "g" }])).rejects.toMatchObject({
      name: "FatSecretNutritionError",
      code: "fatsecret_rate_limited",
      retryable: true,
      statusCode: 429
    });
  });

  it("caches the FatSecret access token between estimates", async () => {
    let authCalls = 0;
    const client = new FatSecretClient({
      clientId: "client-id",
      clientSecret: "client-secret",
      fetch: (url, init) => {
        if (urlToString(url).includes("oauth")) {
          authCalls += 1;
          return Promise.resolve(Response.json({ access_token: "access-token" }));
        }

        const body = searchParamsFromBody(init);
        if (body.get("method") === "foods.search") {
          return Promise.resolve(Response.json(searchPayload("1", "arroz cozido")));
        }

        return Promise.resolve(Response.json(detailPayload("1")));
      }
    });

    await client.estimateCalories([{ name: "arroz", quantity: 100, unit: "g" }]);
    await client.estimateCalories([{ name: "arroz", quantity: 100, unit: "g" }]);

    expect(authCalls).toBe(1);
  });

  it("maps auth and transport failures into sanitized FatSecret errors", async () => {
    const missingTokenClient = new FatSecretClient({
      clientId: "client-id",
      clientSecret: "client-secret",
      fetch: () => Promise.resolve(Response.json({ expires_in: 86400 }))
    });
    await expect(missingTokenClient.estimateCalories([{ name: "arroz", quantity: 100, unit: "g" }])).rejects.toMatchObject({
      code: "fatsecret_auth_error",
      retryable: false
    });

    const authFailureClient = new FatSecretClient({
      clientId: "client-id",
      clientSecret: "client-secret",
      fetch: () => Promise.resolve(new Response("unauthorized", { status: 401 }))
    });
    await expect(authFailureClient.estimateCalories([{ name: "arroz", quantity: 100, unit: "g" }])).rejects.toMatchObject({
      code: "fatsecret_auth_error",
      retryable: false,
      statusCode: 401
    });

    const networkFailureClient = new FatSecretClient({
      clientId: "client-id",
      clientSecret: "client-secret",
      maxRetries: 0,
      fetch: () => Promise.reject(new Error("network down"))
    });
    await expect(networkFailureClient.estimateCalories([{ name: "arroz", quantity: 100, unit: "g" }])).rejects.toMatchObject({
      code: "fatsecret_provider_error",
      retryable: true
    });
  });

  it("maps FatSecret OAuth body errors without exposing provider detail", () => {
    expect(() =>
      readFatSecretSearchFood({
        error: {
          code: "13",
          message: "invalid token with provider internals"
        }
      })
    ).toThrow(new FatSecretNutritionError("FatSecret authentication failed", "fatsecret_auth_error", false));
  });
});

function searchPayload(foodId: string, foodName: string): unknown {
  return {
    foods: {
      total_results: "1",
      food: {
        food_id: foodId,
        food_name: foodName,
        food_description: `Per 100g - Calories: ${caloriesForFoodId(foodId)}kcal`
      }
    }
  };
}

function detailPayload(foodId: string): unknown {
  const foodNameById: Record<string, string> = {
    "1": "arroz cozido",
    "2": "feijao cozido",
    "3": "frango grelhado"
  };

  return {
    food: {
      food_id: foodId,
      food_name: foodNameById[foodId],
      servings: {
        serving: {
          serving_description: "100 g",
          metric_serving_amount: "100",
          metric_serving_unit: "g",
          calories: String(caloriesForFoodId(foodId))
        }
      }
    }
  };
}

function foodIdForSearch(searchExpression: string): string {
  const idsBySearch: Record<string, string> = {
    "arroz cozido": "1",
    "feijao cozido": "2",
    "frango grelhado": "3"
  };

  return idsBySearch[searchExpression] ?? "999";
}

function caloriesForFoodId(foodId: string): number {
  const caloriesByFoodId: Record<string, number> = {
    "1": 128,
    "2": 76,
    "3": 165
  };

  return caloriesByFoodId[foodId] ?? 0;
}

function urlToString(url: string | URL | Request): string {
  if (typeof url === "string") {
    return url;
  }

  if (url instanceof URL) {
    return url.toString();
  }

  return url.url;
}

function searchParamsFromBody(init: RequestInit | undefined): URLSearchParams {
  if (init?.body instanceof URLSearchParams) {
    return init.body;
  }

  if (typeof init?.body === "string") {
    return new URLSearchParams(init.body);
  }

  throw new Error("Expected URLSearchParams request body");
}
