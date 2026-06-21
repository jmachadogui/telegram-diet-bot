import dotenv from "dotenv";

export type RuntimeEnvironment = "development" | "test" | "production";

export type AppConfig = {
  runtime: {
    nodeEnv: RuntimeEnvironment;
  };
  http: {
    host: string;
    port: number;
  };
  telegram: {
    botToken: string;
    webhookSecret?: string;
  };
  openai: {
    apiKey: string;
  };
  fatSecret: {
    clientId: string;
    clientSecret: string;
  };
  sqlite: {
    filePath: string;
  };
};

export type LoadConfigOptions = {
  env?: NodeJS.ProcessEnv;
  strict?: boolean;
};

const REQUIRED_ENV_KEYS = [
  "TELEGRAM_BOT_TOKEN",
  "OPENAI_API_KEY",
  "FATSECRET_CLIENT_ID",
  "FATSECRET_CLIENT_SECRET"
] as const;

const DEFAULT_HTTP_HOST = "0.0.0.0";
const DEFAULT_HTTP_PORT = 3000;
const DEFAULT_SQLITE_FILE_PATH = "data/calorie-bot.sqlite";

export function loadConfig(options: LoadConfigOptions = {}): AppConfig {
  const env = options.env ?? process.env;
  const strict = options.strict ?? true;

  if (strict) {
    const missingKeys = REQUIRED_ENV_KEYS.filter((key) => !hasValue(env[key]));
    if (missingKeys.length > 0) {
      throw new Error(`Missing required environment variables: ${missingKeys.join(", ")}`);
    }
  }

  const telegramConfig: AppConfig["telegram"] = {
    botToken: readOptional(env.TELEGRAM_BOT_TOKEN)
  };
  const telegramWebhookSecret = readOptional(env.TELEGRAM_WEBHOOK_SECRET);
  if (telegramWebhookSecret !== "") {
    telegramConfig.webhookSecret = telegramWebhookSecret;
  }

  return {
    runtime: {
      nodeEnv: parseNodeEnv(env.NODE_ENV)
    },
    http: {
      host: readOptional(env.HTTP_HOST, DEFAULT_HTTP_HOST),
      port: parsePort(env.HTTP_PORT ?? env.PORT, DEFAULT_HTTP_PORT)
    },
    telegram: telegramConfig,
    openai: {
      apiKey: readOptional(env.OPENAI_API_KEY)
    },
    fatSecret: {
      clientId: readOptional(env.FATSECRET_CLIENT_ID),
      clientSecret: readOptional(env.FATSECRET_CLIENT_SECRET)
    },
    sqlite: {
      filePath: readOptional(env.SQLITE_FILE_PATH, DEFAULT_SQLITE_FILE_PATH)
    }
  };
}

export function loadConfigFromProcess(): AppConfig {
  dotenv.config();
  return loadConfig();
}

function hasValue(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function readOptional(value: string | undefined, fallback = ""): string {
  return hasValue(value) ? value.trim() : fallback;
}

function parseNodeEnv(value: string | undefined): RuntimeEnvironment {
  if (value === "production" || value === "test") {
    return value;
  }

  return "development";
}

function parsePort(value: string | undefined, fallback: number): number {
  if (!hasValue(value)) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65_535) {
    throw new Error("HTTP_PORT must be an integer between 0 and 65535");
  }

  return parsed;
}
