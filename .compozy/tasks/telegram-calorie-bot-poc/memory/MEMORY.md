# Workflow Memory

Keep only durable, cross-task context here. Do not duplicate facts that are obvious from the repository, PRD documents, or git history.

## Current State
- Task 01 established the initial TypeScript service skeleton with Fastify HTTP bootstrap, centralized env config, and baseline tests.
- Task 02 established SQLite persistence for Telegram messages, meal logs, clarification sessions, plus Telegram webhook ingress and outbound Bot API transport.
- Task 03 established concrete OpenAI meal parsing and FatSecret calorie estimation boundaries with shared application contracts and typed sanitized integration errors.
- Task 04 established the application message processor for Telegram meal updates, including direct estimates, one-turn clarification, duplicate-update handling, failure persistence, and sanitized PT-BR replies.
- Task 05 established the internal `GET /demo/meal-logs` inspection endpoint, structured lifecycle logging, curated demo fixtures, and E2E verification for direct estimate, clarification, and downstream nutrition failure paths.

## Shared Decisions
- Future HTTP routes should plug into the existing `src/server/app.ts` server factory and keep route modules under `src/server/routes`.
- `npm run verify` is the full gate for this repo: lint, runtime build, and coverage tests.

## Shared Learnings
- Runtime build uses `tsconfig.build.json` and emits only `src` code into `dist`; tests remain source-only and Vitest excludes `dist`.
- Task 04 can consume `MealParser`, `NutritionClient`, `ParsedMeal`, and `MealEstimate` from `src/application/types.ts`; OpenAI/FatSecret failures throw provider-specific typed errors with stable code fields.
- Webhook processing is asynchronous by default; tests and deterministic callers can pass `awaitTelegramProcessing: true` through `buildServer` options.
- Runtime structured logging uses `createStructuredLogger(server.log)` while tests can inject a capture logger through `buildServer` options.

## Open Risks

## Handoffs
