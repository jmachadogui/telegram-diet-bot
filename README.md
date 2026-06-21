# Telegram Calorie Bot POC

Single-service Node.js + TypeScript backend for a Telegram bot that reads meal messages in PT-BR, estimates calories, stores the interaction in SQLite, and replies asynchronously through Telegram.

## What This Project Does

- Accepts Telegram-style webhook updates at `POST /webhooks/telegram`
- Parses meal descriptions in Brazilian Portuguese with OpenAI
- Looks up calorie estimates through FatSecret
- Persists inbound messages, meal logs, clarifications, and failures in SQLite
- Exposes a demo inspection endpoint at `GET /demo/meal-logs`
- Exposes a health endpoint at `GET /health`

## Requirements

- Node.js 20+
- npm
- A Telegram bot token
- An OpenAI API key
- FatSecret API credentials

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create a `.env` file in the project root:

```env
NODE_ENV=development
HTTP_HOST=0.0.0.0
HTTP_PORT=3000

TELEGRAM_BOT_TOKEN=your-telegram-bot-token
TELEGRAM_WEBHOOK_SECRET=optional-shared-secret

OPENAI_API_KEY=your-openai-api-key

FATSECRET_CLIENT_ID=your-fatsecret-client-id
FATSECRET_CLIENT_SECRET=your-fatsecret-client-secret

SQLITE_FILE_PATH=data/calorie-bot.sqlite
```

3. Start the app in development mode:

```bash
npm run dev
```

4. Check the health endpoint:

```bash
curl http://localhost:3000/health
```

Expected response:

```json
{
  "ok": true
}
```

## How To Populate `.env`

### Required values

- `TELEGRAM_BOT_TOKEN`
  Create a bot with BotFather in Telegram and copy the bot token.

- `OPENAI_API_KEY`
  Use an API key with access to the model you plan to use for meal parsing.

- `FATSECRET_CLIENT_ID`
  Your FatSecret application client ID.

- `FATSECRET_CLIENT_SECRET`
  Your FatSecret application client secret.

### Optional values

- `NODE_ENV`
  Defaults to `development`. Use `test` for automated tests and `production` in deployment.

- `HTTP_HOST`
  Defaults to `0.0.0.0`.

- `HTTP_PORT`
  Defaults to `3000`.

- `SQLITE_FILE_PATH`
  Defaults to `data/calorie-bot.sqlite`.

- `TELEGRAM_WEBHOOK_SECRET`
  Optional shared secret for webhook hardening. Keep it set if your deployment path uses it.

### Example `.env` for local development

```env
NODE_ENV=development
HTTP_HOST=0.0.0.0
HTTP_PORT=3000
TELEGRAM_BOT_TOKEN=123456:replace-me
OPENAI_API_KEY=sk-replace-me
FATSECRET_CLIENT_ID=replace-me
FATSECRET_CLIENT_SECRET=replace-me
SQLITE_FILE_PATH=data/calorie-bot.sqlite
```

## Scripts

- `npm run dev` starts the service with file watching
- `npm run build` compiles TypeScript into `dist/`
- `npm run start` runs the built server
- `npm run lint` runs ESLint
- `npm run test` runs the test suite
- `npm run test:coverage` runs tests with coverage
- `npm run verify` runs lint + build + coverage

## Testing The Main Flow

There are two useful ways to test the main flow.

### 1. Recommended: automated end-to-end verification

This is the safest way to validate the full webhook flow without needing live third-party services.

Run:

```bash
npm test
```

Or run the full verification gate:

```bash
npm run verify
```

Key coverage already includes:

- health route behavior
- Telegram webhook validation
- OpenAI parsing behavior
- FatSecret normalization behavior
- end-to-end webhook orchestration
- demo inspection endpoint behavior

If you want to run only the end-to-end flow test:

```bash
npx vitest run tests/e2e/webhook-flow.test.ts
```

### 2. Manual local webhook smoke test

This is useful when you want to exercise the running server directly.

1. Start the app:

```bash
npm run dev
```

2. Send a Telegram-shaped update to the local webhook:

```bash
curl -X POST http://localhost:3000/webhooks/telegram \
  -H 'content-type: application/json' \
  -d '{
    "update_id": 9001,
    "message": {
      "message_id": 10,
      "date": 1735689600,
      "text": "No almoco comi arroz, feijao e peito de frango",
      "chat": {
        "id": 111,
        "type": "private"
      },
      "from": {
        "id": 222,
        "is_bot": false,
        "first_name": "Demo"
      }
    }
  }'
```

3. Inspect the persisted result:

```bash
curl http://localhost:3000/demo/meal-logs
```

Notes:

- A real manual run will try to send a Telegram reply using `TELEGRAM_BOT_TOKEN`.
- If you use a fake token, the webhook may be accepted but downstream reply delivery can fail.
- For a fully real manual flow, use a valid bot token and a reachable Telegram chat.

## Real Telegram Testing

If you want Telegram itself to call your webhook:

1. Deploy the service or expose it with an HTTPS tunnel.
2. Set Telegram’s webhook to your public `POST /webhooks/telegram` URL.
3. Send a PT-BR meal message to the bot in Telegram.
4. Check:
   - the bot reply in Telegram
   - the local or deployed logs
   - `GET /demo/meal-logs`

## Main Endpoints

- `GET /health`
- `POST /webhooks/telegram`
- `GET /demo/meal-logs`

## Project Structure

```text
src/
  application/   # message orchestration and reply building
  config/        # environment loading
  integrations/  # telegram, openai, fatsecret
  observability/ # structured logging
  persistence/   # sqlite access and repositories
  server/        # fastify app and routes
tests/           # unit, integration, and e2e coverage
```

## Current Scope

This repository is intentionally limited to the POC described in `.compozy/tasks/telegram-calorie-bot-poc/`.

Important constraints:

- PT-BR only
- one clarification turn maximum
- FatSecret is the only nutrition provider
- SQLite is the only persistence layer
- single backend service, no queues or worker split

## Known Issues

- FatSecret search can return poor matches for PT-BR food names even when the integration itself is working correctly.
- In a live webhook trace on June 20, 2026, the message `hoje eu comi de café da manhã, dois cachorros quentes e um copo de cerveja` was parsed correctly, but FatSecret matched `cachorro quente` to `Quench Gum` and `cerveja` to `Cerveza Atletica`, producing an unrealistic `100` calorie estimate.
- This means a completed lookup does not necessarily imply a semantically correct food match. Manual log inspection is still important for demo scenarios that depend on FatSecret search quality.
