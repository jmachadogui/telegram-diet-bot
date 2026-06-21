import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MessageProcessor } from "../../src/application/message-processor.js";
import { FatSecretNutritionError } from "../../src/integrations/fatsecret/errors.js";
import { OpenAIMealParseError } from "../../src/integrations/openai/errors.js";
import { TelegramTransportError } from "../../src/integrations/telegram/client.js";
import { closeSqliteDatabase, openSqliteDatabase } from "../../src/persistence/sqlite/client.js";
import { MealLogRepository } from "../../src/persistence/sqlite/meal-log-repository.js";
import { MessageRepository } from "../../src/persistence/sqlite/message-repository.js";
import type { MessageProcessorDependencies, TelegramReplyClient } from "../../src/application/message-processor.js";
import type { MealEstimate, MealParser, NutritionClient, ParsedMeal } from "../../src/application/types.js";
import type { TelegramMessageUpdate, TelegramSendMessageInput } from "../../src/integrations/telegram/types.js";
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

describe("MessageProcessor", () => {
  it("stores a completed meal log and sends a concise PT-BR confirmation for direct estimates", async () => {
    const context = buildProcessorContext({
      parsedMeal: directParsedMeal(),
      estimate: completeEstimate()
    });

    const result = await context.processor.handleTelegramUpdate(validUpdate());

    expect(result.status).toBe("completed");
    expect(context.mealLogRepository.listMealLogsByChatId("111")).toMatchObject([
      {
        status: "completed",
        rawInputText: "No almoco comi arroz e feijao",
        totalCalories: 520,
        errorCode: null
      }
    ]);
    expect(context.sendMessageMock).toHaveBeenCalledOnce();
    expect(context.sentMessages[0]?.text).toContain("Estimativa: 520 kcal.");
    expect(context.sentMessages[0]?.text).toContain("Considerei:");
    const outboundMessages = context.messageRepository.listByChatId("111").filter((message) => message.direction === "outbound");
    expect(outboundMessages).toHaveLength(1);
    expect(outboundMessages[0]?.messageKind).toBe("confirmation");
    expect(outboundMessages[0]?.messageText).toContain("Valor aproximado.");
  });

  it("stores a clarification session and sends exactly one focused follow-up question", async () => {
    const context = buildProcessorContext({
      parsedMeal: {
        needsClarification: true,
        clarificationQuestion: "Quantos pedacos de pizza voce comeu?",
        items: [{ name: "pizza", quantity: 1, unit: "porcao" }]
      },
      estimate: completeEstimate()
    });

    const result = await context.processor.handleTelegramUpdate({
      ...validUpdate(),
      text: "Comi pizza"
    });

    expect(result.status).toBe("clarification_pending");
    expect(context.estimateCaloriesMock).not.toHaveBeenCalled();
    expect(context.mealLogRepository.listMealLogsByChatId("111")).toMatchObject([
      {
        status: "clarification_pending",
        totalCalories: null
      }
    ]);
    expect(context.mealLogRepository.listClarificationSessionsByChatId("111")).toMatchObject([
      {
        questionText: "Quantos pedacos de pizza voce comeu?",
        status: "open"
      }
    ]);
    expect(context.sentMessages).toEqual([
      {
        chatId: "111",
        text: "Quantos pedacos de pizza voce comeu?"
      }
    ]);
  });

  it("ignores repeated Telegram update ids without duplicating persistence or outbound replies", async () => {
    const context = buildProcessorContext({
      parsedMeal: directParsedMeal(),
      estimate: completeEstimate()
    });

    const first = await context.processor.handleTelegramUpdate(validUpdate());
    const replay = await context.processor.handleTelegramUpdate(validUpdate());

    expect(first.status).toBe("completed");
    expect(replay.status).toBe("duplicate");
    expect(context.parseMealMock).toHaveBeenCalledOnce();
    expect(context.sendMessageMock).toHaveBeenCalledOnce();
    expect(context.messageRepository.countByTelegramUpdateId("9001")).toBe(1);
    expect(context.mealLogRepository.listMealLogsByChatId("111")).toHaveLength(1);
  });

  it("keeps the direct-estimate path when the nutrition estimate contains missing provider matches", async () => {
    const context = buildProcessorContext({
      parsedMeal: {
        needsClarification: false,
        items: [{ name: "hamburguer", quantity: 1, unit: "unidade" }]
      },
      estimate: {
        totalCalories: 380,
        items: [],
        missingItems: [{ inputName: "hamburguer", normalizedQuery: "hamburguer", reason: "no_match" }],
        hasCompleteBreakdown: false
      }
    });

    const result = await context.processor.handleTelegramUpdate({
      ...validUpdate(),
      text: "Comi um hamburguer"
    });

    expect(result.status).toBe("completed");
    expect(context.mealLogRepository.listMealLogsByChatId("111")[0]).toMatchObject({
      status: "completed",
      totalCalories: 380
    });
    expect(context.sentMessages[0]?.text).toContain("Sem detalhe completo para: hamburguer.");
  });

  it("stores parse failures and sends sanitized PT-BR error replies", async () => {
    const context = buildProcessorContext({
      parseError: new OpenAIMealParseError(
        "provider payload included private details",
        "openai_response_validation_error",
        false
      ),
      estimate: completeEstimate()
    });

    const result = await context.processor.handleTelegramUpdate(validUpdate());

    expect(result.status).toBe("failed");
    expect(context.mealLogRepository.listMealLogsByChatId("111")).toMatchObject([
      {
        status: "failed",
        errorCode: "meal_parse_failed",
        errorDetail: "falha ao interpretar a mensagem"
      }
    ]);
    expect(context.sentMessages[0]?.text).toBe(
      "Nao consegui estimar agora: falha ao interpretar a mensagem. Tente reenviar com os alimentos e quantidades principais."
    );
    expect(context.sentMessages[0]?.text).not.toContain("private details");
  });

  it("stores nutrition failures and sends sanitized PT-BR error replies", async () => {
    const context = buildProcessorContext({
      parsedMeal: directParsedMeal(),
      nutritionError: new FatSecretNutritionError("upstream token leaked detail", "fatsecret_provider_error", true)
    });

    const result = await context.processor.handleTelegramUpdate(validUpdate());

    expect(result.status).toBe("failed");
    expect(context.mealLogRepository.listMealLogsByChatId("111")).toMatchObject([
      {
        status: "failed",
        errorCode: "nutrition_lookup_failed",
        errorDetail: "falha ao consultar as calorias"
      }
    ]);
    expect(context.sentMessages[0]?.text).toContain("falha ao consultar as calorias");
    expect(context.sentMessages[0]?.text).not.toContain("upstream token");
  });

  it("marks an already-created meal log as failed when Telegram transport rejects the reply", async () => {
    const context = buildProcessorContext({
      parsedMeal: directParsedMeal(),
      estimate: completeEstimate(),
      sendError: new TelegramTransportError("telegram provider detail", "telegram_http_error", true, 503)
    });

    const result = await context.processor.handleTelegramUpdate(validUpdate());

    expect(result.status).toBe("failed");
    expect(context.mealLogRepository.listMealLogsByChatId("111")).toMatchObject([
      {
        status: "failed",
        totalCalories: 520,
        errorCode: "telegram_reply_failed",
        errorDetail: "falha ao enviar a resposta"
      }
    ]);
    expect(context.messageRepository.listByChatId("111").filter((message) => message.direction === "outbound")).toHaveLength(0);
  });
});

type ProcessorContext = {
  processor: MessageProcessor;
  messageRepository: MessageRepository;
  mealLogRepository: MealLogRepository;
  mealParser: MealParser;
  nutritionClient: NutritionClient;
  telegramClient: TelegramReplyClient;
  parseMealMock: ReturnType<typeof vi.fn>;
  estimateCaloriesMock: ReturnType<typeof vi.fn>;
  sendMessageMock: ReturnType<typeof vi.fn>;
  sentMessages: TelegramSendMessageInput[];
};

type BuildProcessorContextOptions = {
  parsedMeal?: ParsedMeal;
  estimate?: MealEstimate;
  parseError?: Error;
  nutritionError?: Error;
  sendError?: Error;
};

function buildProcessorContext(options: BuildProcessorContextOptions): ProcessorContext {
  database = openTemporaryDatabase();
  const messageRepository = new MessageRepository(database);
  const mealLogRepository = new MealLogRepository(database);
  const sentMessages: TelegramSendMessageInput[] = [];
  const parseMealMock = vi.fn(() => {
    if (options.parseError !== undefined) {
      return Promise.reject(options.parseError);
    }

    return Promise.resolve(options.parsedMeal ?? directParsedMeal());
  });
  const mealParser: MealParser = {
    parsePtBrMeal: parseMealMock
  };
  const estimateCaloriesMock = vi.fn(() => {
    if (options.nutritionError !== undefined) {
      return Promise.reject(options.nutritionError);
    }

    return Promise.resolve(options.estimate ?? completeEstimate());
  });
  const nutritionClient: NutritionClient = {
    estimateCalories: estimateCaloriesMock
  };
  const sendMessageMock = vi.fn((input: TelegramSendMessageInput) => {
    if (options.sendError !== undefined) {
      return Promise.reject(options.sendError);
    }

    sentMessages.push(input);
    return Promise.resolve({ messageId: `telegram-${sentMessages.length}` });
  });
  const telegramClient: TelegramReplyClient = {
    sendMessage: sendMessageMock
  };
  const deps: MessageProcessorDependencies = {
    messageRepository,
    mealLogRepository,
    mealParser,
    nutritionClient,
    telegramClient
  };

  return {
    processor: new MessageProcessor(deps),
    messageRepository,
    mealLogRepository,
    mealParser,
    nutritionClient,
    telegramClient,
    parseMealMock,
    estimateCaloriesMock,
    sendMessageMock,
    sentMessages
  };
}

function openTemporaryDatabase(): SqliteDatabase {
  tempDirectory = mkdtempSync(join(tmpdir(), "message-processor-"));
  return openSqliteDatabase({ filePath: join(tempDirectory, "test.sqlite") });
}

function validUpdate(): TelegramMessageUpdate {
  return {
    updateId: "9001",
    chatId: "111",
    userId: "222",
    text: "No almoco comi arroz e feijao",
    messageId: "321"
  };
}

function directParsedMeal(): ParsedMeal {
  return {
    needsClarification: false,
    items: [
      { name: "arroz", quantity: 1, unit: "porcao" },
      { name: "feijao", quantity: 1, unit: "concha" }
    ]
  };
}

function completeEstimate(): MealEstimate {
  return {
    totalCalories: 520,
    items: [
      {
        inputName: "arroz",
        matchedName: "Arroz branco cozido",
        quantity: 1,
        unit: "porcao",
        calories: 300,
        providerFoodId: "fatsecret-arroz"
      },
      {
        inputName: "feijao",
        matchedName: "Feijao carioca",
        quantity: 1,
        unit: "concha",
        calories: 220,
        providerFoodId: "fatsecret-feijao"
      }
    ],
    missingItems: [],
    hasCompleteBreakdown: true
  };
}
