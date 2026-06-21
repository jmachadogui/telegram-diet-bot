import type { FastifyInstance } from "fastify";

import type { MealLogRecord, MealLogRepository } from "../../../persistence/sqlite/meal-log-repository.js";

export type DemoMealLogsDependencies = {
  mealLogRepository: MealLogRepository;
};

export type DemoMealLogItem = {
  id: string;
  chatId: string;
  status: MealLogRecord["status"];
  rawInputText: string;
  parsedMeal: unknown;
  totalCalories: number | null;
  nutritionEstimate: unknown;
  error: {
    code: string;
    detail: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
};

export type DemoMealLogsResponse = {
  mealLogs: DemoMealLogItem[];
};

export function registerDemoMealLogsRoute(server: FastifyInstance, deps: DemoMealLogsDependencies): void {
  server.get("/demo/meal-logs", () => {
    return formatDemoMealLogs(deps.mealLogRepository.listRecentMealLogs());
  });
}

export function formatDemoMealLogs(records: MealLogRecord[]): DemoMealLogsResponse {
  return {
    mealLogs: records.map((record) => ({
      id: record.id,
      chatId: record.chatId,
      status: record.status,
      rawInputText: record.rawInputText,
      parsedMeal: parseJson(record.parsedJson),
      totalCalories: record.totalCalories,
      nutritionEstimate: parseNullableJson(record.breakdownJson),
      error:
        record.errorCode === null
          ? null
          : {
              code: record.errorCode,
              detail: record.errorDetail
            },
      createdAt: record.createdAt,
      updatedAt: record.updatedAt
    }))
  };
}

function parseNullableJson(value: string | null): unknown {
  return value === null ? null : parseJson(value);
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}
