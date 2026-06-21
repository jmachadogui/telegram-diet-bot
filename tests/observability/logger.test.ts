import { describe, expect, it, vi } from "vitest";

import { buildLogRecord, createStructuredLogger, serviceLogEvents } from "../../src/observability/logger.js";
import type { ServiceLogFields, ServiceLogRecord, StructuredLogTarget } from "../../src/observability/logger.js";

describe("structured logger", () => {
  it("emits every required service event name", () => {
    expect(serviceLogEvents).toEqual([
      "webhook_received",
      "parse_completed",
      "clarification_sent",
      "nutrition_lookup_failed",
      "meal_saved",
      "telegram_reply_sent",
      "processing_failed"
    ]);
  });

  it("keeps applicable metadata fields and drops undefined values", () => {
    expect(
      buildLogRecord("processing_failed", {
        chatId: "111",
        telegramUpdateId: "9001",
        mealLogId: "meal-1",
        stage: "nutrition_lookup",
        errorCode: "nutrition_lookup_failed",
        durationMs: 12
      })
    ).toEqual({
      event: "processing_failed",
      chatId: "111",
      telegramUpdateId: "9001",
      mealLogId: "meal-1",
      stage: "nutrition_lookup",
      errorCode: "nutrition_lookup_failed",
      durationMs: 12
    });
    expect(buildLogRecord("parse_completed", { chatId: undefined } as ServiceLogFields)).toEqual({
      event: "parse_completed"
    });
  });

  it("writes structured records through the requested log level", () => {
    const records: ServiceLogRecord[] = [];
    const info = vi.fn((record: ServiceLogRecord) => {
      records.push(record);
    });
    const warn = vi.fn((record: ServiceLogRecord) => {
      records.push(record);
    });
    const error = vi.fn((record: ServiceLogRecord) => {
      records.push(record);
    });
    const target: StructuredLogTarget = {
      info,
      warn,
      error
    };
    const logger = createStructuredLogger(target);

    logger.info("parse_completed", {
      chatId: "111",
      telegramUpdateId: "9001",
      stage: "parse",
      durationMs: 4
    });
    logger.warn("nutrition_lookup_failed", {
      chatId: "111",
      telegramUpdateId: "9001",
      errorCode: "nutrition_lookup_failed",
      stage: "nutrition_lookup"
    });
    logger.error("processing_failed", {
      chatId: "111",
      telegramUpdateId: "9001",
      errorCode: "nutrition_lookup_failed",
      stage: "nutrition_lookup"
    });

    expect(info).toHaveBeenCalledWith(records[0], "parse_completed");
    expect(warn).toHaveBeenCalledWith(records[1], "nutrition_lookup_failed");
    expect(error).toHaveBeenCalledWith(records[2], "processing_failed");
    expect(records.map((record) => record.event)).toEqual([
      "parse_completed",
      "nutrition_lookup_failed",
      "processing_failed"
    ]);
  });
});
