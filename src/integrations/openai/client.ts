import type { MealParser, MealParserInput, ParsedMeal } from "../../application/types.js";
import { OpenAIMealParseError } from "./errors.js";
import { parsedMealJsonSchema, validateParsedMealResponse } from "./schema.js";

export type OpenAIMealParserOptions = {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  maxRetries?: number;
};

type ChatCompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
      parsed?: unknown;
    };
  }>;
};

const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";

export class OpenAIMealParser implements MealParser {
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;
  private readonly maxRetries: number;
  private readonly model: string;

  constructor(private readonly options: OpenAIMealParserOptions) {
    if (options.apiKey.trim().length === 0) {
      throw new Error("OpenAI API key is required");
    }

    this.baseUrl = options.baseUrl ?? DEFAULT_OPENAI_BASE_URL;
    this.fetch = options.fetch ?? globalThis.fetch;
    this.maxRetries = options.maxRetries ?? 1;
    this.model = options.model ?? DEFAULT_OPENAI_MODEL;
  }

  async parsePtBrMeal(input: MealParserInput): Promise<ParsedMeal> {
    let lastError: OpenAIMealParseError | undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        return await this.parsePtBrMealOnce(input);
      } catch (error) {
        if (!(error instanceof OpenAIMealParseError)) {
          throw error;
        }

        lastError = error;
        if (!error.retryable || attempt === this.maxRetries) {
          throw error;
        }
      }
    }

    throw lastError ?? new OpenAIMealParseError("OpenAI meal parse failed", "openai_provider_error", true);
  }

  private async parsePtBrMealOnce(input: MealParserInput): Promise<ParsedMeal> {
    let response: Response;

    try {
      response = await this.fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.options.apiKey}`,
          "content-type": "application/json"
        },
        body: JSON.stringify(this.buildRequestBody(input.text))
      });
    } catch {
      throw new OpenAIMealParseError("OpenAI meal parse network request failed", "openai_provider_error", true);
    }

    if (!response.ok) {
      throw mapOpenAIHttpError(response.status);
    }

    let payload: ChatCompletionResponse;
    try {
      payload = (await response.json()) as ChatCompletionResponse;
    } catch {
      throw new OpenAIMealParseError("OpenAI meal parse response was not valid JSON", "openai_response_validation_error", false);
    }

    return validateParsedMealResponse(extractParsedPayload(payload));
  }

  private buildRequestBody(text: string): Record<string, unknown> {
    return {
      model: this.model,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "Voce extrai alimentos de mensagens em portugues do Brasil para estimativa de calorias. " +
            "Responda somente no schema JSON. Pergunte no maximo uma duvida curta quando a mensagem for ambigua demais."
        },
        {
          role: "user",
          content: text
        }
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "parsed_meal",
          strict: true,
          schema: parsedMealJsonSchema
        }
      }
    };
  }
}

function extractParsedPayload(payload: ChatCompletionResponse): unknown {
  const message = payload.choices?.[0]?.message;
  if (message?.parsed !== undefined) {
    return message.parsed;
  }

  if (typeof message?.content !== "string" || message.content.trim().length === 0) {
    throw new OpenAIMealParseError("OpenAI meal parse response did not include content", "openai_response_validation_error", false);
  }

  try {
    return JSON.parse(message.content) as unknown;
  } catch {
    throw new OpenAIMealParseError("OpenAI meal parse content was not valid JSON", "openai_response_validation_error", false);
  }
}

function mapOpenAIHttpError(statusCode: number): OpenAIMealParseError {
  if (statusCode === 401 || statusCode === 403) {
    return new OpenAIMealParseError("OpenAI authentication failed", "openai_auth_error", false, statusCode);
  }

  if (statusCode === 429) {
    return new OpenAIMealParseError("OpenAI rate limit exceeded", "openai_rate_limited", true, statusCode);
  }

  return new OpenAIMealParseError("OpenAI provider request failed", "openai_provider_error", statusCode >= 500, statusCode);
}
