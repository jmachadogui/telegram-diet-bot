---
status: completed
title: "Implement OpenAI meal parsing and FatSecret calorie estimation integrations"
type: backend
complexity: high
dependencies:
  - task_01
---

# Task 03: Implement OpenAI meal parsing and FatSecret calorie estimation integrations

## Overview
Build the two external business integrations that turn a PT-BR meal description into structured food items and an estimated calorie total. This task isolates schema validation, provider normalization, and stable error contracts before the application orchestration layer begins composing them.

<critical>
- ALWAYS READ the PRD and TechSpec before starting
- REFERENCE TECHSPEC for implementation details — do not duplicate here
- FOCUS ON "WHAT" — describe what needs to be accomplished, not how
- MINIMIZE CODE — show code only to illustrate current structure or problem areas
- TESTS REQUIRED — every task MUST include tests in deliverables
</critical>

<requirements>
1. The OpenAI integration MUST parse PT-BR meal messages into a validated structured result matching TechSpec "Core Interfaces".
2. The OpenAI integration MUST support the clarification decision by returning `needsClarification`, optional `clarificationQuestion`, and parsed meal items with stable validation behavior.
3. The FatSecret integration MUST authenticate using environment-provided credentials and normalize food lookup results into an application-facing calorie estimate shape.
4. Provider and schema failures MUST surface as typed, sanitized errors so the application layer can map them to PT-BR user replies later.
5. Tests MUST cover successful parsing, malformed LLM output, staple-food normalization, missing-food matches, and provider failure paths with at least 80% coverage for the touched modules.
</requirements>

## Subtasks
- [x] 3.1 Define the structured parse schema and normalized types shared by parsing and calorie estimation.
- [x] 3.2 Implement the OpenAI client for PT-BR meal parsing and clarification decisions.
- [x] 3.3 Implement strict response validation and error normalization for malformed or incomplete LLM outputs.
- [x] 3.4 Implement the FatSecret client for authentication, food search, and calorie-total normalization.
- [x] 3.5 Add automated tests for provider success, validation failures, and normalization edge cases.

## Implementation Details
Use TechSpec "Core Interfaces", "Integration Points", and "Known Risks" as the source of truth for provider contracts. Avoid introducing speculative provider abstractions per ADR-005; isolate only the concrete FatSecret and OpenAI boundaries needed for this POC.

### Relevant Files
- `src/integrations/openai/client.ts` — Planned OpenAI transport and structured parsing entrypoint.
- `src/integrations/openai/schema.ts` — Planned parse schema and runtime validation definitions.
- `src/integrations/openai/errors.ts` — Planned typed errors for parse and validation failures.
- `src/integrations/fatsecret/client.ts` — Planned FatSecret authentication, lookup, and normalization client.
- `src/integrations/fatsecret/normalizers.ts` — Planned mapping layer for provider search results into calorie estimates.
- `src/application/types.ts` — Planned shared types for parsed meals and calorie estimates.
- `tests/integrations/openai.test.ts` — Planned tests for parse output validation and clarification behavior.
- `tests/integrations/fatsecret.test.ts` — Planned tests for food lookup normalization and failure mapping.

### Dependent Files
- `src/application/message-processor.ts` — Will consume the parser and nutrition interfaces produced in this task.
- `src/server/routes/webhooks/telegram.ts` — Will pass inbound message text into the orchestration flow that depends on these integrations.
- `tests/e2e/webhook-flow.test.ts` — Will stub these provider clients during end-to-end verification.

### Related ADRs
- [ADR-004: Asynchronous Telegram Reply Flow with Single External Nutrition API](./adrs/adr-004.md) — Requires sanitized external failure handling suitable for demo replies.
- [ADR-005: FatSecret as the Sole Nutrition Provider for the POC](./adrs/adr-005.md) — Constrains nutrition lookup to a concrete FatSecret integration without generalized provider abstractions.

## Deliverables
- OpenAI PT-BR meal parser with structured output validation and typed error mapping.
- FatSecret calorie estimation client with normalized item and total-calorie results.
- Shared application-facing types for parsed meals and calorie estimates.
- Unit tests with 80%+ coverage **(REQUIRED)**
- Integration tests for parser and nutrition-client behavior **(REQUIRED)**

## Tests
- Unit tests:
  - [x] OpenAI parse validation rejects a response that omits `needsClarification` or returns item quantities in an invalid shape.
  - [x] OpenAI parser preserves a focused PT-BR clarification question when the model marks the meal as ambiguous.
  - [x] FatSecret normalizer computes the expected total calories when multiple matched food items are returned.
  - [x] FatSecret error mapping converts rate-limit or transport failures into stable application error codes.
- Integration tests:
  - [x] PT-BR input such as `No almoco comi arroz, feijao e peito de frango` yields a structured parsed-meal result through the OpenAI boundary with a stubbed provider response.
  - [x] FatSecret lookup for a staple-food set such as arroz, feijao, and frango returns a normalized meal estimate with item-level calories when available.
  - [x] Empty FatSecret matches return a normalized no-match result without crashing the application contract.
- Test coverage target: >=80%
- All tests must pass

## Success Criteria
- All tests passing
- Test coverage >=80%
- The service can turn PT-BR meal text into validated structured meal candidates and normalized calorie estimates.
- External integration failures are exposed through typed, sanitized contracts suitable for orchestration.
