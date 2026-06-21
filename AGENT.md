# Project Rules

## Product Scope

- Build only the Telegram calorie bot POC described in `.compozy/tasks/telegram-calorie-bot-poc/`.
- Preserve the guided-demo scope from the PRD and ADRs.
- Support Brazilian Portuguese user input and PT-BR bot replies only for the MVP.
- Allow at most one clarification turn per meal.
- Frame calorie values as estimates, not medical truth.

## Architecture Rules

- Keep the implementation as a single Node.js and TypeScript backend service.
- Prefer a thin layered structure matching the TechSpec:
  - `src/server`
  - `src/application`
  - `src/integrations`
  - `src/persistence`
- Do not introduce microservices, queues, worker processes, or provider-agnostic abstractions unless a task explicitly requires them.
- Use SQLite as the only persistence layer for the POC.
- Use FatSecret as the only nutrition provider for the POC.
- Accept Telegram webhooks quickly, then complete downstream processing asynchronously.

## Code Style

- Prefer explicit, small modules over framework-heavy or speculative designs.
- Normalize external failures into typed, sanitized application errors.
- Keep PT-BR reply text concise and chat-friendly.
- Favor deterministic schema validation at integration boundaries.
- Add comments only when they clarify non-obvious behavior.

## Testing Rules

- Every implementation task must add or update automated tests.
- Prefer unit tests around orchestration branches and integration normalization logic.
- Use integration tests with stubbed external providers and a temporary SQLite database.
- Maintain at least 80% coverage for the code touched by a task.
- Before claiming completion, run the full verification pipeline defined by the repo. If it does not exist yet, create and use `npm run verify` as the gate command.

## Expected Scripts

- `npm run lint`
- `npm run test`
- `npm run build`
- `npm run verify`

Task 01 should create these scripts if they are not already present.

## Workflow Rules

- Read `_prd.md`, `_techspec.md`, `_tasks.md`, and relevant ADRs before implementing a task.
- Keep changes scoped to the current task unless a documented prerequisite blocks progress.
- If a task conflicts with the PRD, TechSpec, or ADRs, stop and surface the conflict instead of guessing.
- Do not mark a task complete without fresh verification evidence.
