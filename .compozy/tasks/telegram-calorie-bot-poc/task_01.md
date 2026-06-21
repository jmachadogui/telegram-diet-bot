---
status: completed
title: "Bootstrap the service skeleton, HTTP server, and core project configuration"
type: backend
complexity: medium
dependencies: []
---

# Task 01: Bootstrap the service skeleton, HTTP server, and core project configuration

## Overview
Establish the initial Node.js and TypeScript backend foundation for the Telegram calorie bot POC. This task creates the runnable service entrypoint, baseline configuration, and the minimal HTTP surface needed so later persistence and integration work can plug into a stable structure.

<critical>
- ALWAYS READ the PRD and TechSpec before starting
- REFERENCE TECHSPEC for implementation details — do not duplicate here
- FOCUS ON "WHAT" — describe what needs to be accomplished, not how
- MINIMIZE CODE — show code only to illustrate current structure or problem areas
- TESTS REQUIRED — every task MUST include tests in deliverables
</critical>

<requirements>
1. The service MUST be initialized as a single Node.js and TypeScript application consistent with TechSpec "Executive Summary" and ADR-002.
2. The codebase MUST expose a `GET /health` endpoint that returns `200 OK` with a minimal readiness payload.
3. The bootstrap structure MUST define clear folders for `http/server`, `application`, `integrations`, `persistence`, and `tests` so dependent tasks can land without restructuring.
4. Environment-based configuration MUST support Telegram, OpenAI, FatSecret, and SQLite settings without hardcoding secrets.
5. Baseline automated tests MUST verify the health endpoint and startup configuration behavior with an overall task coverage target of at least 80%.
</requirements>

## Subtasks
- [x] 1.1 Create the Node.js and TypeScript project skeleton with package metadata and compiler configuration.
- [x] 1.2 Define the initial service directory layout and server bootstrap entrypoint.
- [x] 1.3 Add centralized configuration loading for required environment variables and runtime defaults.
- [x] 1.4 Expose a health-check route suitable for local smoke testing and deployment checks.
- [x] 1.5 Add baseline automated tests covering startup and health behavior.

## Implementation Details
Create the initial application shape described in TechSpec "System Architecture" and "Development Sequencing". Keep the structure intentionally small and demo-focused so downstream tasks can extend it without refactoring the project layout.

### Relevant Files
- `package.json` — Defines scripts, dependencies, and runtime entrypoints for the service.
- `tsconfig.json` — Establishes TypeScript compilation rules for the backend.
- `src/server/index.ts` — Planned bootstrap file for HTTP server startup and shutdown wiring.
- `src/server/routes/health.ts` — Planned health endpoint route module.
- `src/config/env.ts` — Planned environment configuration loader for integration credentials and service settings.
- `tests/health.integration.test.ts` — Planned verification of the health route contract.

### Dependent Files
- `src/server/routes/webhooks/telegram.ts` — Will rely on the HTTP bootstrap and route registration introduced here.
- `src/application/message-processor.ts` — Will depend on the base application structure and configuration wiring.
- `src/persistence/sqlite/*` — Will plug into the project structure and configuration added in this task.
- `src/integrations/*` — Will depend on shared environment loading and service conventions defined here.

### Related ADRs
- [ADR-002: Single-Service Node.js POC Architecture](./adrs/adr-002.md) — Confirms the project should stay as one small TypeScript backend service.

## Deliverables
- Node.js and TypeScript project scaffold with runnable development and test scripts.
- HTTP server bootstrap with `GET /health` route and basic readiness payload.
- Centralized environment configuration for service and integration settings.
- Unit tests with 80%+ coverage **(REQUIRED)**
- Integration tests for service startup and health behavior **(REQUIRED)**

## Tests
- Unit tests:
  - [x] Configuration loader rejects startup when required environment variables such as `TELEGRAM_BOT_TOKEN` are missing in strict mode.
  - [x] Configuration loader applies safe defaults for optional values such as HTTP port and SQLite file path.
  - [x] Health response formatter returns the expected `ok` status payload shape.
- Integration tests:
  - [x] `GET /health` returns `200 OK` and the minimal readiness payload after server bootstrap.
  - [x] Service startup succeeds with a valid test configuration and exposes the registered routes.
- Test coverage target: >=80%
- All tests must pass

## Success Criteria
- All tests passing
- Test coverage >=80%
- The repository contains a runnable single-service Node.js and TypeScript skeleton aligned with the TechSpec.
- The service exposes `GET /health` and can be started locally with environment-based configuration.
