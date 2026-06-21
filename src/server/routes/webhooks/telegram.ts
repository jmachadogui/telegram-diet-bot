import type { FastifyInstance } from "fastify";

import type { MessageProcessor } from "../../../application/message-processor.js";
import { validateTelegramMessageUpdate } from "../../../integrations/telegram/types.js";
import { noopStructuredLogger } from "../../../observability/logger.js";
import type { StructuredLogger } from "../../../observability/logger.js";

export type TelegramWebhookDependencies = {
  messageProcessor: MessageProcessor;
  awaitProcessing?: boolean | undefined;
  logger?: StructuredLogger;
};

export function registerTelegramWebhookRoute(server: FastifyInstance, deps: TelegramWebhookDependencies): void {
  const logger = deps.logger ?? noopStructuredLogger;

  server.post("/webhooks/telegram", async (request, reply) => {
    const startedAt = Date.now();
    const validation = validateTelegramMessageUpdate(request.body);

    if (!validation.ok) {
      return reply.code(400).send({
        ok: false,
        error: validation.error
      });
    }

    logger.info("webhook_received", {
      chatId: validation.update.chatId,
      telegramUpdateId: validation.update.updateId,
      stage: "webhook",
      durationMs: elapsedSince(startedAt)
    });

    const processing = deps.messageProcessor.handleTelegramUpdate(validation.update);

    if (deps.awaitProcessing === true) {
      const result = await processing;
      return reply.code(200).send({
        ok: true,
        duplicate: result.status === "duplicate"
      });
    }

    void processing.catch((error: unknown) => {
      server.log.error({ error }, "telegram update processing failed");
    });

    return reply.code(200).send({
      ok: true
    });
  });
}

function elapsedSince(startedAt: number): number {
  return Date.now() - startedAt;
}
