---
status: completed
title: "Add demo inspection, observability, and end-to-end verification coverage"
type: backend
complexity: medium
dependencies:
  - task_04
---

# Task 05: Add demo inspection, observability, and end-to-end verification coverage

## Overview
Complete the demo-readiness layer by exposing a lightweight inspection endpoint, adding structured observability hooks, and verifying the end-to-end behavior across the curated scenarios. This task makes the POC easier to demonstrate, troubleshoot, and trust during stakeholder walkthroughs.

<critical>
- ALWAYS READ the PRD and TechSpec before starting
- REFERENCE TECHSPEC for implementation details — do not duplicate here
- FOCUS ON "WHAT" — describe what needs to be accomplished, not how
- MINIMIZE CODE — show code only to illustrate current structure or problem areas
- TESTS REQUIRED — every task MUST include tests in deliverables
</critical>

<requirements>
1. The service MUST expose the optional internal `GET /demo/meal-logs` endpoint described in TechSpec "API Endpoints" to show recent persisted interactions.
2. Structured log events MUST cover at least `webhook_received`, `parse_completed`, `clarification_sent`, `nutrition_lookup_failed`, `meal_saved`, `telegram_reply_sent`, and `processing_failed`.
3. Observability output MUST include the key fields `chatId`, `telegramUpdateId`, `mealLogId`, `stage`, `errorCode`, and `durationMs` whenever applicable.
4. End-to-end verification MUST cover both direct-estimate and clarification demo scenarios using stubbed external integrations and a temporary SQLite database.
5. The final verification suite MUST confirm all main demo flows pass with at least 80% coverage for the touched modules and no visible manual intervention requirements.
</requirements>

## Subtasks
- [x] 5.1 Implement the internal demo inspection endpoint for recent meal-log retrieval.
- [x] 5.2 Add structured logging and lightweight observability hooks across the main processing stages.
- [x] 5.3 Define curated demo fixtures for direct-estimate and clarification PT-BR message examples.
- [x] 5.4 Add end-to-end tests covering the full webhook-to-reply flow with stubbed provider dependencies.
- [x] 5.5 Validate that the demo evidence and observability outputs match the PRD success metrics.

## Implementation Details
Use TechSpec "API Endpoints", "Monitoring and Observability", and "Testing Approach" for the required endpoint, event names, and verification scope. Keep the inspection surface internal and minimal so it supports the demo without expanding product scope.

### Relevant Files
- `src/server/routes/demo/meal-logs.ts` — Planned internal inspection endpoint for recent persisted meal logs.
- `src/observability/logger.ts` — Planned structured logging wrapper for service events and fields.
- `src/application/message-processor.ts` — Will emit the required lifecycle events and timing data.
- `tests/e2e/webhook-flow.test.ts` — Planned end-to-end coverage for direct-estimate and clarification scenarios.
- `tests/fixtures/telegram-updates.ts` — Planned curated Telegram webhook payloads for scripted demo cases.
- `tests/fixtures/provider-responses.ts` — Planned stubbed OpenAI and FatSecret responses aligned to demo scenarios.

### Dependent Files
- `src/server/index.ts` — Will register the demo inspection endpoint and logger wiring introduced here.
- `README.md` — May need a short demo-run verification note once the inspection endpoint and tests exist.
- `.compozy/tasks/telegram-calorie-bot-poc/_tasks.md` — Remains the master execution list that later implementation can update as tasks complete.

## Deliverables
- Internal `GET /demo/meal-logs` endpoint returning recent stored interactions for demo verification.
- Structured logging hooks covering the required lifecycle events and fields.
- Curated end-to-end test fixtures for direct-estimate and clarification demo scenarios.
- Unit tests with 80%+ coverage **(REQUIRED)**
- Integration tests for demo inspection and full webhook processing flows **(REQUIRED)**

## Tests
- Unit tests:
  - [x] Demo inspection response formatter returns recent meal logs in a stable, readable structure.
  - [x] Structured logger emits the required event names and metadata fields for successful and failed processing stages.
- Integration tests:
  - [x] `GET /demo/meal-logs` returns recent completed and clarification-pending records from a temporary SQLite database.
  - [x] End-to-end flow for `No almoco comi arroz, feijao e peito de frango` completes from webhook input to persisted confirmation and outbound reply.
  - [x] End-to-end flow for an ambiguous meal message triggers one clarification question, stores pending state, and emits the expected observability events.
  - [x] A downstream provider failure produces persisted failure evidence and a `processing_failed` log event with sanitized metadata.
- Test coverage target: >=80%
- All tests must pass

## Success Criteria
- All tests passing
- Test coverage >=80%
- The service exposes persistent demo evidence through `GET /demo/meal-logs` and structured lifecycle logs.
- Curated end-to-end scenarios reliably verify the stakeholder demo path with minimal manual troubleshooting.
