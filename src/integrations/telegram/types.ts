export type TelegramMessageUpdate = {
  updateId: string;
  chatId: string;
  userId: string;
  text: string;
  messageId: string;
};

export type TelegramValidationResult =
  | {
      ok: true;
      update: TelegramMessageUpdate;
    }
  | {
      ok: false;
      error: "missing_update_id" | "missing_message_text" | "invalid_payload";
    };

export type TelegramSendMessageInput = {
  chatId: string;
  text: string;
  parseMode?: "HTML" | "MarkdownV2";
};

export type TelegramSendMessageResult = {
  messageId: string;
};

export function validateTelegramMessageUpdate(payload: unknown): TelegramValidationResult {
  if (!isRecord(payload)) {
    return { ok: false, error: "invalid_payload" };
  }

  if (!isTelegramIdentifier(payload.update_id)) {
    return { ok: false, error: "missing_update_id" };
  }

  if (!isRecord(payload.message)) {
    return { ok: false, error: "missing_message_text" };
  }

  const { message } = payload;
  if (!isRecord(message.chat) || !isTelegramIdentifier(message.chat.id)) {
    return { ok: false, error: "missing_message_text" };
  }

  if (!isRecord(message.from) || !isTelegramIdentifier(message.from.id)) {
    return { ok: false, error: "missing_message_text" };
  }

  if (typeof message.text !== "string" || message.text.trim().length === 0) {
    return { ok: false, error: "missing_message_text" };
  }

  if (!isTelegramIdentifier(message.message_id)) {
    return { ok: false, error: "missing_message_text" };
  }

  return {
    ok: true,
    update: {
      updateId: String(payload.update_id),
      chatId: String(message.chat.id),
      userId: String(message.from.id),
      text: message.text.trim(),
      messageId: String(message.message_id)
    }
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTelegramIdentifier(value: unknown): value is number | string {
  return typeof value === "number" || (typeof value === "string" && value.trim().length > 0);
}
