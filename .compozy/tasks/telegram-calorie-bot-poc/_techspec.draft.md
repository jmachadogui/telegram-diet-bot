# Technical Specification

## Executive Summary

This POC will be implemented as a single Node.js and TypeScript backend service that receives Telegram webhooks, parses PT-BR meal messages with an LLM, looks up calories through the FatSecret Platform API, stores the interaction in SQLite, and sends a Telegram reply asynchronously. The codebase is currently greenfield, so the design favors one small deployable service with a thin layered structure over workers, multiple services, or speculative provider abstractions.

The primary technical trade-off is simplicity over extensibility. This approach minimizes setup and demo risk, but it intentionally couples webhook handling, orchestration, persistence, and external integrations in one process. That is acceptable for the PRD’s guided-demo scope and few-day delivery window.

## System Architecture

### Component Overview

- `http/server`
Purpose: expose health and webhook endpoints, validate incoming Telegram requests, and hand updates to the application layer.
Boundary: no business logic beyond request validation and response mapping.

- `application/message-processor`
Purpose: coordinate the full flow from incoming Telegram message to stored meal log and outbound reply.
Boundary: owns orchestration, branching, and error mapping.

- `integrations/openai`
Purpose: transform PT-BR meal text into structured meal candidates and optional clarification prompts.
Boundary: owns prompt construction, schema validation, and provider error normalization.

- `integrations/fatsecret`
Purpose: search foods and calculate calories from the selected nutrition API.
Boundary: owns authentication, query formatting, result normalization, and API error handling.

- `integrations/telegram`
Purpose: parse Telegram update payloads and send outbound PT-BR messages.
Boundary: owns Bot API transport details only.

- `persistence/sqlite`
Purpose: store inbound messages, parsed meal results, outbound replies, and failure records.
Boundary: owns schema access and query helpers.

Data flow:
1. Telegram sends a webhook update to `POST /webhooks/telegram`.
2. The HTTP layer validates the payload and returns success quickly after local acceptance.
3. The message processor extracts the user text and calls OpenAI for structured parsing.
4. If the parse requires clarification, the processor sends one follow-up Telegram message and stores the pending interaction.
5. Otherwise, the processor queries FatSecret for each parsed item, computes totals, stores the result, and sends the PT-BR confirmation message.
6. If any step fails after acceptance, the processor stores the failure and sends a PT-BR error message with sanitized diagnostic detail.

External interactions:
- Telegram Bot API for inbound updates and outbound messages.
- OpenAI API for structured parsing.
- FatSecret Platform API for nutrition lookup.

## Implementation Design

### Core Interfaces

```ts
export type ParsedMeal = {
  needsClarification: boolean;
  clarificationQuestion?: string;
  items: Array<{ name: string; quantity: number; unit: string }>;
};

export interface MessageProcessor {
  handleTelegramUpdate(update: TelegramUpdate): Promise<void>;
}
```

```ts
export interface MealParser {
  parsePtBrMeal(input: { text: string; chatId: string }): Promise<ParsedMeal>;
}
```

```ts
export interface NutritionClient {
  estimateCalories(items: ParsedMeal["items"]): Promise<MealEstimate>;
}
```

Error handling conventions:
- Integration modules throw typed errors with a stable code and sanitized message.
- The application layer maps errors to user-facing PT-BR replies and structured logs.
- Unknown errors become a generic internal failure reply with a short demo-safe hint.

### Data Models

Primary storage entities:

- `telegram_messages`
Fields:
`id` text primary key, `telegram_update_id` text unique, `chat_id` text, `user_id` text, `direction` text (`inbound` or `outbound`), `message_text` text, `message_kind` text (`meal`, `clarification`, `confirmation`, `error`), `created_at` datetime not null.

- `meal_logs`
Fields:
`id` text primary key, `chat_id` text, `source_message_id` text, `status` text (`clarification_pending`, `completed`, `failed`), `raw_input_text` text, `parsed_json` text, `total_calories` integer nullable, `breakdown_json` text nullable, `error_code` text nullable, `error_detail` text nullable, `created_at` datetime not null, `updated_at` datetime not null.

- `clarification_sessions`
Fields:
`id` text primary key, `chat_id` text, `meal_log_id` text, `question_text` text, `status` text (`open`, `answered`, `expired`), `created_at` datetime not null.

Request and response shapes:
- Webhook request: Telegram `Update` JSON payload.
- Success webhook response: `200 OK` with minimal acknowledgment body such as `{ "ok": true }`.
- Internal parse result: structured JSON validated against a fixed schema.
- Outbound confirmation: PT-BR plain text with total calories and optional per-item breakdown.

### API Endpoints

- `POST /webhooks/telegram`
Description: receive Telegram updates.
Request: Telegram webhook payload.
Response:
`200 OK` when accepted for local processing.
`400 Bad Request` when the payload is invalid.

- `GET /health`
Description: liveness and basic readiness check.
Response:
`200 OK` with service status and minimal dependency snapshot.

- `GET /demo/meal-logs`
Description: optional internal-only inspection endpoint for demo verification.
Request: no body.
Response:
`200 OK` with recent stored meal logs.

The demo inspection endpoint is optional but recommended because the PRD wants proof that interactions were persisted.

## Integration Points

- Telegram Bot API
Purpose: receive updates via webhook and send outbound chat messages.
Auth: bot token in environment variables.
Error handling: retry outbound send once on transient HTTP failure; persist failure if retry is exhausted.

- OpenAI API
Purpose: convert PT-BR free text into structured meal data and optional clarification text.
Auth: API key in environment variables.
Error handling: no automatic infinite retry; one bounded retry on transient transport failure, then user-visible error path.

- FatSecret Platform API
Purpose: search foods and retrieve calorie data for parsed items.
Auth: provider credentials in environment variables.
Error handling: normalize empty matches, rate limits, and transport failures into stable application error codes.

## Impact Analysis

| Component | Impact Type | Description and Risk | Required Action |
|-----------|-------------|---------------------|-----------------|
| `src/server` | new | New HTTP entrypoint for health and webhook routes; low risk | Create server bootstrap and route registration |
| `src/application/message-processor` | new | Central orchestration path; medium risk because it couples all flows | Implement and keep branching logic explicit |
| `src/integrations/telegram` | new | New transport client and update mapper; low risk | Add webhook payload parsing and outbound sender |
| `src/integrations/openai` | new | New structured parsing integration; medium risk from schema drift | Validate responses against fixed schema |
| `src/integrations/fatsecret` | new | New provider integration; medium risk from provider mismatch | Add request normalization and result mapping |
| `src/persistence` | new | New SQLite schema and repository helpers; low risk | Create schema, migrations, and small query layer |
| `tests` | new | New automated coverage for orchestrator and key paths; low risk | Add focused unit and one end-to-end flow |

## Testing Approach

### Unit Tests

- Test the message processor’s branching rules:
  clarification required, direct estimate, provider no-match, and failure reply.
- Test PT-BR parse schema validation and malformed LLM output handling.
- Test FatSecret result normalization, especially staple foods and missing breakdown cases.
- Mock Telegram, OpenAI, and FatSecret boundaries.
- Verify that low-confidence direct estimates do not trigger clarification unless the parse explicitly requires it.

### Integration Tests

- Exercise one end-to-end happy path from webhook payload to persisted meal log and outbound confirmation.
- Exercise one clarification-required path with stored pending state.
- Use a temporary SQLite database file per test run.
- Stub external HTTP integrations rather than hitting live services.

## Development Sequencing

### Build Order

1. Create project skeleton, environment configuration, and HTTP server bootstrap - no dependencies.
2. Add SQLite schema and repository helpers - depends on step 1.
3. Implement Telegram webhook route and outbound sender - depends on step 1.
4. Implement OpenAI structured parsing client and schema validation - depends on step 1.
5. Implement FatSecret client and normalization logic - depends on step 1.
6. Implement message processor orchestration for direct estimate flow - depends on steps 2, 3, 4, and 5.
7. Implement clarification flow and pending-session persistence - depends on steps 2, 3, 4, and 6.
8. Implement failure persistence and PT-BR error replies - depends on steps 2, 3, and 6.
9. Add demo inspection endpoint - depends on step 2.
10. Add unit tests and one end-to-end integration test - depends on steps 2 through 8.

### Technical Dependencies

- Telegram bot token and webhook URL.
- OpenAI API credentials.
- FatSecret API credentials and network availability.
- A deployment target reachable by Telegram over HTTPS.

## Monitoring and Observability

- Key metrics:
  webhook requests received, parse success rate, clarification rate, nutrition lookup failure rate, confirmation send success rate, and end-to-end processing latency.
- Structured log events:
  `webhook_received`, `parse_completed`, `clarification_sent`, `nutrition_lookup_failed`, `meal_saved`, `telegram_reply_sent`, `processing_failed`.
- Required log fields:
  `chatId`, `telegramUpdateId`, `mealLogId`, `stage`, `errorCode`, `durationMs`.
- Alerting thresholds for the demo environment can stay manual, but logs should make failures immediately diagnosable.

## Technical Considerations

### Key Decisions

- Decision: use one Node.js and TypeScript service instead of multiple processes.
Rationale: fastest path to a working demo with minimal deployment overhead.
Trade-offs: less isolation and less future scalability.
Alternatives rejected: worker-based architecture and split services.

- Decision: use SQLite for persistence.
Rationale: persistent evidence without external database infrastructure.
Trade-offs: weaker concurrency and future migration cost.
Alternatives rejected: PostgreSQL and in-memory storage.

- Decision: use FatSecret directly instead of a provider-agnostic nutrition abstraction.
Rationale: the POC needs one concrete provider, not a plugin system.
Trade-offs: tighter coupling to provider-specific payloads.
Alternatives rejected: USDA and generalized provider interfaces.

- Decision: send asynchronous Telegram replies after webhook acceptance.
Rationale: better tolerance for slow LLM and nutrition calls.
Trade-offs: in-flight work needs explicit failure handling.
Alternatives rejected: fully synchronous request processing and external worker queues.

### Known Risks

- Risk: PT-BR meal descriptions may not map cleanly to provider food names.
Mitigation: normalize common demo staples before search and keep demo scenarios curated.

- Risk: LLM schema drift could break downstream logic.
Mitigation: enforce strict structured output validation and fail early with logged diagnostics.

- Risk: Telegram webhook delivery may repeat updates.
Mitigation: store and deduplicate by Telegram update ID before processing.

- Risk: Error replies might expose too much internal detail.
Mitigation: restrict user-visible details to sanitized categories and keep raw traces in logs only.

## Architecture Decision Records

- [ADR-001: Guided Demo Path for the Telegram Calorie Bot POC](adrs/adr-001.md) — The POC is optimized for a curated, low-risk internal demo centered on AI meal understanding.
- [ADR-002: Single-Service Node.js POC Architecture](adrs/adr-002.md) — The implementation stays in one TypeScript backend service to minimize setup and deployment complexity.
- [ADR-003: SQLite Persistence for Demo Data](adrs/adr-003.md) — Demo evidence is stored in a local SQLite database instead of external infrastructure.
- [ADR-004: Asynchronous Telegram Reply Flow with Single External Nutrition API](adrs/adr-004.md) — Webhook processing sends outbound replies asynchronously and surfaces sanitized errors to the user.
- [ADR-005: FatSecret as the Sole Nutrition Provider for the POC](adrs/adr-005.md) — The MVP integrates only with FatSecret and avoids speculative provider abstractions.
