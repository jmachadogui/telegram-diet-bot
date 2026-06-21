---
status: completed
title: "Implement persistence and Telegram transport for webhook-driven chat flow"
type: backend
complexity: high
dependencies:
  - task_01
---

# Task 02: Implement persistence and Telegram transport for webhook-driven chat flow

## Overview
Introduce the runtime plumbing that lets the service accept Telegram webhook updates, send outbound replies, and persist message and meal-log records in SQLite. This task creates the foundational transport and storage capabilities that the orchestration flow will depend on for every user interaction.

<critical>
- ALWAYS READ the PRD and TechSpec before starting
- REFERENCE TECHSPEC for implementation details — do not duplicate here
- FOCUS ON "WHAT" — describe what needs to be accomplished, not how
- MINIMIZE CODE — show code only to illustrate current structure or problem areas
- TESTS REQUIRED — every task MUST include tests in deliverables
</critical>

<requirements>
1. SQLite persistence MUST implement the `telegram_messages`, `meal_logs`, and `clarification_sessions` entities described in TechSpec "Data Models" and ADR-003.
2. Telegram webhook ingress MUST accept valid `POST /webhooks/telegram` payloads, reject invalid payloads with `400 Bad Request`, and acknowledge accepted updates with `200 OK`.
3. The persistence layer MUST support deduplication by `telegram_update_id` so repeated Telegram deliveries can be safely detected.
4. Telegram outbound messaging MUST encapsulate Bot API transport details and expose sanitized failure signals to the application layer.
5. Tests MUST cover schema creation, repository persistence behavior, webhook request validation, and outbound Telegram send behavior with at least 80% coverage for the touched modules.
</requirements>

## Subtasks
- [x] 2.1 Create the SQLite schema and migration strategy for messages, meal logs, and clarification sessions.
- [x] 2.2 Add repository helpers for storing inbound messages, outbound messages, meal logs, and clarification state.
- [x] 2.3 Implement Telegram webhook payload validation and acceptance handling for `POST /webhooks/telegram`.
- [x] 2.4 Implement outbound Telegram message sending with normalized error handling and retry policy support.
- [x] 2.5 Add automated tests for persistence contracts and Telegram transport boundaries.

## Implementation Details
Follow TechSpec "Data Models", "API Endpoints", and "Integration Points" for the persistence and Telegram boundaries. Keep Telegram-specific concerns isolated inside `integrations/telegram` and keep SQLite access small and auditable per ADR-003.

### Relevant Files
- `src/persistence/sqlite/schema.sql` — Planned schema definition for the required SQLite tables.
- `src/persistence/sqlite/client.ts` — Planned SQLite connection and lifecycle management.
- `src/persistence/sqlite/message-repository.ts` — Planned persistence helper for inbound and outbound Telegram messages.
- `src/persistence/sqlite/meal-log-repository.ts` — Planned persistence helper for meal logs and clarification sessions.
- `src/server/routes/webhooks/telegram.ts` — Planned webhook route for Telegram update ingestion.
- `src/integrations/telegram/client.ts` — Planned outbound Telegram Bot API client.
- `src/integrations/telegram/types.ts` — Planned normalized Telegram update and reply types.
- `tests/persistence/sqlite.integration.test.ts` — Planned persistence verification using a temporary SQLite database.
- `tests/integrations/telegram.test.ts` — Planned transport tests for webhook parsing and outbound send behavior.

### Dependent Files
- `src/application/message-processor.ts` — Will depend on repositories and Telegram transport interfaces from this task.
- `src/integrations/openai/client.ts` — Will use persisted message context introduced here when orchestration is added later.
- `src/server/index.ts` — Will register the Telegram webhook route implemented in this task.
- `tests/e2e/webhook-flow.test.ts` — Will rely on SQLite fixtures and Telegram stubs established here.

### Related ADRs
- [ADR-003: SQLite Persistence for Demo Data](./adrs/adr-003.md) — Drives the choice of SQLite and small audit-oriented schema.
- [ADR-004: Asynchronous Telegram Reply Flow with Single External Nutrition API](./adrs/adr-004.md) — Sets the webhook acceptance and outbound reply expectations.

## Deliverables
- SQLite schema and repository helpers for message, meal-log, and clarification-session persistence.
- Telegram webhook route with validation, acknowledgment, and deduplication support.
- Telegram Bot API outbound client with normalized error behavior.
- Unit tests with 80%+ coverage **(REQUIRED)**
- Integration tests for SQLite persistence and Telegram webhook/send flows **(REQUIRED)**

## Tests
- Unit tests:
  - [x] Telegram webhook validator rejects malformed updates that are missing `update_id` or message text payloads.
  - [x] Telegram outbound client maps transient HTTP failures to a retryable Telegram transport error.
  - [x] Meal-log repository persists status changes between `clarification_pending`, `completed`, and `failed`.
- Integration tests:
  - [x] `POST /webhooks/telegram` with a valid Telegram update returns `200 OK` and stores the inbound message metadata.
  - [x] Replaying the same `telegram_update_id` does not create duplicate inbound records.
  - [x] Repository setup creates the expected SQLite tables in a temporary database file.
- Test coverage target: >=80%
- All tests must pass

## Success Criteria
- All tests passing
- Test coverage >=80%
- The service can accept Telegram webhook payloads and persist the accepted inbound records.
- SQLite storage and Telegram outbound transport are available as stable dependencies for later orchestration work.
