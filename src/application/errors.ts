import { FatSecretNutritionError } from "../integrations/fatsecret/errors.js";
import { OpenAIMealParseError } from "../integrations/openai/errors.js";
import { TelegramTransportError } from "../integrations/telegram/client.js";

export type ApplicationErrorCode =
  | "meal_parse_failed"
  | "nutrition_lookup_failed"
  | "persistence_failed"
  | "telegram_reply_failed"
  | "internal_processing_failed";

export class ApplicationError extends Error {
  constructor(
    message: string,
    public readonly code: ApplicationErrorCode,
    public readonly userReason: string,
    public readonly cause?: unknown
  ) {
    super(message);
    this.name = "ApplicationError";
  }
}

export function toApplicationError(error: unknown): ApplicationError {
  if (error instanceof ApplicationError) {
    return error;
  }

  if (error instanceof OpenAIMealParseError) {
    return new ApplicationError(
      "Meal parsing failed",
      "meal_parse_failed",
      "falha ao interpretar a mensagem",
      error
    );
  }

  if (error instanceof FatSecretNutritionError) {
    return new ApplicationError(
      "Nutrition lookup failed",
      "nutrition_lookup_failed",
      "falha ao consultar as calorias",
      error
    );
  }

  if (error instanceof TelegramTransportError) {
    return new ApplicationError(
      "Telegram reply failed",
      "telegram_reply_failed",
      "falha ao enviar a resposta",
      error
    );
  }

  if (error instanceof Error) {
    return new ApplicationError("Persistence or processing failed", "persistence_failed", "falha ao salvar o registro", error);
  }

  return new ApplicationError(
    "Unknown processing failure",
    "internal_processing_failed",
    "falha interna de processamento",
    error
  );
}

