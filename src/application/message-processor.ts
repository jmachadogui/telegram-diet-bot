import { toApplicationError } from "./errors.js";
import { buildClarificationReply, buildConfirmationReply, buildErrorReply } from "./reply-builder.js";
import type { MealEstimate, MealParser, NutritionClient, ParsedMeal } from "./types.js";
import type { TelegramMessageUpdate, TelegramSendMessageInput, TelegramSendMessageResult } from "../integrations/telegram/types.js";
import { noopStructuredLogger } from "../observability/logger.js";
import type { ServiceLogFields, StructuredLogger } from "../observability/logger.js";
import type { MealLogRecord, MealLogRepository } from "../persistence/sqlite/meal-log-repository.js";
import type { MessageRepository, TelegramMessageKind, TelegramMessageRecord } from "../persistence/sqlite/message-repository.js";

export type TelegramReplyClient = {
  sendMessage(input: TelegramSendMessageInput): Promise<TelegramSendMessageResult>;
};

export type MessageProcessorDependencies = {
  messageRepository: MessageRepository;
  mealLogRepository: MealLogRepository;
  mealParser: MealParser;
  nutritionClient: NutritionClient;
  telegramClient: TelegramReplyClient;
  logger?: StructuredLogger;
};

export type MessageProcessingResult =
  | {
      status: "duplicate";
      inboundMessage: TelegramMessageRecord;
    }
  | {
      status: "completed";
      inboundMessage: TelegramMessageRecord;
      mealLog: MealLogRecord;
    }
  | {
      status: "clarification_pending";
      inboundMessage: TelegramMessageRecord;
      mealLog: MealLogRecord;
    }
  | {
      status: "failed";
      inboundMessage?: TelegramMessageRecord;
      mealLog?: MealLogRecord;
      errorCode: string;
    };

export class MessageProcessor {
  constructor(private readonly deps: MessageProcessorDependencies) {}

  async handleTelegramUpdate(update: TelegramMessageUpdate): Promise<MessageProcessingResult> {
    const startedAt = Date.now();
    const logger = this.deps.logger ?? noopStructuredLogger;
    let inboundMessage: TelegramMessageRecord;

    try {
      const inbound = this.deps.messageRepository.storeInboundMessage({
        telegramUpdateId: update.updateId,
        chatId: update.chatId,
        userId: update.userId,
        messageText: update.text,
        messageKind: "meal"
      });
      inboundMessage = inbound.record;

      if (inbound.wasDuplicate) {
        return {
          status: "duplicate",
          inboundMessage
        };
      }
    } catch (error) {
      const appError = toApplicationError(error);
      await this.trySendErrorReply(update, appError, startedAt);
      logger.error(
        "processing_failed",
        buildLogFields(update, startedAt, {
          stage: "persistence",
          errorCode: appError.code
        })
      );
      return {
        status: "failed",
        errorCode: appError.code
      };
    }

    let mealLog: MealLogRecord | undefined;

    try {
      const parsedMeal = await this.deps.mealParser.parsePtBrMeal({
        text: update.text,
        chatId: update.chatId
      });
      logger.info(
        "parse_completed",
        buildLogFields(update, startedAt, {
          stage: "parse"
        })
      );

      if (parsedMeal.needsClarification) {
        mealLog = this.createClarificationMealLog(update, inboundMessage, parsedMeal);
        logger.info(
          "meal_saved",
          buildLogFields(update, startedAt, {
            mealLogId: mealLog.id,
            stage: "clarification_pending"
          })
        );
        const question = buildClarificationReply(parsedMeal);
        this.deps.mealLogRepository.createClarificationSession({
          chatId: update.chatId,
          mealLogId: mealLog.id,
          questionText: question
        });
        await this.sendAndRecordReply(update, question, "clarification", startedAt, mealLog.id);
        logger.info(
          "clarification_sent",
          buildLogFields(update, startedAt, {
            mealLogId: mealLog.id,
            stage: "clarification"
          })
        );

        return {
          status: "clarification_pending",
          inboundMessage,
          mealLog
        };
      }

      const estimate = await this.deps.nutritionClient.estimateCalories(parsedMeal.items);
      mealLog = this.createCompletedMealLog(update, inboundMessage, parsedMeal, estimate);
      logger.info(
        "meal_saved",
        buildLogFields(update, startedAt, {
          mealLogId: mealLog.id,
          stage: "completed"
        })
      );
      await this.sendAndRecordReply(update, buildConfirmationReply(parsedMeal, estimate), "confirmation", startedAt, mealLog.id);

      return {
        status: "completed",
        inboundMessage,
        mealLog
      };
    } catch (error) {
      const appError = toApplicationError(error);
      const failedMealLog = this.recordFailure(update, inboundMessage, mealLog, appError.code, appError.userReason);
      const failedFields = buildLogFields(update, startedAt, {
        ...(failedMealLog === undefined ? {} : { mealLogId: failedMealLog.id }),
        stage: failureStage(appError.code),
        errorCode: appError.code
      });
      if (appError.code === "nutrition_lookup_failed") {
        logger.warn("nutrition_lookup_failed", failedFields);
      }
      logger.error("processing_failed", failedFields);
      await this.trySendErrorReply(update, appError, startedAt, failedMealLog?.id);

      return {
        status: "failed",
        inboundMessage,
        ...(failedMealLog === undefined ? {} : { mealLog: failedMealLog }),
        errorCode: appError.code
      };
    }
  }

  private createClarificationMealLog(
    update: TelegramMessageUpdate,
    inboundMessage: TelegramMessageRecord,
    parsedMeal: ParsedMeal
  ): MealLogRecord {
    return this.deps.mealLogRepository.createMealLog({
      chatId: update.chatId,
      sourceMessageId: inboundMessage.id,
      status: "clarification_pending",
      rawInputText: update.text,
      parsedJson: parsedMeal
    });
  }

  private createCompletedMealLog(
    update: TelegramMessageUpdate,
    inboundMessage: TelegramMessageRecord,
    parsedMeal: ParsedMeal,
    estimate: MealEstimate
  ): MealLogRecord {
    return this.deps.mealLogRepository.createMealLog({
      chatId: update.chatId,
      sourceMessageId: inboundMessage.id,
      status: "completed",
      rawInputText: update.text,
      parsedJson: parsedMeal,
      totalCalories: Math.round(estimate.totalCalories),
      breakdownJson: estimate
    });
  }

  private recordFailure(
    update: TelegramMessageUpdate,
    inboundMessage: TelegramMessageRecord,
    mealLog: MealLogRecord | undefined,
    errorCode: string,
    errorDetail: string
  ): MealLogRecord | undefined {
    try {
      if (mealLog !== undefined) {
        return this.deps.mealLogRepository.updateMealLog(mealLog.id, {
          status: "failed",
          errorCode,
          errorDetail
        });
      }

      return this.deps.mealLogRepository.createMealLog({
        chatId: update.chatId,
        sourceMessageId: inboundMessage.id,
        status: "failed",
        rawInputText: update.text,
        parsedJson: {},
        errorCode,
        errorDetail
      });
    } catch {
      return undefined;
    }
  }

  private async sendAndRecordReply(
    update: TelegramMessageUpdate,
    text: string,
    kind: TelegramMessageKind,
    startedAt: number,
    mealLogId: string
  ): Promise<void> {
    await this.deps.telegramClient.sendMessage({
      chatId: update.chatId,
      text
    });
    this.deps.messageRepository.storeOutboundMessage({
      chatId: update.chatId,
      userId: update.userId,
      messageText: text,
      messageKind: kind
    });
    (this.deps.logger ?? noopStructuredLogger).info(
      "telegram_reply_sent",
      buildLogFields(update, startedAt, {
        mealLogId,
        stage: kind
      })
    );
  }

  private async trySendErrorReply(
    update: TelegramMessageUpdate,
    error: ReturnType<typeof toApplicationError>,
    startedAt: number,
    mealLogId?: string
  ): Promise<void> {
    const text = buildErrorReply(error);

    try {
      await this.deps.telegramClient.sendMessage({
        chatId: update.chatId,
        text
      });
      this.deps.messageRepository.storeOutboundMessage({
        chatId: update.chatId,
        userId: update.userId,
        messageText: text,
        messageKind: "error"
      });
      (this.deps.logger ?? noopStructuredLogger).info(
        "telegram_reply_sent",
        buildLogFields(update, startedAt, {
          ...(mealLogId === undefined ? {} : { mealLogId }),
          stage: "error",
          errorCode: error.code
        })
      );
    } catch {
      // The original failure has already been normalized and, when possible, persisted.
    }
  }
}

function buildLogFields(
  update: TelegramMessageUpdate,
  startedAt: number,
  fields: Omit<ServiceLogFields, "chatId" | "telegramUpdateId" | "durationMs"> = {}
): ServiceLogFields {
  return {
    chatId: update.chatId,
    telegramUpdateId: update.updateId,
    ...fields,
    durationMs: Date.now() - startedAt
  };
}

function failureStage(errorCode: string): string {
  if (errorCode === "meal_parse_failed") {
    return "parse";
  }

  if (errorCode === "nutrition_lookup_failed") {
    return "nutrition_lookup";
  }

  if (errorCode === "telegram_reply_failed") {
    return "telegram_reply";
  }

  return "processing";
}
