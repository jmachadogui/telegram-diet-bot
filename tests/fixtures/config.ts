import type { AppConfig } from "../../src/config/env.js";
import { loadConfig } from "../../src/config/env.js";

export function validTestEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "test",
    TELEGRAM_BOT_TOKEN: "test-telegram-token",
    OPENAI_API_KEY: "test-openai-key",
    FATSECRET_CLIENT_ID: "test-fatsecret-client-id",
    FATSECRET_CLIENT_SECRET: "test-fatsecret-client-secret",
    ...overrides
  };
}

export function validTestConfig(overrides: NodeJS.ProcessEnv = {}): AppConfig {
  return loadConfig({
    env: validTestEnv({
      SQLITE_FILE_PATH: ":memory:",
      ...overrides
    })
  });
}
