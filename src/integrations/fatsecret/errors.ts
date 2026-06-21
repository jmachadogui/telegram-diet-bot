export type FatSecretNutritionErrorCode =
  | "fatsecret_auth_error"
  | "fatsecret_rate_limited"
  | "fatsecret_provider_error"
  | "fatsecret_response_validation_error";

export class FatSecretNutritionError extends Error {
  constructor(
    message: string,
    public readonly code: FatSecretNutritionErrorCode,
    public readonly retryable: boolean,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "FatSecretNutritionError";
  }
}
