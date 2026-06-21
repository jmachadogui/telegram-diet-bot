import type { MealItem, MealEstimate, NutritionClient } from "../../application/types.js";
import { FatSecretNutritionError } from "./errors.js";
import {
  normalizeFatSecretMealEstimate,
  normalizeFatSecretQuery,
  readFatSecretFoodDetail,
  readFatSecretSearchFood
} from "./normalizers.js";
import type { FatSecretFoodDetail, FatSecretLookupResult } from "./normalizers.js";

export type FatSecretClientOptions = {
  clientId: string;
  clientSecret: string;
  authUrl?: string;
  apiUrl?: string;
  fetch?: typeof fetch;
  maxRetries?: number;
};

type FatSecretToken = {
  accessToken: string;
  expiresAtMs: number;
};

type FatSecretTokenResponse = {
  access_token?: unknown;
  expires_in?: unknown;
};

const DEFAULT_AUTH_URL = "https://oauth.fatsecret.com/connect/token";
const DEFAULT_API_URL = "https://platform.fatsecret.com/rest/server.api";
const TOKEN_EXPIRY_SKEW_MS = 60_000;

export class FatSecretClient implements NutritionClient {
  private readonly authUrl: string;
  private readonly apiUrl: string;
  private readonly fetch: typeof fetch;
  private readonly maxRetries: number;
  private cachedToken: FatSecretToken | undefined;

  constructor(private readonly options: FatSecretClientOptions) {
    if (options.clientId.trim().length === 0 || options.clientSecret.trim().length === 0) {
      throw new Error("FatSecret client credentials are required");
    }

    this.authUrl = options.authUrl ?? DEFAULT_AUTH_URL;
    this.apiUrl = options.apiUrl ?? DEFAULT_API_URL;
    this.fetch = options.fetch ?? globalThis.fetch;
    this.maxRetries = options.maxRetries ?? 1;
  }

  async estimateCalories(items: MealItem[]): Promise<MealEstimate> {
    console.log("[fatsecret] estimateCalories:start", JSON.stringify({ items }));
    const lookups: FatSecretLookupResult[] = [];

    for (const item of items) {
      const normalizedQuery = normalizeFatSecretQuery(item);
      console.log("[fatsecret] estimateCalories:item", JSON.stringify({ item, normalizedQuery }));
      const searchFood = await this.searchFood(normalizedQuery);
      if (searchFood === undefined) {
        console.log("[fatsecret] estimateCalories:search-miss", JSON.stringify({ item, normalizedQuery }));
        lookups.push({ inputItem: item, normalizedQuery });
        continue;
      }

      const foodDetail = await this.getFoodDetail(searchFood.foodId);
      lookups.push({
        inputItem: item,
        normalizedQuery,
        searchFood,
        foodDetail
      });
    }

    const estimate = normalizeFatSecretMealEstimate(lookups);
    console.log("[fatsecret] estimateCalories:done", JSON.stringify({ lookups, estimate }));
    return estimate;
  }

  private async searchFood(searchExpression: string): Promise<FatSecretLookupResult["searchFood"]> {
    const params = {
      method: "foods.search",
      search_expression: searchExpression,
      max_results: "1",
      format: "json"
    };
    const payload = await this.callApi(params);
    console.log("[fatsecret] foods.search:payload", JSON.stringify({ params, payload }));

    return readFatSecretSearchFood(payload);
  }

  private async getFoodDetail(foodId: string): Promise<FatSecretFoodDetail> {
    const params = {
      method: "food.get.v5",
      food_id: foodId,
      format: "json"
    };
    const payload = await this.callApi(params);
    console.log("[fatsecret] food.get.v5:payload", JSON.stringify({ params, payload }));

    return readFatSecretFoodDetail(payload);
  }

  private async callApi(params: Record<string, string>): Promise<unknown> {
    const token = await this.getAccessToken();

    return this.withRetry(async () => {
      let response: Response;
      try {
        response = await this.fetch(this.apiUrl, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/x-www-form-urlencoded"
          },
          body: new URLSearchParams(params)
        });
      } catch {
        throw new FatSecretNutritionError("FatSecret provider network request failed", "fatsecret_provider_error", true);
      }

      if (!response.ok) {
        throw mapFatSecretHttpError(response.status);
      }

      try {
        return await response.json();
      } catch {
        throw new FatSecretNutritionError(
          "FatSecret provider response was not valid JSON",
          "fatsecret_response_validation_error",
          false
        );
      }
    });
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedToken !== undefined && Date.now() < this.cachedToken.expiresAtMs) {
      console.log("[fatsecret] auth:cache-hit");
      return this.cachedToken.accessToken;
    }

    const payload = await this.withRetry(async () => {
      let response: Response;
      try {
        response = await this.fetch(this.authUrl, {
          method: "POST",
          headers: {
            authorization: `Basic ${Buffer.from(`${this.options.clientId}:${this.options.clientSecret}`).toString("base64")}`,
            "content-type": "application/x-www-form-urlencoded"
          },
          body: new URLSearchParams({
            grant_type: "client_credentials",
            scope: "basic"
          })
        });
      } catch {
        throw new FatSecretNutritionError("FatSecret authentication network request failed", "fatsecret_provider_error", true);
      }

      if (!response.ok) {
        throw mapFatSecretHttpError(response.status);
      }

      try {
        return (await response.json()) as FatSecretTokenResponse;
      } catch {
        throw new FatSecretNutritionError("FatSecret auth response was not valid JSON", "fatsecret_response_validation_error", false);
      }
    });
    console.log(
      "[fatsecret] auth:payload",
      JSON.stringify({
        hasAccessToken: typeof payload.access_token === "string" && payload.access_token.trim().length > 0,
        expiresIn: payload.expires_in
      })
    );

    if (typeof payload.access_token !== "string" || payload.access_token.trim().length === 0) {
      throw new FatSecretNutritionError("FatSecret auth response is missing access token", "fatsecret_auth_error", false);
    }

    const expiresInSeconds = parseExpiresIn(payload.expires_in);
    this.cachedToken = {
      accessToken: payload.access_token,
      expiresAtMs: Date.now() + expiresInSeconds * 1000 - TOKEN_EXPIRY_SKEW_MS
    };

    return this.cachedToken.accessToken;
  }

  private async withRetry<T>(operation: () => Promise<T>): Promise<T> {
    let lastError: FatSecretNutritionError | undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        return await operation();
      } catch (error) {
        if (!(error instanceof FatSecretNutritionError)) {
          throw error;
        }

        lastError = error;
        if (!error.retryable || attempt === this.maxRetries) {
          throw error;
        }
      }
    }

    throw lastError ?? new FatSecretNutritionError("FatSecret provider request failed", "fatsecret_provider_error", true);
  }
}

function parseExpiresIn(value: unknown): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 86_400;
}

function mapFatSecretHttpError(statusCode: number): FatSecretNutritionError {
  if (statusCode === 401 || statusCode === 403) {
    return new FatSecretNutritionError("FatSecret authentication failed", "fatsecret_auth_error", false, statusCode);
  }

  if (statusCode === 429) {
    return new FatSecretNutritionError("FatSecret rate limit exceeded", "fatsecret_rate_limited", true, statusCode);
  }

  return new FatSecretNutritionError("FatSecret provider request failed", "fatsecret_provider_error", statusCode >= 500, statusCode);
}
