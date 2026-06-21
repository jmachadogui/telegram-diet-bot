import type { MealItem, ParsedMeal } from "../../application/types.js";
import { OpenAIMealParseError } from "./errors.js";

export const parsedMealJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["needsClarification", "clarificationQuestion", "items"],
  properties: {
    needsClarification: {
      type: "boolean"
    },
    clarificationQuestion: {
      type: ["string", "null"],
      description: "Uma pergunta curta em PT-BR quando a refeicao for ambigua; null caso contrario."
    },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "quantity", "unit"],
        properties: {
          name: {
            type: "string"
          },
          quantity: {
            type: "number",
            exclusiveMinimum: 0
          },
          unit: {
            type: "string"
          }
        }
      }
    }
  }
} as const;

export function validateParsedMealResponse(payload: unknown): ParsedMeal {
  if (!isRecord(payload)) {
    throw validationError("OpenAI meal parse response must be an object");
  }

  if (typeof payload.needsClarification !== "boolean") {
    throw validationError("OpenAI meal parse response is missing needsClarification");
  }

  if (!Array.isArray(payload.items)) {
    throw validationError("OpenAI meal parse response is missing items");
  }

  const items = payload.items.map(validateMealItem);
  const result: ParsedMeal = {
    needsClarification: payload.needsClarification,
    items
  };

  if (payload.clarificationQuestion !== undefined && payload.clarificationQuestion !== null) {
    if (typeof payload.clarificationQuestion !== "string") {
      throw validationError("OpenAI meal parse clarificationQuestion must be a string when present");
    }

    const clarificationQuestion = payload.clarificationQuestion.trim();
    if (clarificationQuestion.length > 0) {
      result.clarificationQuestion = clarificationQuestion;
    }
  }

  return result;
}

function validateMealItem(value: unknown, index: number): MealItem {
  if (!isRecord(value)) {
    throw validationError(`OpenAI meal parse item ${index} must be an object`);
  }

  if (typeof value.name !== "string" || value.name.trim().length === 0) {
    throw validationError(`OpenAI meal parse item ${index} has an invalid name`);
  }

  if (typeof value.quantity !== "number" || !Number.isFinite(value.quantity) || value.quantity <= 0) {
    throw validationError(`OpenAI meal parse item ${index} has an invalid quantity`);
  }

  if (typeof value.unit !== "string" || value.unit.trim().length === 0) {
    throw validationError(`OpenAI meal parse item ${index} has an invalid unit`);
  }

  return {
    name: value.name.trim(),
    quantity: value.quantity,
    unit: value.unit.trim()
  };
}

function validationError(message: string): OpenAIMealParseError {
  return new OpenAIMealParseError(message, "openai_response_validation_error", false);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
