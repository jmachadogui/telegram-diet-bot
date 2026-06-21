import { randomUUID } from "node:crypto";

import type { SqliteDatabase } from "./client.js";

export type MealLogStatus = "clarification_pending" | "completed" | "failed";
export type ClarificationSessionStatus = "open" | "answered" | "expired";

export type MealLogRecord = {
  id: string;
  chatId: string;
  sourceMessageId: string;
  status: MealLogStatus;
  rawInputText: string;
  parsedJson: string;
  totalCalories: number | null;
  breakdownJson: string | null;
  errorCode: string | null;
  errorDetail: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ClarificationSessionRecord = {
  id: string;
  chatId: string;
  mealLogId: string;
  questionText: string;
  status: ClarificationSessionStatus;
  createdAt: string;
};

export type CreateMealLogInput = {
  chatId: string;
  sourceMessageId: string;
  status: MealLogStatus;
  rawInputText: string;
  parsedJson?: unknown;
  totalCalories?: number | null;
  breakdownJson?: unknown;
  errorCode?: string | null;
  errorDetail?: string | null;
  createdAt?: Date;
};

export type UpdateMealLogInput = {
  status: MealLogStatus;
  parsedJson?: unknown;
  totalCalories?: number | null;
  breakdownJson?: unknown;
  errorCode?: string | null;
  errorDetail?: string | null;
  updatedAt?: Date;
};

export type CreateClarificationSessionInput = {
  chatId: string;
  mealLogId: string;
  questionText: string;
  status?: ClarificationSessionStatus;
  createdAt?: Date;
};

type MealLogRow = {
  id: string;
  chat_id: string;
  source_message_id: string;
  status: MealLogStatus;
  raw_input_text: string;
  parsed_json: string;
  total_calories: number | null;
  breakdown_json: string | null;
  error_code: string | null;
  error_detail: string | null;
  created_at: string;
  updated_at: string;
};

type ClarificationSessionRow = {
  id: string;
  chat_id: string;
  meal_log_id: string;
  question_text: string;
  status: ClarificationSessionStatus;
  created_at: string;
};

export class MealLogRepository {
  constructor(private readonly database: SqliteDatabase) {}

  createMealLog(input: CreateMealLogInput): MealLogRecord {
    const createdAt = toTimestamp(input.createdAt);
    const record: MealLogRecord = {
      id: randomUUID(),
      chatId: input.chatId,
      sourceMessageId: input.sourceMessageId,
      status: input.status,
      rawInputText: input.rawInputText,
      parsedJson: serializeJson(input.parsedJson ?? {}),
      totalCalories: input.totalCalories ?? null,
      breakdownJson: input.breakdownJson === undefined ? null : serializeNullableJson(input.breakdownJson),
      errorCode: input.errorCode ?? null,
      errorDetail: input.errorDetail ?? null,
      createdAt,
      updatedAt: createdAt
    };

    this.database
      .prepare(
        `INSERT INTO meal_logs (
          id, chat_id, source_message_id, status, raw_input_text, parsed_json, total_calories,
          breakdown_json, error_code, error_detail, created_at, updated_at
        ) VALUES (
          @id, @chatId, @sourceMessageId, @status, @rawInputText, @parsedJson, @totalCalories,
          @breakdownJson, @errorCode, @errorDetail, @createdAt, @updatedAt
        )`
      )
      .run(record);

    return record;
  }

  updateMealLog(id: string, input: UpdateMealLogInput): MealLogRecord {
    const existing = this.findMealLogById(id);
    if (existing === undefined) {
      throw new Error(`Meal log not found: ${id}`);
    }

    const updated: MealLogRecord = {
      ...existing,
      status: input.status,
      parsedJson: input.parsedJson === undefined ? existing.parsedJson : serializeJson(input.parsedJson),
      totalCalories: input.totalCalories === undefined ? existing.totalCalories : input.totalCalories,
      breakdownJson:
        input.breakdownJson === undefined ? existing.breakdownJson : serializeNullableJson(input.breakdownJson),
      errorCode: input.errorCode === undefined ? existing.errorCode : input.errorCode,
      errorDetail: input.errorDetail === undefined ? existing.errorDetail : input.errorDetail,
      updatedAt: toTimestamp(input.updatedAt)
    };

    this.database
      .prepare(
        `UPDATE meal_logs
        SET status = @status,
            parsed_json = @parsedJson,
            total_calories = @totalCalories,
            breakdown_json = @breakdownJson,
            error_code = @errorCode,
            error_detail = @errorDetail,
            updated_at = @updatedAt
        WHERE id = @id`
      )
      .run(updated);

    return updated;
  }

  findMealLogById(id: string): MealLogRecord | undefined {
    const row = this.database.prepare("SELECT * FROM meal_logs WHERE id = ?").get(id) as MealLogRow | undefined;
    return row === undefined ? undefined : mapMealLogRow(row);
  }

  listMealLogsByChatId(chatId: string): MealLogRecord[] {
    const rows = this.database
      .prepare("SELECT * FROM meal_logs WHERE chat_id = ? ORDER BY created_at, id")
      .all(chatId) as MealLogRow[];

    return rows.map(mapMealLogRow);
  }

  listRecentMealLogs(limit = 20): MealLogRecord[] {
    const boundedLimit = Math.max(1, Math.min(limit, 100));
    const rows = this.database
      .prepare("SELECT * FROM meal_logs ORDER BY created_at DESC, id DESC LIMIT ?")
      .all(boundedLimit) as MealLogRow[];

    return rows.map(mapMealLogRow);
  }

  createClarificationSession(input: CreateClarificationSessionInput): ClarificationSessionRecord {
    const record: ClarificationSessionRecord = {
      id: randomUUID(),
      chatId: input.chatId,
      mealLogId: input.mealLogId,
      questionText: input.questionText,
      status: input.status ?? "open",
      createdAt: toTimestamp(input.createdAt)
    };

    this.database
      .prepare(
        `INSERT INTO clarification_sessions (
          id, chat_id, meal_log_id, question_text, status, created_at
        ) VALUES (
          @id, @chatId, @mealLogId, @questionText, @status, @createdAt
        )`
      )
      .run(record);

    return record;
  }

  updateClarificationSessionStatus(id: string, status: ClarificationSessionStatus): ClarificationSessionRecord {
    this.database.prepare("UPDATE clarification_sessions SET status = ? WHERE id = ?").run(status, id);

    const updated = this.findClarificationSessionById(id);
    if (updated === undefined) {
      throw new Error(`Clarification session not found: ${id}`);
    }

    return updated;
  }

  findClarificationSessionById(id: string): ClarificationSessionRecord | undefined {
    const row = this.database
      .prepare("SELECT * FROM clarification_sessions WHERE id = ?")
      .get(id) as ClarificationSessionRow | undefined;

    return row === undefined ? undefined : mapClarificationSessionRow(row);
  }

  listClarificationSessionsByChatId(chatId: string): ClarificationSessionRecord[] {
    const rows = this.database
      .prepare("SELECT * FROM clarification_sessions WHERE chat_id = ? ORDER BY created_at, id")
      .all(chatId) as ClarificationSessionRow[];

    return rows.map(mapClarificationSessionRow);
  }
}

function mapMealLogRow(row: MealLogRow): MealLogRecord {
  return {
    id: row.id,
    chatId: row.chat_id,
    sourceMessageId: row.source_message_id,
    status: row.status,
    rawInputText: row.raw_input_text,
    parsedJson: row.parsed_json,
    totalCalories: row.total_calories,
    breakdownJson: row.breakdown_json,
    errorCode: row.error_code,
    errorDetail: row.error_detail,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapClarificationSessionRow(row: ClarificationSessionRow): ClarificationSessionRecord {
  return {
    id: row.id,
    chatId: row.chat_id,
    mealLogId: row.meal_log_id,
    questionText: row.question_text,
    status: row.status,
    createdAt: row.created_at
  };
}

function serializeJson(value: unknown): string {
  return JSON.stringify(value);
}

function serializeNullableJson(value: unknown): string | null {
  return value === null ? null : serializeJson(value);
}

function toTimestamp(date: Date | undefined): string {
  return (date ?? new Date()).toISOString();
}
