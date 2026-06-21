export const directEstimateMealText = "No almoco comi arroz, feijao e peito de frango";
export const ambiguousMealText = "Comi pizza";

export function directEstimateTelegramUpdate(): unknown {
  return telegramMessageUpdate({
    updateId: 9001,
    messageId: 321,
    chatId: 111,
    userId: 222,
    text: directEstimateMealText
  });
}

export function ambiguousTelegramUpdate(): unknown {
  return telegramMessageUpdate({
    updateId: 9002,
    messageId: 322,
    chatId: 111,
    userId: 222,
    text: ambiguousMealText
  });
}

function telegramMessageUpdate(input: {
  updateId: number;
  messageId: number;
  chatId: number;
  userId: number;
  text: string;
}): unknown {
  return {
    update_id: input.updateId,
    message: {
      message_id: input.messageId,
      from: {
        id: input.userId
      },
      chat: {
        id: input.chatId
      },
      text: input.text
    }
  };
}
