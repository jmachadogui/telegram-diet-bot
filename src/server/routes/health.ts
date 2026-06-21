import type { FastifyInstance } from "fastify";

import type { AppConfig } from "../../config/env.js";

export type HealthPayload = {
  ok: true;
  status: "ready";
  service: "telegram-calorie-bot";
  dependencies: {
    sqlite: DependencyStatus;
    telegram: DependencyStatus;
    openai: DependencyStatus;
    fatSecret: DependencyStatus;
  };
};

type DependencyStatus = "configured" | "missing";

export function createHealthPayload(config: AppConfig): HealthPayload {
  return {
    ok: true,
    status: "ready",
    service: "telegram-calorie-bot",
    dependencies: {
      sqlite: hasValue(config.sqlite.filePath) ? "configured" : "missing",
      telegram: hasValue(config.telegram.botToken) ? "configured" : "missing",
      openai: hasValue(config.openai.apiKey) ? "configured" : "missing",
      fatSecret:
        hasValue(config.fatSecret.clientId) && hasValue(config.fatSecret.clientSecret) ? "configured" : "missing"
    }
  };
}

export function registerHealthRoute(server: FastifyInstance, config: AppConfig): void {
  server.get("/health", () => createHealthPayload(config));
}

function hasValue(value: string): boolean {
  return value.trim().length > 0;
}
