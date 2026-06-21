---
name: telegram-calorie-bot-dev
description: Use when implementing, reviewing, or verifying tasks for the Telegram calorie bot POC. Guides the agent to follow the project PRD, TechSpec, and ADRs; preserve the single-service Node/TypeScript architecture; keep PT-BR demo behavior constrained; and use the expected verification workflow.
---

# Telegram Calorie Bot Dev

Use this skill for work under `.compozy/tasks/telegram-calorie-bot-poc/`.

## Read First

Before editing code, read:

- `.compozy/tasks/telegram-calorie-bot-poc/_prd.md`
- `.compozy/tasks/telegram-calorie-bot-poc/_techspec.md`
- `.compozy/tasks/telegram-calorie-bot-poc/_tasks.md`
- relevant ADRs under `.compozy/tasks/telegram-calorie-bot-poc/adrs/`
- `AGENT.md`

If any of those sources conflict, stop and report the conflict instead of guessing.

## Non-Negotiable Constraints

- Keep the app as one Node.js and TypeScript backend service.
- Match the planned boundaries:
  - `src/server` for HTTP and route wiring
  - `src/application` for orchestration and reply mapping
  - `src/integrations` for Telegram, OpenAI, and FatSecret boundaries
  - `src/persistence` for SQLite schema and repositories
- Do not add provider abstractions, background workers, queues, or extra services unless the task explicitly requires them.
- Use SQLite only for persistence in this POC.
- Use FatSecret only for nutrition lookup in this POC.
- Support PT-BR input and PT-BR replies only.
- Ask at most one clarification question per meal.
- Prefer direct estimates over clarification when the parse contract says a reasonable answer is available.
- Keep user-facing replies concise, clear, and demo-safe.

## Implementation Guidance

- Follow the task file exactly for deliverables, tests, and success criteria.
- Keep orchestration logic explicit rather than clever.
- Validate external responses at the boundary and convert failures into typed, sanitized errors.
- Persist enough state to prove that inbound messages, outcomes, and failures were captured.
- When adding files, prefer names already implied by the TechSpec and task files.

## Verification

For any completion claim:

1. Run the task-specific tests named in the task file.
2. Run the repo verification pipeline.
3. Confirm the touched deliverables match the task file, not just that tests are green.

Use `npm run verify` as the default full gate once the project scripts exist. Until then, create the missing scripts during bootstrap work and state any temporary limitation clearly.
