import { randomUUID } from "node:crypto";

import type { SqliteDatabase } from "./client.js";

export type TelegramMessageDirection = "inbound" | "outbound";
export type TelegramMessageKind = "meal" | "clarification" | "confirmation" | "error";

export type TelegramMessageRecord = {
  id: string;
  telegramUpdateId: string | null;
  chatId: string;
  userId: string;
  direction: TelegramMessageDirection;
  messageText: string;
  messageKind: TelegramMessageKind;
  createdAt: string;
};

export type StoreInboundMessageInput = {
  telegramUpdateId: string;
  chatId: string;
  userId: string;
  messageText: string;
  messageKind?: TelegramMessageKind;
  createdAt?: Date;
};

export type StoreOutboundMessageInput = {
  chatId: string;
  userId: string;
  messageText: string;
  messageKind: TelegramMessageKind;
  telegramUpdateId?: string;
  createdAt?: Date;
};

export type StoreMessageResult = {
  record: TelegramMessageRecord;
  wasDuplicate: boolean;
};

type TelegramMessageRow = {
  id: string;
  telegram_update_id: string | null;
  chat_id: string;
  user_id: string;
  direction: TelegramMessageDirection;
  message_text: string;
  message_kind: TelegramMessageKind;
  created_at: string;
};

export class MessageRepository {
  constructor(private readonly database: SqliteDatabase) {}

  storeInboundMessage(input: StoreInboundMessageInput): StoreMessageResult {
    const record: TelegramMessageRecord = {
      id: randomUUID(),
      telegramUpdateId: input.telegramUpdateId,
      chatId: input.chatId,
      userId: input.userId,
      direction: "inbound",
      messageText: input.messageText,
      messageKind: input.messageKind ?? "meal",
      createdAt: toTimestamp(input.createdAt)
    };

    const result = this.database
      .prepare(
        `INSERT OR IGNORE INTO telegram_messages (
          id, telegram_update_id, chat_id, user_id, direction, message_text, message_kind, created_at
        ) VALUES (
          @id, @telegramUpdateId, @chatId, @userId, @direction, @messageText, @messageKind, @createdAt
        )`
      )
      .run(record);

    const persisted = this.findByTelegramUpdateId(input.telegramUpdateId);
    if (persisted === undefined) {
      throw new Error("Inbound Telegram message was not persisted");
    }

    return {
      record: persisted,
      wasDuplicate: result.changes === 0
    };
  }

  storeOutboundMessage(input: StoreOutboundMessageInput): TelegramMessageRecord {
    const record: TelegramMessageRecord = {
      id: randomUUID(),
      telegramUpdateId: input.telegramUpdateId ?? null,
      chatId: input.chatId,
      userId: input.userId,
      direction: "outbound",
      messageText: input.messageText,
      messageKind: input.messageKind,
      createdAt: toTimestamp(input.createdAt)
    };

    this.database
      .prepare(
        `INSERT INTO telegram_messages (
          id, telegram_update_id, chat_id, user_id, direction, message_text, message_kind, created_at
        ) VALUES (
          @id, @telegramUpdateId, @chatId, @userId, @direction, @messageText, @messageKind, @createdAt
        )`
      )
      .run(record);

    return record;
  }

  findByTelegramUpdateId(telegramUpdateId: string): TelegramMessageRecord | undefined {
    const row = this.database
      .prepare("SELECT * FROM telegram_messages WHERE telegram_update_id = ?")
      .get(telegramUpdateId) as TelegramMessageRow | undefined;

    return row === undefined ? undefined : mapTelegramMessageRow(row);
  }

  countByTelegramUpdateId(telegramUpdateId: string): number {
    const row = this.database
      .prepare("SELECT COUNT(*) AS count FROM telegram_messages WHERE telegram_update_id = ?")
      .get(telegramUpdateId) as { count: number };

    return row.count;
  }

  listByChatId(chatId: string): TelegramMessageRecord[] {
    const rows = this.database
      .prepare("SELECT * FROM telegram_messages WHERE chat_id = ? ORDER BY created_at, id")
      .all(chatId) as TelegramMessageRow[];

    return rows.map(mapTelegramMessageRow);
  }
}

function mapTelegramMessageRow(row: TelegramMessageRow): TelegramMessageRecord {
  return {
    id: row.id,
    telegramUpdateId: row.telegram_update_id,
    chatId: row.chat_id,
    userId: row.user_id,
    direction: row.direction,
    messageText: row.message_text,
    messageKind: row.message_kind,
    createdAt: row.created_at
  };
}

function toTimestamp(date: Date | undefined): string {
  return (date ?? new Date()).toISOString();
}
