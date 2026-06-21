import { describe, expect, it } from "vitest";

import { OpenAIMealParser } from "../../src/integrations/openai/client.js";
import { OpenAIMealParseError } from "../../src/integrations/openai/errors.js";
import { validateParsedMealResponse } from "../../src/integrations/openai/schema.js";

describe("OpenAI meal parse schema validation", () => {
  it("rejects non-object responses and responses without items", () => {
    expect(() => validateParsedMealResponse(null)).toThrow(
      new OpenAIMealParseError("OpenAI meal parse response must be an object", "openai_response_validation_error", false)
    );

    expect(() => validateParsedMealResponse({ needsClarification: false })).toThrow(
      new OpenAIMealParseError("OpenAI meal parse response is missing items", "openai_response_validation_error", false)
    );
  });

  it("rejects a parse response that omits needsClarification", () => {
    expect(() =>
      validateParsedMealResponse({
        items: [{ name: "arroz", quantity: 1, unit: "porcao" }]
      })
    ).toThrow(new OpenAIMealParseError("OpenAI meal parse response is missing needsClarification", "openai_response_validation_error", false));
  });

  it("rejects item quantities in an invalid shape", () => {
    expect(() =>
      validateParsedMealResponse({
        needsClarification: false,
        items: [{ name: "arroz", quantity: "uma", unit: "porcao" }]
      })
    ).toThrow(new OpenAIMealParseError("OpenAI meal parse item 0 has an invalid quantity", "openai_response_validation_error", false));
  });

  it("rejects invalid item and clarification shapes", () => {
    expect(() =>
      validateParsedMealResponse({
        needsClarification: true,
        clarificationQuestion: 123,
        items: []
      })
    ).toThrow(
      new OpenAIMealParseError(
        "OpenAI meal parse clarificationQuestion must be a string when present",
        "openai_response_validation_error",
        false
      )
    );

    expect(() =>
      validateParsedMealResponse({
        needsClarification: false,
        items: [null]
      })
    ).toThrow(new OpenAIMealParseError("OpenAI meal parse item 0 must be an object", "openai_response_validation_error", false));

    expect(() =>
      validateParsedMealResponse({
        needsClarification: false,
        items: [{ name: "", quantity: 1, unit: "porcao" }]
      })
    ).toThrow(new OpenAIMealParseError("OpenAI meal parse item 0 has an invalid name", "openai_response_validation_error", false));

    expect(() =>
      validateParsedMealResponse({
        needsClarification: false,
        items: [{ name: "arroz", quantity: 1, unit: "" }]
      })
    ).toThrow(new OpenAIMealParseError("OpenAI meal parse item 0 has an invalid unit", "openai_response_validation_error", false));
  });

  it("ignores blank optional clarification text", () => {
    expect(
      validateParsedMealResponse({
        needsClarification: false,
        clarificationQuestion: "   ",
        items: [{ name: " arroz ", quantity: 1, unit: " porcao " }]
      })
    ).toEqual({
      needsClarification: false,
      items: [{ name: "arroz", quantity: 1, unit: "porcao" }]
    });
  });
});

describe("OpenAI meal parser client", () => {
  it("requires an API key at construction time", () => {
    expect(() => new OpenAIMealParser({ apiKey: "" })).toThrow("OpenAI API key is required");
  });

  it("preserves a focused PT-BR clarification question when the model marks the meal as ambiguous", async () => {
    const parser = new OpenAIMealParser({
      apiKey: "test-key",
      fetch: () =>
        Promise.resolve(
          Response.json({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    needsClarification: true,
                    clarificationQuestion: "Qual foi o tamanho do pedaço de pizza?",
                    items: [{ name: "pizza", quantity: 1, unit: "pedaco" }]
                  })
                }
              }
            ]
          })
        )
    });

    await expect(parser.parsePtBrMeal({ chatId: "111", text: "Comi pizza" })).resolves.toEqual({
      needsClarification: true,
      clarificationQuestion: "Qual foi o tamanho do pedaço de pizza?",
      items: [{ name: "pizza", quantity: 1, unit: "pedaco" }]
    });
  });

  it("returns a structured parsed-meal result for PT-BR input through a stubbed provider response", async () => {
    let requestBody: unknown;
    const parser = new OpenAIMealParser({
      apiKey: "test-key",
      fetch: (_url, init) => {
        requestBody = parseJsonBody(init);
        return Promise.resolve(Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  needsClarification: false,
                  clarificationQuestion: null,
                  items: [
                    { name: "arroz", quantity: 1, unit: "porcao" },
                    { name: "feijao", quantity: 1, unit: "porcao" },
                    { name: "peito de frango", quantity: 1, unit: "porcao" }
                  ]
                })
              }
            }
          ]
        }));
      }
    });

    await expect(
      parser.parsePtBrMeal({
        chatId: "111",
        text: "No almoco comi arroz, feijao e peito de frango"
      })
    ).resolves.toEqual({
      needsClarification: false,
      items: [
        { name: "arroz", quantity: 1, unit: "porcao" },
        { name: "feijao", quantity: 1, unit: "porcao" },
        { name: "peito de frango", quantity: 1, unit: "porcao" }
      ]
    });
    expect(requestBody).toMatchObject({
      response_format: {
        type: "json_schema",
        json_schema: {
          strict: true
        }
      }
    });
  });

  it("maps malformed model content to a sanitized validation error", async () => {
    const parser = new OpenAIMealParser({
      apiKey: "test-key",
      fetch: () =>
        Promise.resolve(
          Response.json({
            choices: [
              {
                message: {
                  content: "nao e json"
                }
              }
            ]
          })
        )
    });

    await expect(parser.parsePtBrMeal({ chatId: "111", text: "Comi arroz" })).rejects.toMatchObject({
      name: "OpenAIMealParseError",
      code: "openai_response_validation_error",
      retryable: false
    });
  });

  it("accepts parsed payloads when the provider SDK-style response already includes them", async () => {
    const parser = new OpenAIMealParser({
      apiKey: "test-key",
      fetch: () =>
        Promise.resolve(
          Response.json({
            choices: [
              {
                message: {
                  parsed: {
                    needsClarification: false,
                    clarificationQuestion: null,
                    items: [{ name: "leite", quantity: 200, unit: "ml" }]
                  }
                }
              }
            ]
          })
        )
    });

    await expect(parser.parsePtBrMeal({ chatId: "111", text: "Tomei leite" })).resolves.toEqual({
      needsClarification: false,
      items: [{ name: "leite", quantity: 200, unit: "ml" }]
    });
  });

  it("retries a transient network failure once and returns the parsed meal", async () => {
    let calls = 0;
    const parser = new OpenAIMealParser({
      apiKey: "test-key",
      fetch: () => {
        calls += 1;
        if (calls === 1) {
          return Promise.reject(new Error("temporary network failure"));
        }

        return Promise.resolve(
          Response.json({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    needsClarification: false,
                    clarificationQuestion: null,
                    items: [{ name: "arroz", quantity: 1, unit: "porcao" }]
                  })
                }
              }
            ]
          })
        );
      }
    });

    await expect(parser.parsePtBrMeal({ chatId: "111", text: "Comi arroz" })).resolves.toMatchObject({
      needsClarification: false
    });
    expect(calls).toBe(2);
  });

  it("maps empty provider content and invalid JSON responses to validation errors", async () => {
    const emptyContentParser = new OpenAIMealParser({
      apiKey: "test-key",
      fetch: () => Promise.resolve(Response.json({ choices: [{ message: { content: "" } }] }))
    });
    await expect(emptyContentParser.parsePtBrMeal({ chatId: "111", text: "Comi arroz" })).rejects.toMatchObject({
      code: "openai_response_validation_error",
      retryable: false
    });

    const invalidJsonResponseParser = new OpenAIMealParser({
      apiKey: "test-key",
      fetch: () => Promise.resolve(new Response("not-json", { status: 200 }))
    });
    await expect(invalidJsonResponseParser.parsePtBrMeal({ chatId: "111", text: "Comi arroz" })).rejects.toMatchObject({
      code: "openai_response_validation_error",
      retryable: false
    });
  });

  it("maps provider rate limits to a stable retryable error code", async () => {
    const parser = new OpenAIMealParser({
      apiKey: "test-key",
      fetch: () => Promise.resolve(new Response("{}", { status: 429 })),
      maxRetries: 0
    });

    await expect(parser.parsePtBrMeal({ chatId: "111", text: "Comi arroz" })).rejects.toMatchObject({
      name: "OpenAIMealParseError",
      code: "openai_rate_limited",
      retryable: true,
      statusCode: 429
    });
  });

  it("maps auth and non-retryable provider HTTP failures to sanitized codes", async () => {
    const authParser = new OpenAIMealParser({
      apiKey: "test-key",
      fetch: () => Promise.resolve(new Response("forbidden", { status: 403 }))
    });
    await expect(authParser.parsePtBrMeal({ chatId: "111", text: "Comi arroz" })).rejects.toMatchObject({
      code: "openai_auth_error",
      retryable: false,
      statusCode: 403
    });

    const badRequestParser = new OpenAIMealParser({
      apiKey: "test-key",
      fetch: () => Promise.resolve(new Response("bad request", { status: 400 }))
    });
    await expect(badRequestParser.parsePtBrMeal({ chatId: "111", text: "Comi arroz" })).rejects.toMatchObject({
      code: "openai_provider_error",
      retryable: false,
      statusCode: 400
    });
  });
});

function parseJsonBody(init: RequestInit | undefined): unknown {
  if (typeof init?.body !== "string") {
    throw new Error("Expected JSON string request body");
  }

  return JSON.parse(init.body) as unknown;
}
