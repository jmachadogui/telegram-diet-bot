import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";

import { buildServer, startServer } from "../src/server/app.js";
import { validTestConfig } from "./fixtures/config.js";

let server: FastifyInstance | undefined;

afterEach(async () => {
  if (server !== undefined) {
    await server.close();
    server = undefined;
  }
});

describe("health endpoint", () => {
  it("returns 200 OK and the minimal readiness payload after server bootstrap", async () => {
    server = await buildServer(validTestConfig());

    const response = await server.inject({
      method: "GET",
      url: "/health"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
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

  it("starts with a valid test configuration and exposes registered routes", async () => {
    server = await startServer(
      validTestConfig({
        HTTP_HOST: "127.0.0.1",
        HTTP_PORT: "0"
      })
    );

    const response = await server.inject({
      method: "GET",
      url: "/health"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      ok: true,
      status: "ready"
    });
  });
});
