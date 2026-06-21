import type { TelegramSendMessageInput, TelegramSendMessageResult } from "./types.js";

export type TelegramTransportErrorCode = "telegram_http_error" | "telegram_api_error" | "telegram_network_error";

export class TelegramTransportError extends Error {
  constructor(
    message: string,
    public readonly code: TelegramTransportErrorCode,
    public readonly retryable: boolean,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "TelegramTransportError";
  }
}

export type TelegramClientOptions = {
  botToken: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  maxRetries?: number;
};

type TelegramApiResponse = {
  ok: boolean;
  result?: {
    message_id?: number | string;
  };
};

export class TelegramClient {
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;
  private readonly maxRetries: number;

  constructor(private readonly options: TelegramClientOptions) {
    if (options.botToken.trim().length === 0) {
      throw new Error("Telegram bot token is required");
    }

    this.baseUrl = options.baseUrl ?? "https://api.telegram.org";
    this.fetch = options.fetch ?? globalThis.fetch;
    this.maxRetries = options.maxRetries ?? 1;
  }

  async sendMessage(input: TelegramSendMessageInput): Promise<TelegramSendMessageResult> {
    let lastError: TelegramTransportError | undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        return await this.sendMessageOnce(input);
      } catch (error) {
        if (!(error instanceof TelegramTransportError)) {
          throw error;
        }

        lastError = error;
        if (!error.retryable || attempt === this.maxRetries) {
          throw error;
        }
      }
    }

    throw lastError ?? new TelegramTransportError("Telegram send failed", "telegram_network_error", true);
  }

  private async sendMessageOnce(input: TelegramSendMessageInput): Promise<TelegramSendMessageResult> {
    let response: Response;

    try {
      response = await this.fetch(this.sendMessageUrl(), {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          chat_id: input.chatId,
          text: input.text,
          parse_mode: input.parseMode
        })
      });
    } catch {
      throw new TelegramTransportError("Telegram network request failed", "telegram_network_error", true);
    }

    if (!response.ok) {
      throw new TelegramTransportError(
        "Telegram HTTP request failed",
        "telegram_http_error",
        isRetryableStatus(response.status),
        response.status
      );
    }

    const payload = (await response.json()) as TelegramApiResponse;
    if (!payload.ok || payload.result?.message_id === undefined) {
      throw new TelegramTransportError("Telegram API rejected the message", "telegram_api_error", false);
    }

    return {
      messageId: String(payload.result.message_id)
    };
  }

  private sendMessageUrl(): string {
    return `${this.baseUrl}/bot${this.options.botToken}/sendMessage`;
  }
}

function isRetryableStatus(statusCode: number): boolean {
  return statusCode === 408 || statusCode === 429 || statusCode >= 500;
}
