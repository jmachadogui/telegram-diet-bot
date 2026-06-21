import { describe, expect, it } from "vitest";

import { loadConfig } from "../../src/config/env.js";
import { validTestEnv } from "../fixtures/config.js";

describe("loadConfig", () => {
  it("rejects startup when required environment variables are missing in strict mode", () => {
    expect(() => loadConfig({ env: { NODE_ENV: "test" } })).toThrow(
      "Missing required environment variables: TELEGRAM_BOT_TOKEN, OPENAI_API_KEY, FATSECRET_CLIENT_ID, FATSECRET_CLIENT_SECRET"
    );
  });

  it("applies safe defaults for optional HTTP and SQLite values", () => {
    const config = loadConfig({ env: validTestEnv() });

    expect(config.http).toEqual({
      host: "0.0.0.0",
      port: 3000
    });
    expect(config.sqlite.filePath).toBe("data/calorie-bot.sqlite");
  });

  it("reads integration settings from environment variables without hardcoded secrets", () => {
    const config = loadConfig({
      env: validTestEnv({
        NODE_ENV: "production",
        TELEGRAM_WEBHOOK_SECRET: "telegram-webhook-secret",
        HTTP_PORT: "8080",
        SQLITE_FILE_PATH: "tmp/test.sqlite"
      })
    });

    expect(config).toMatchObject({
      http: {
        port: 8080
      },
      runtime: {
        nodeEnv: "production"
      },
      telegram: {
        botToken: "test-telegram-token",
        webhookSecret: "telegram-webhook-secret"
      },
      openai: {
        apiKey: "test-openai-key"
      },
      fatSecret: {
        clientId: "test-fatsecret-client-id",
        clientSecret: "test-fatsecret-client-secret"
      },
      sqlite: {
        filePath: "tmp/test.sqlite"
      }
    });
  });

  it("rejects invalid HTTP port values", () => {
    expect(() => loadConfig({ env: validTestEnv({ HTTP_PORT: "invalid" }) })).toThrow(
      "HTTP_PORT must be an integer between 0 and 65535"
    );
  });
});
