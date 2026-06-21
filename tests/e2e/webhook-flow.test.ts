import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";

import { FatSecretNutritionError } from "../../src/integrations/fatsecret/errors.js";
import { buildLogRecord } from "../../src/observability/logger.js";
import { closeSqliteDatabase, openSqliteDatabase } from "../../src/persistence/sqlite/client.js";
import { MealLogRepository } from "../../src/persistence/sqlite/meal-log-repository.js";
import { MessageRepository } from "../../src/persistence/sqlite/message-repository.js";
import { buildServer } from "../../src/server/app.js";
import { validTestConfig } from "../fixtures/config.js";
import {
  clarificationParsedMeal,
  directEstimateMealEstimate,
  directEstimateParsedMeal
} from "../fixtures/provider-responses.js";
import {
  ambiguousTelegramUpdate,
  directEstimateMealText,
  directEstimateTelegramUpdate
} from "../fixtures/telegram-updates.js";
import type { TelegramReplyClient } from "../../src/application/message-processor.js";
import type { MealEstimate, MealParser, NutritionClient, ParsedMeal } from "../../src/application/types.js";
import type { TelegramSendMessageInput } from "../../src/integrations/telegram/types.js";
import type { ServiceLogRecord, StructuredLogger } from "../../src/observability/logger.js";
import type { SqliteDatabase } from "../../src/persistence/sqlite/client.js";

let database: SqliteDatabase | undefined;
let tempDirectory: string | undefined;
let server: FastifyInstance | undefined;

afterEach(async () => {
  if (server !== undefined) {
    await server.close();
    server = undefined;
  }

  if (database !== undefined) {
    closeSqliteDatabase(database);
    database = undefined;
  }

  if (tempDirectory !== undefined) {
    rmSync(tempDirectory, { recursive: true, force: true });
    tempDirectory = undefined;
  }
});

describe("webhook orchestration flow", () => {
  it("accepts a valid meal update, persists a completed meal log, and records an outbound confirmation", async () => {
    const context = await buildWebhookContext({
      parsedMeal: directEstimateParsedMeal,
      estimate: directEstimateMealEstimate
    });

    const response = await context.server.inject({
      method: "POST",
      url: "/webhooks/telegram",
      payload: directEstimateTelegramUpdate()
    });

    expect(response.statusCode).toBe(200);
    expect(parseResponsePayload(response)).toEqual({ ok: true, duplicate: false });
    expect(context.mealLogRepository.listMealLogsByChatId("111")).toMatchObject([
      {
        status: "completed",
        rawInputText: directEstimateMealText,
        totalCalories: 690
      }
    ]);
    expect(context.messageRepository.listByChatId("111").filter((message) => message.messageKind === "confirmation")).toHaveLength(1);
    expect(context.sentMessages[0]?.text).toContain("Estimativa: 690 kcal.");
    expect(context.logRecords.map((record) => record.event)).toEqual([
      "webhook_received",
      "parse_completed",
      "meal_saved",
      "telegram_reply_sent"
    ]);
    const mealSavedLog = findLogRecord(context.logRecords, "meal_saved");
    expect(mealSavedLog).toMatchObject({
      event: "meal_saved",
      chatId: "111",
      telegramUpdateId: "9001",
      stage: "completed"
    });
    expect(typeof mealSavedLog?.durationMs).toBe("number");
  });

  it("accepts an ambiguous meal update and persists clarification_pending state with one question", async () => {
    const context = await buildWebhookContext({
      parsedMeal: clarificationParsedMeal
    });

    const response = await context.server.inject({
      method: "POST",
      url: "/webhooks/telegram",
      payload: ambiguousTelegramUpdate()
    });

    expect(response.statusCode).toBe(200);
    expect(context.mealLogRepository.listMealLogsByChatId("111")).toMatchObject([
      {
        status: "clarification_pending",
        totalCalories: null
      }
    ]);
    expect(context.mealLogRepository.listClarificationSessionsByChatId("111")).toMatchObject([
      {
        questionText: "Foi um pedaco pequeno, medio ou grande?",
        status: "open"
      }
    ]);
    expect(context.sentMessages).toEqual([
      {
        chatId: "111",
        text: "Foi um pedaco pequeno, medio ou grande?"
      }
    ]);
    expect(context.logRecords.map((record) => record.event)).toEqual([
      "webhook_received",
      "parse_completed",
      "meal_saved",
      "telegram_reply_sent",
      "clarification_sent"
    ]);
    const clarificationLog = findLogRecord(context.logRecords, "clarification_sent");
    expect(clarificationLog).toMatchObject({
      event: "clarification_sent",
      chatId: "111",
      telegramUpdateId: "9002",
      stage: "clarification"
    });
    expect(typeof clarificationLog?.mealLogId).toBe("string");
  });

  it("accepts a webhook when downstream nutrition lookup fails, persists failure state, and emits sanitized logs", async () => {
    const context = await buildWebhookContext({
      parsedMeal: directEstimateParsedMeal,
      nutritionError: new FatSecretNutritionError("raw fatsecret provider detail", "fatsecret_provider_error", true)
    });

    const response = await context.server.inject({
      method: "POST",
      url: "/webhooks/telegram",
      payload: directEstimateTelegramUpdate()
    });

    expect(response.statusCode).toBe(200);
    expect(parseResponsePayload(response)).toEqual({ ok: true, duplicate: false });
    expect(context.mealLogRepository.listMealLogsByChatId("111")).toMatchObject([
      {
        status: "failed",
        errorCode: "nutrition_lookup_failed",
        errorDetail: "falha ao consultar as calorias"
      }
    ]);
    expect(context.messageRepository.listByChatId("111").filter((message) => message.messageKind === "error")).toHaveLength(1);
    expect(context.sentMessages[0]?.text).toContain("falha ao consultar as calorias");
    expect(context.sentMessages[0]?.text).not.toContain("raw fatsecret provider detail");
    const nutritionFailureLog = findLogRecord(context.logRecords, "nutrition_lookup_failed");
    const processingFailureLog = findLogRecord(context.logRecords, "processing_failed");
    expect(nutritionFailureLog).toMatchObject({
      event: "nutrition_lookup_failed",
      chatId: "111",
      telegramUpdateId: "9001",
      stage: "nutrition_lookup",
      errorCode: "nutrition_lookup_failed"
    });
    expect(processingFailureLog).toMatchObject({
      event: "processing_failed",
      chatId: "111",
      telegramUpdateId: "9001",
      stage: "nutrition_lookup",
      errorCode: "nutrition_lookup_failed"
    });
    expect(typeof nutritionFailureLog?.mealLogId).toBe("string");
    expect(typeof processingFailureLog?.mealLogId).toBe("string");
  });
});

type WebhookContext = {
  server: FastifyInstance;
  messageRepository: MessageRepository;
  mealLogRepository: MealLogRepository;
  sentMessages: TelegramSendMessageInput[];
  logRecords: ServiceLogRecord[];
};

type BuildWebhookContextOptions = {
  parsedMeal?: ParsedMeal;
  estimate?: MealEstimate;
  parseError?: Error;
  nutritionError?: Error;
};

async function buildWebhookContext(options: BuildWebhookContextOptions): Promise<WebhookContext> {
  tempDirectory = mkdtempSync(join(tmpdir(), "webhook-flow-"));
  database = openSqliteDatabase({ filePath: join(tempDirectory, "test.sqlite") });
  const messageRepository = new MessageRepository(database);
  const mealLogRepository = new MealLogRepository(database);
  const sentMessages: TelegramSendMessageInput[] = [];
  const logRecords: ServiceLogRecord[] = [];
  const logger: StructuredLogger = {
    info: (event, fields) => {
      logRecords.push(buildLogRecord(event, fields));
    },
    warn: (event, fields) => {
      logRecords.push(buildLogRecord(event, fields));
    },
    error: (event, fields) => {
      logRecords.push(buildLogRecord(event, fields));
    }
  };
  const mealParser: MealParser = {
    parsePtBrMeal: vi.fn(() => {
      if (options.parseError !== undefined) {
        return Promise.reject(options.parseError);
      }

      return Promise.resolve(
        options.parsedMeal ?? {
          needsClarification: false,
          items: [{ name: "arroz", quantity: 1, unit: "porcao" }]
        }
      );
    })
  };
  const nutritionClient: NutritionClient = {
    estimateCalories: vi.fn(() => {
      if (options.nutritionError !== undefined) {
        return Promise.reject(options.nutritionError);
      }

      return Promise.resolve(
        options.estimate ?? {
          totalCalories: 300,
          items: [],
          missingItems: [],
          hasCompleteBreakdown: false
        }
      );
    })
  };
  const telegramClient: TelegramReplyClient = {
    sendMessage: vi.fn((input: TelegramSendMessageInput) => {
      sentMessages.push(input);
      return Promise.resolve({ messageId: `telegram-${sentMessages.length}` });
    })
  };

  server = await buildServer(validTestConfig(), {
    messageRepository,
    mealLogRepository,
    mealParser,
    nutritionClient,
    telegramClient,
    awaitTelegramProcessing: true,
    logger
  });

  return {
    server,
    messageRepository,
    mealLogRepository,
    sentMessages,
    logRecords
  };
}

function parseResponsePayload(response: { payload: string }): unknown {
  return JSON.parse(response.payload) as unknown;
}

function findLogRecord(records: ServiceLogRecord[], event: ServiceLogRecord["event"]): ServiceLogRecord | undefined {
  return records.find((record) => record.event === event);
}
