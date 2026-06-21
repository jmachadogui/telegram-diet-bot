import type { ApplicationError } from "./errors.js";
import type { MealEstimate, ParsedMeal } from "./types.js";

export function buildConfirmationReply(parsedMeal: ParsedMeal, estimate: MealEstimate): string {
  const lines = [
    `Estimativa: ${Math.round(estimate.totalCalories)} kcal.`,
    `Considerei: ${formatParsedItems(parsedMeal)}.`
  ];

  if (estimate.hasCompleteBreakdown && estimate.items.length > 0) {
    lines.push(`Detalhe: ${estimate.items.map((item) => `${item.inputName} ${Math.round(item.calories)} kcal`).join("; ")}.`);
  } else if (estimate.missingItems.length > 0) {
    lines.push(`Sem detalhe completo para: ${estimate.missingItems.map((item) => item.inputName).join(", ")}.`);
  }

  lines.push("Valor aproximado.");

  return lines.join("\n");
}

export function buildClarificationReply(parsedMeal: ParsedMeal): string {
  const question = parsedMeal.clarificationQuestion?.trim();
  if (question !== undefined && question.length > 0) {
    return question;
  }

  return "Pode me dizer a quantidade ou porcao principal?";
}

export function buildErrorReply(error: ApplicationError): string {
  return `Nao consegui estimar agora: ${error.userReason}. Tente reenviar com os alimentos e quantidades principais.`;
}

function formatParsedItems(parsedMeal: ParsedMeal): string {
  if (parsedMeal.items.length === 0) {
    return "a refeicao informada";
  }

  return parsedMeal.items.map((item) => `${formatQuantity(item.quantity)} ${item.unit} de ${item.name}`).join(", ");
}

function formatQuantity(quantity: number): string {
  if (Number.isInteger(quantity)) {
    return String(quantity);
  }

  return quantity.toFixed(1).replace(".", ",");
}

