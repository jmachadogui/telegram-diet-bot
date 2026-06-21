import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { closeSqliteDatabase, openSqliteDatabase } from "../../src/persistence/sqlite/client.js";
import { MealLogRepository } from "../../src/persistence/sqlite/meal-log-repository.js";
import { MessageRepository } from "../../src/persistence/sqlite/message-repository.js";
import type { SqliteDatabase } from "../../src/persistence/sqlite/client.js";

let database: SqliteDatabase | undefined;
let tempDirectory: string | undefined;

afterEach(() => {
  if (database !== undefined) {
    closeSqliteDatabase(database);
    database = undefined;
  }

  if (tempDirectory !== undefined) {
    rmSync(tempDirectory, { recursive: true, force: true });
    tempDirectory = undefined;
  }
});

describe("SQLite persistence", () => {
  it("creates the expected persistence tables in a temporary database file", () => {
    database = openTemporaryDatabase();

    const rows = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>;

    expect(rows.map((row) => row.name)).toEqual([
      "clarification_sessions",
      "meal_logs",
      "telegram_messages"
    ]);
  });

  it("stores inbound messages idempotently by Telegram update id and stores outbound replies", () => {
    database = openTemporaryDatabase();
    const repository = new MessageRepository(database);

    const first = repository.storeInboundMessage({
      telegramUpdateId: "1001",
      chatId: "2002",
      userId: "3003",
      messageText: "Comi arroz e feijao"
    });
    const replay = repository.storeInboundMessage({
      telegramUpdateId: "1001",
      chatId: "2002",
      userId: "3003",
      messageText: "Comi arroz e feijao"
    });
    const outbound = repository.storeOutboundMessage({
      chatId: "2002",
      userId: "3003",
      messageText: "Estimativa: 450 kcal",
      messageKind: "confirmation"
    });

    expect(first.wasDuplicate).toBe(false);
    expect(replay.wasDuplicate).toBe(true);
    expect(replay.record.id).toBe(first.record.id);
    expect(repository.countByTelegramUpdateId("1001")).toBe(1);
    expect(outbound.direction).toBe("outbound");
    expect(outbound.telegramUpdateId).toBeNull();
  });

  it("persists meal-log status changes and clarification session state", () => {
    database = openTemporaryDatabase();
    const messageRepository = new MessageRepository(database);
    const mealLogRepository = new MealLogRepository(database);

    const inbound = messageRepository.storeInboundMessage({
      telegramUpdateId: "1002",
      chatId: "2002",
      userId: "3003",
      messageText: "Comi pizza"
    });
    const mealLog = mealLogRepository.createMealLog({
      chatId: "2002",
      sourceMessageId: inbound.record.id,
      status: "clarification_pending",
      rawInputText: "Comi pizza",
      parsedJson: { item: "pizza" }
    });
    const clarification = mealLogRepository.createClarificationSession({
      chatId: "2002",
      mealLogId: mealLog.id,
      questionText: "Quantos pedacos?"
    });
    const completed = mealLogRepository.updateMealLog(mealLog.id, {
      status: "completed",
      totalCalories: 620,
      breakdownJson: [{ item: "pizza", calories: 620 }]
    });
    const failed = mealLogRepository.updateMealLog(mealLog.id, {
      status: "failed",
      errorCode: "telegram_send_failed",
      errorDetail: "Telegram HTTP request failed"
    });
    const answered = mealLogRepository.updateClarificationSessionStatus(clarification.id, "answered");

    expect(mealLog.status).toBe("clarification_pending");
    expect(completed).toMatchObject({
      status: "completed",
      totalCalories: 620,
      errorCode: null
    });
    expect(failed).toMatchObject({
      status: "failed",
      totalCalories: 620,
      errorCode: "telegram_send_failed"
    });
    expect(answered.status).toBe("answered");
  });

  it("preserves nullable meal fields and rejects missing aggregate records", () => {
    database = openTemporaryDatabase();
    const messageRepository = new MessageRepository(database);
    const mealLogRepository = new MealLogRepository(database);

    const inbound = messageRepository.storeInboundMessage({
      telegramUpdateId: "1003",
      chatId: "2002",
      userId: "3003",
      messageText: "Comi torrada"
    });
    const mealLog = mealLogRepository.createMealLog({
      chatId: "2002",
      sourceMessageId: inbound.record.id,
      status: "completed",
      rawInputText: "Comi torrada",
      parsedJson: { item: "torrada" },
      breakdownJson: [{ item: "torrada", calories: 120 }]
    });
    const clearedBreakdown = mealLogRepository.updateMealLog(mealLog.id, {
      status: "completed",
      parsedJson: { item: "torrada", unit: "unidade" },
      totalCalories: null,
      breakdownJson: null,
      errorCode: null,
      errorDetail: null
    });

    expect(clearedBreakdown).toMatchObject({
      totalCalories: null,
      breakdownJson: null,
      errorCode: null,
      errorDetail: null
    });
    expect(mealLogRepository.findMealLogById("missing-meal-log")).toBeUndefined();
    expect(mealLogRepository.findClarificationSessionById("missing-session")).toBeUndefined();
    expect(() => mealLogRepository.updateMealLog("missing-meal-log", { status: "failed" })).toThrow(
      "Meal log not found: missing-meal-log"
    );
    expect(() => mealLogRepository.updateClarificationSessionStatus("missing-session", "expired")).toThrow(
      "Clarification session not found: missing-session"
    );
  });
});

function openTemporaryDatabase(): SqliteDatabase {
  tempDirectory = mkdtempSync(join(tmpdir(), "telegram-calorie-bot-"));
  return openSqliteDatabase({ filePath: join(tempDirectory, "test.sqlite") });
}
