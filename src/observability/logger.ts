export const serviceLogEvents = [
  "webhook_received",
  "parse_completed",
  "clarification_sent",
  "nutrition_lookup_failed",
  "meal_saved",
  "telegram_reply_sent",
  "processing_failed"
] as const;

export type ServiceLogEvent = (typeof serviceLogEvents)[number];

export type ServiceLogFields = {
  chatId?: string;
  telegramUpdateId?: string;
  mealLogId?: string;
  stage?: string;
  errorCode?: string;
  durationMs?: number;
};

export type ServiceLogRecord = ServiceLogFields & {
  event: ServiceLogEvent;
};

export type StructuredLogger = {
  info(event: ServiceLogEvent, fields?: ServiceLogFields): void;
  warn(event: ServiceLogEvent, fields?: ServiceLogFields): void;
  error(event: ServiceLogEvent, fields?: ServiceLogFields): void;
};

export type StructuredLogTarget = {
  info(record: ServiceLogRecord, message?: string): void;
  warn(record: ServiceLogRecord, message?: string): void;
  error(record: ServiceLogRecord, message?: string): void;
};

export const noopStructuredLogger: StructuredLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined
};

export function createStructuredLogger(target: StructuredLogTarget): StructuredLogger {
  return {
    info: (event, fields) => {
      target.info(buildLogRecord(event, fields), event);
    },
    warn: (event, fields) => {
      target.warn(buildLogRecord(event, fields), event);
    },
    error: (event, fields) => {
      target.error(buildLogRecord(event, fields), event);
    }
  };
}

export function buildLogRecord(event: ServiceLogEvent, fields: ServiceLogFields = {}): ServiceLogRecord {
  const record: ServiceLogRecord = { event };

  if (fields.chatId !== undefined) {
    record.chatId = fields.chatId;
  }
  if (fields.telegramUpdateId !== undefined) {
    record.telegramUpdateId = fields.telegramUpdateId;
  }
  if (fields.mealLogId !== undefined) {
    record.mealLogId = fields.mealLogId;
  }
  if (fields.stage !== undefined) {
    record.stage = fields.stage;
  }
  if (fields.errorCode !== undefined) {
    record.errorCode = fields.errorCode;
  }
  if (fields.durationMs !== undefined) {
    record.durationMs = fields.durationMs;
  }

  return record;
}
