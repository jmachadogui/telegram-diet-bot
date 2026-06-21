import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";

import { closeSqliteDatabase, openSqliteDatabase } from "../../src/persistence/sqlite/client.js";
import { MealLogRepository } from "../../src/persistence/sqlite/meal-log-repository.js";
import { MessageRepository } from "../../src/persistence/sqlite/message-repository.js";
import { formatDemoMealLogs } from "../../src/server/routes/demo/meal-logs.js";
import { buildServer } from "../../src/server/app.js";
import { validTestConfig } from "../fixtures/config.js";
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

describe("demo meal logs", () => {
  it("formats recent meal logs in a stable readable structure", () => {
    const repository = openRepository();
    const inbound = new MessageRepository(database!).storeInboundMessage({
      telegramUpdateId: "9001",
      chatId: "111",
      userId: "222",
      messageText: "No almoco comi arroz",
      createdAt: new Date("2026-06-20T10:00:00.000Z")
    }).record;
    const log = repository.createMealLog({
      chatId: "111",
      sourceMessageId: inbound.id,
      status: "completed",
      rawInputText: "No almoco comi arroz",
      parsedJson: {
        needsClarification: false,
        items: [{ name: "arroz", quantity: 1, unit: "porcao" }]
      },
      totalCalories: 250,
      breakdownJson: {
        totalCalories: 250,
        items: [],
        missingItems: [],
        hasCompleteBreakdown: false
      },
      createdAt: new Date("2026-06-20T10:01:00.000Z")
    });

    expect(formatDemoMealLogs([log])).toEqual({
      mealLogs: [
        {
          id: log.id,
          chatId: "111",
          status: "completed",
          rawInputText: "No almoco comi arroz",
          parsedMeal: {
            needsClarification: false,
            items: [{ name: "arroz", quantity: 1, unit: "porcao" }]
          },
          totalCalories: 250,
          nutritionEstimate: {
            totalCalories: 250,
            items: [],
            missingItems: [],
            hasCompleteBreakdown: false
          },
          error: null,
          createdAt: "2026-06-20T10:01:00.000Z",
          updatedAt: "2026-06-20T10:01:00.000Z"
        }
      ]
    });
  });

  it("returns recent completed and clarification-pending records from SQLite", async () => {
    const mealLogRepository = openRepository();
    const messageRepository = new MessageRepository(database!);
    const completedInbound = messageRepository.storeInboundMessage({
      telegramUpdateId: "9001",
      chatId: "111",
      userId: "222",
      messageText: "No almoco comi arroz",
      createdAt: new Date("2026-06-20T10:00:00.000Z")
    }).record;
    const pendingInbound = messageRepository.storeInboundMessage({
      telegramUpdateId: "9002",
      chatId: "111",
      userId: "222",
      messageText: "Comi pizza",
      createdAt: new Date("2026-06-20T10:02:00.000Z")
    }).record;
    mealLogRepository.createMealLog({
      chatId: "111",
      sourceMessageId: completedInbound.id,
      status: "completed",
      rawInputText: "No almoco comi arroz",
      parsedJson: {
        needsClarification: false,
        items: [{ name: "arroz", quantity: 1, unit: "porcao" }]
      },
      totalCalories: 250,
      createdAt: new Date("2026-06-20T10:01:00.000Z")
    });
    mealLogRepository.createMealLog({
      chatId: "111",
      sourceMessageId: pendingInbound.id,
      status: "clarification_pending",
      rawInputText: "Comi pizza",
      parsedJson: {
        needsClarification: true,
        clarificationQuestion: "Foi um pedaco pequeno, medio ou grande?",
        items: [{ name: "pizza", quantity: 1, unit: "pedaco" }]
      },
      createdAt: new Date("2026-06-20T10:03:00.000Z")
    });

    server = await buildServer(validTestConfig(), {
      messageRepository,
      mealLogRepository
    });
    const response = await server.inject({
      method: "GET",
      url: "/demo/meal-logs"
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload)).toMatchObject({
      mealLogs: [
        {
          status: "clarification_pending",
          rawInputText: "Comi pizza",
          totalCalories: null,
          error: null
        },
        {
          status: "completed",
          rawInputText: "No almoco comi arroz",
          totalCalories: 250,
          error: null
        }
      ]
    });
  });
});

function openRepository(): MealLogRepository {
  tempDirectory = mkdtempSync(join(tmpdir(), "demo-meal-logs-"));
  database = openSqliteDatabase({ filePath: join(tempDirectory, "test.sqlite") });
  return new MealLogRepository(database);
}
