import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";

import { TelegramClient, TelegramTransportError } from "../../src/integrations/telegram/client.js";
import { validateTelegramMessageUpdate } from "../../src/integrations/telegram/types.js";
import { closeSqliteDatabase, openSqliteDatabase } from "../../src/persistence/sqlite/client.js";
import { MealLogRepository } from "../../src/persistence/sqlite/meal-log-repository.js";
import { MessageRepository } from "../../src/persistence/sqlite/message-repository.js";
import { buildServer } from "../../src/server/app.js";
import { validTestConfig } from "../fixtures/config.js";
import type { TelegramReplyClient } from "../../src/application/message-processor.js";
import type { MealParser, NutritionClient, ParsedMeal } from "../../src/application/types.js";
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

describe("Telegram webhook validation", () => {
  it("normalizes a valid text message update", () => {
    expect(validateTelegramMessageUpdate(validTelegramUpdate())).toEqual({
      ok: true,
      update: {
        updateId: "9001",
        chatId: "111",
        userId: "222",
        text: "No almoco comi arroz e feijao",
        messageId: "321"
      }
    });
  });

  it("rejects malformed updates that are missing update_id or message text", () => {
    expect(validateTelegramMessageUpdate({ message: { text: "Comi arroz" } })).toEqual({
      ok: false,
      error: "missing_update_id"
    });

    expect(validateTelegramMessageUpdate({ update_id: 123, message: { chat: { id: 1 }, from: { id: 2 } } })).toEqual({
      ok: false,
      error: "missing_message_text"
    });
  });

  it("rejects non-object payloads and incomplete Telegram message metadata", () => {
    expect(validateTelegramMessageUpdate(null)).toEqual({
      ok: false,
      error: "invalid_payload"
    });
    expect(
      validateTelegramMessageUpdate({
        update_id: 123,
        message: { message_id: 1, from: { id: 2 }, text: "Comi arroz" }
      })
    ).toEqual({
      ok: false,
      error: "missing_message_text"
    });
    expect(
      validateTelegramMessageUpdate({
        update_id: 123,
        message: { chat: { id: 1 }, message_id: 2, text: "Comi arroz" }
      })
    ).toEqual({
      ok: false,
      error: "missing_message_text"
    });
    expect(
      validateTelegramMessageUpdate({
        update_id: 123,
        message: { chat: { id: 1 }, from: { id: 2 }, text: "Comi arroz" }
      })
    ).toEqual({
      ok: false,
      error: "missing_message_text"
    });
  });
});

describe("Telegram webhook route", () => {
  it("accepts a valid update, returns 200 OK, and stores inbound metadata", async () => {
    const repository = await buildWebhookServer();

    const response = await getServer().inject({
      method: "POST",
      url: "/webhooks/telegram",
      payload: validTelegramUpdate()
    });

    expect(response.statusCode).toBe(200);
    expect(parseResponsePayload(response)).toEqual({ ok: true, duplicate: false });
    expect(repository.findByTelegramUpdateId("9001")).toMatchObject({
      telegramUpdateId: "9001",
      chatId: "111",
      userId: "222",
      messageText: "No almoco comi arroz e feijao",
      direction: "inbound"
    });
  });

  it("does not create duplicate inbound records when Telegram replays an update", async () => {
    const repository = await buildWebhookServer();

    const first = await getServer().inject({
      method: "POST",
      url: "/webhooks/telegram",
      payload: validTelegramUpdate()
    });
    const replay = await getServer().inject({
      method: "POST",
      url: "/webhooks/telegram",
      payload: validTelegramUpdate()
    });

    expect(parseResponsePayload(first)).toEqual({ ok: true, duplicate: false });
    expect(parseResponsePayload(replay)).toEqual({ ok: true, duplicate: true });
    expect(repository.countByTelegramUpdateId("9001")).toBe(1);
  });

  it("rejects invalid webhook payloads with 400 Bad Request", async () => {
    await buildWebhookServer();

    const response = await getServer().inject({
      method: "POST",
      url: "/webhooks/telegram",
      payload: { update_id: 9002, message: { chat: { id: 111 }, from: { id: 222 } } }
    });

    expect(response.statusCode).toBe(400);
    expect(parseResponsePayload(response)).toEqual({ ok: false, error: "missing_message_text" });
  });

  it("returns local acceptance before downstream processing completes by default", async () => {
    const context = await buildAsyncWebhookServer();

    const response = await getServer().inject({
      method: "POST",
      url: "/webhooks/telegram",
      payload: validTelegramUpdate()
    });

    expect(response.statusCode).toBe(200);
    expect(parseResponsePayload(response)).toEqual({ ok: true });
    expect(context.repository.findByTelegramUpdateId("9001")).toMatchObject({
      direction: "inbound"
    });

    context.resolveParsedMeal({
      needsClarification: false,
      items: [{ name: "arroz", quantity: 1, unit: "porcao" }]
    });
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  });
});

describe("Telegram outbound client", () => {
  it("maps transient HTTP failures to retryable Telegram transport errors", async () => {
    const fetchStub: typeof fetch = () => Promise.resolve(new Response("{}", { status: 503 }));
    const client = new TelegramClient({
      botToken: "test-token",
      fetch: fetchStub,
      maxRetries: 0
    });

    await expect(client.sendMessage({ chatId: "111", text: "Oi" })).rejects.toMatchObject({
      name: "TelegramTransportError",
      code: "telegram_http_error",
      retryable: true,
      statusCode: 503
    });
  });

  it("retries transient sends according to policy and returns the Telegram message id", async () => {
    let calls = 0;
    const fetchStub: typeof fetch = () => {
      calls += 1;
      if (calls === 1) {
        return Promise.resolve(new Response("{}", { status: 503 }));
      }

      return Promise.resolve(
        Response.json({
          ok: true,
          result: {
            message_id: 444
          }
        })
      );
    };
    const client = new TelegramClient({
      botToken: "test-token",
      fetch: fetchStub,
      maxRetries: 1
    });

    await expect(client.sendMessage({ chatId: "111", text: "Oi" })).resolves.toEqual({
      messageId: "444"
    });
    expect(calls).toBe(2);
  });

  it("normalizes Bot API rejections without exposing provider payload details", async () => {
    const fetchStub: typeof fetch = () =>
      Promise.resolve(
        Response.json({
          ok: false,
          description: "chat not found with internal provider detail"
        })
      );
    const client = new TelegramClient({
      botToken: "test-token",
      fetch: fetchStub
    });

    await expect(client.sendMessage({ chatId: "111", text: "Oi" })).rejects.toEqual(
      new TelegramTransportError("Telegram API rejected the message", "telegram_api_error", false)
    );
  });
});

async function buildWebhookServer(): Promise<MessageRepository> {
  tempDirectory = mkdtempSync(join(tmpdir(), "telegram-calorie-webhook-"));
  database = openSqliteDatabase({ filePath: join(tempDirectory, "test.sqlite") });
  const repository = new MessageRepository(database);
  const mealLogRepository = new MealLogRepository(database);
  const mealParser: MealParser = {
    parsePtBrMeal: () => Promise.resolve({
      needsClarification: false,
      items: [{ name: "arroz", quantity: 1, unit: "porcao" }]
    })
  };
  const nutritionClient: NutritionClient = {
    estimateCalories: () => Promise.resolve({
      totalCalories: 300,
      items: [],
      missingItems: [],
      hasCompleteBreakdown: false
    })
  };
  const telegramClient: TelegramReplyClient = {
    sendMessage: () => Promise.resolve({ messageId: "telegram-test-message" })
  };
  server = await buildServer(validTestConfig(), {
    messageRepository: repository,
    mealLogRepository,
    mealParser,
    nutritionClient,
    telegramClient,
    awaitTelegramProcessing: true
  });

  return repository;
}

async function buildAsyncWebhookServer(): Promise<{
  repository: MessageRepository;
  resolveParsedMeal: (meal: ParsedMeal) => void;
}> {
  tempDirectory = mkdtempSync(join(tmpdir(), "telegram-calorie-webhook-"));
  database = openSqliteDatabase({ filePath: join(tempDirectory, "test.sqlite") });
  const repository = new MessageRepository(database);
  const mealLogRepository = new MealLogRepository(database);
  let resolveParsedMeal: (meal: ParsedMeal) => void = () => {};
  const parserGate = new Promise<ParsedMeal>((resolve) => {
    resolveParsedMeal = resolve;
  });
  const mealParser: MealParser = {
    parsePtBrMeal: () => parserGate
  };
  const nutritionClient: NutritionClient = {
    estimateCalories: () => Promise.resolve({
      totalCalories: 300,
      items: [],
      missingItems: [],
      hasCompleteBreakdown: false
    })
  };
  const telegramClient: TelegramReplyClient = {
    sendMessage: () => Promise.resolve({ messageId: "telegram-test-message" })
  };
  server = await buildServer(validTestConfig(), {
    messageRepository: repository,
    mealLogRepository,
    mealParser,
    nutritionClient,
    telegramClient
  });

  return {
    repository,
    resolveParsedMeal
  };
}

function getServer(): FastifyInstance {
  if (server === undefined) {
    throw new Error("Test server was not initialized");
  }

  return server;
}

function parseResponsePayload(response: { payload: string }): unknown {
  return JSON.parse(response.payload) as unknown;
}

function validTelegramUpdate(): unknown {
  return {
    update_id: 9001,
    message: {
      message_id: 321,
      from: {
        id: 222
      },
      chat: {
        id: 111
      },
      text: "No almoco comi arroz e feijao"
    }
  };
}
