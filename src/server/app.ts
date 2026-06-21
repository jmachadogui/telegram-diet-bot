import fastify from "fastify";
import type { FastifyInstance } from "fastify";

import { MessageProcessor } from "../application/message-processor.js";
import type { AppConfig } from "../config/env.js";
import { FatSecretClient } from "../integrations/fatsecret/client.js";
import { OpenAIMealParser } from "../integrations/openai/client.js";
import { TelegramClient } from "../integrations/telegram/client.js";
import { createStructuredLogger, noopStructuredLogger } from "../observability/logger.js";
import { openSqliteDatabase } from "../persistence/sqlite/client.js";
import { MealLogRepository } from "../persistence/sqlite/meal-log-repository.js";
import { MessageRepository } from "../persistence/sqlite/message-repository.js";
import { registerDemoMealLogsRoute } from "./routes/demo/meal-logs.js";
import { registerHealthRoute } from "./routes/health.js";
import { registerTelegramWebhookRoute } from "./routes/webhooks/telegram.js";
import type { MealParser, NutritionClient } from "../application/types.js";
import type { TelegramReplyClient } from "../application/message-processor.js";
import type { StructuredLogger } from "../observability/logger.js";

export type BuildServerOptions = {
  messageRepository?: MessageRepository;
  mealLogRepository?: MealLogRepository;
  mealParser?: MealParser;
  nutritionClient?: NutritionClient;
  telegramClient?: TelegramReplyClient;
  messageProcessor?: MessageProcessor;
  awaitTelegramProcessing?: boolean;
  logger?: StructuredLogger;
};

export async function buildServer(config: AppConfig, options: BuildServerOptions = {}): Promise<FastifyInstance> {
  const server = fastify({
    logger: config.runtime.nodeEnv !== "test"
  });

  let messageRepository = options.messageRepository;
  let mealLogRepository = options.mealLogRepository;
  if (messageRepository === undefined) {
    const database = openSqliteDatabase({ filePath: config.sqlite.filePath });
    server.addHook("onClose", () => {
      database.close();
    });
    messageRepository = new MessageRepository(database);
    mealLogRepository = new MealLogRepository(database);
  }

  if (mealLogRepository === undefined) {
    throw new Error("MealLogRepository is required when MessageRepository is provided");
  }

  const logger = options.logger ?? (config.runtime.nodeEnv === "test" ? noopStructuredLogger : createStructuredLogger(server.log));
  const messageProcessor =
    options.messageProcessor ??
    new MessageProcessor({
      messageRepository,
      mealLogRepository,
      mealParser:
        options.mealParser ??
        new OpenAIMealParser({
          apiKey: config.openai.apiKey
        }),
      nutritionClient:
        options.nutritionClient ??
        new FatSecretClient({
          clientId: config.fatSecret.clientId,
          clientSecret: config.fatSecret.clientSecret
        }),
      telegramClient:
        options.telegramClient ??
        new TelegramClient({
          botToken: config.telegram.botToken
        }),
      logger
    });

  registerHealthRoute(server, config);
  registerDemoMealLogsRoute(server, {
    mealLogRepository
  });
  registerTelegramWebhookRoute(server, {
    messageProcessor,
    awaitProcessing: options.awaitTelegramProcessing,
    logger
  });

  return server;
}

export async function startServer(config: AppConfig): Promise<FastifyInstance> {
  const server = await buildServer(config);
  await server.listen({
    host: config.http.host,
    port: config.http.port
  });

  return server;
}
