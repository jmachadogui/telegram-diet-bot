import { describe, expect, it } from "vitest";

import { loadConfig } from "../../src/config/env.js";
import { createHealthPayload } from "../../src/server/routes/health.js";
import { validTestConfig } from "../fixtures/config.js";

describe("createHealthPayload", () => {
  it("returns the expected readiness payload shape", () => {
    expect(createHealthPayload(validTestConfig())).toEqual({
      ok: true,
      status: "ready",
      service: "telegram-calorie-bot",
      dependencies: {
        sqlite: "configured",
        telegram: "configured",
        openai: "configured",
        fatSecret: "configured"
      }
    });
  });

  it("marks dependencies missing when a non-strict bootstrap config is incomplete", () => {
    const config = loadConfig({
      strict: false,
      env: {
        NODE_ENV: "test",
        TELEGRAM_BOT_TOKEN: "",
        OPENAI_API_KEY: "",
        FATSECRET_CLIENT_ID: "",
        FATSECRET_CLIENT_SECRET: "",
        SQLITE_FILE_PATH: ""
      }
    });

    expect(createHealthPayload(config).dependencies).toEqual({
      sqlite: "configured",
      telegram: "missing",
      openai: "missing",
      fatSecret: "missing"
    });
  });
});
