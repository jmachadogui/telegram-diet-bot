# Product Requirements Document
**Project:** Telegram Calorie Bot POC

## Overview
This product is a small proof of concept that lets a user send a meal description to a Telegram bot in Brazilian Portuguese and receive a calorie estimate in reply. It is meant for an internal demo and is designed to prove that AI can extract useful food information from messy, human-written meal messages. Its value is speed: it turns a traditionally tedious logging step into a lightweight chat interaction that stakeholders can see working end to end.

## Goals
- Demonstrate that the bot can convert a small set of realistic PT-BR meal messages into structured food entries.
- Show that the bot can recover from ambiguity with one follow-up clarification question when needed.
- Deliver a stable internal demo flow that reliably works for a curated set of examples.
- Keep scope small enough to build in a few days.

## User Stories
- As an internal stakeholder, I want to send a natural meal message in Telegram so that I can see the core AI parsing capability in a familiar interface.
- As a demo user, I want the bot to confirm what it understood in PT-BR so that I can trust the calorie estimate.
- As a demo user, I want the bot to avoid unnecessary follow-up questions so that the conversation feels fast and smooth.
- As the project team, we want a short, repeatable demo path so that we can present the concept with low risk.

## Core Features
- Telegram meal logging:
Users can send a meal description in plain Brazilian Portuguese to the bot.
- AI meal understanding:
The system identifies likely foods, quantities, and meal details from the message.
- Single-step clarification:
When the message is too ambiguous, the bot asks one focused follow-up question before finalizing the estimate.
- Low-friction confidence behavior:
If the bot has low confidence but can still produce a reasonable estimate, it should prefer replying directly instead of asking a clarification question.
- Calorie confirmation:
The bot replies with the estimated calorie total and a short summary of the interpreted foods.
- Optional calorie breakdown:
When the external food data source provides complete item-level calorie details, the bot may include a short per-item breakdown.
- Logged result record:
Each completed interaction is saved so the team can show that the result was captured, not just displayed.

## User Experience
The user journey should feel lightweight and conversational:
1. The user opens Telegram and sends a message such as “No almoço comi arroz, feijão e peito de frango” or “Comi dois pedaços de pizza e tomei leite com whey.”
2. The bot interprets the meal.
3. If needed, the bot asks one short clarification question such as portion size or item identity.
4. If the bot can still form a reasonable estimate without clarification, it should respond directly.
5. The bot returns a concise confirmation in PT-BR with the calorie estimate and what it counted.
6. If available from the food data source, the bot also includes a short itemized calorie breakdown.
7. The interaction ends there for the MVP.

UX expectations:
- The conversation should be fast and easy to follow.
- Replies should be short enough for chat.
- The bot should sound confident but not overly authoritative.
- Calorie results should be framed as estimates, not medical or dietary truth.
- PT-BR wording should feel natural for a live demo audience in Brazil.
- The bot should avoid exposing uncertainty unless it truly needs more input to continue.

## High-Level Technical Constraints
- The product must work through Telegram as the user-facing channel.
- The demo must depend on a publicly reachable webhook flow rather than a manual back-office step.
- The product must use an LLM to interpret meal descriptions.
- The product must use an external food-data source to support calorie estimation.
- The product must support PT-BR user inputs and PT-BR bot replies for the MVP.
- The product must retain enough interaction history to prove that requests and outcomes were captured.
- The experience must protect sensitive credentials and avoid exposing private tokens or user data in the demo.

## Non-Goals (Out of Scope)
- Full nutrition coaching, diet planning, or macro tracking.
- User profiles, goals, streaks, dashboards, or long-term progress views.
- Multi-platform messaging beyond Telegram.
- More than one clarification turn per meal.
- Editing, deleting, or merging logged meals after submission.
- Broad production-grade support for highly complex, multilingual, or edge-case meal descriptions.
- Clinical, medical, or highly precise nutrition guidance.

## Phased Rollout Plan
### MVP (Phase 1)
- Telegram bot receives PT-BR meal messages.
- Bot extracts foods and returns a calorie estimate.
- Bot asks one clarification question only when necessary.
- Bot includes itemized calorie details only when they are complete and available from the food data source.
- Results are recorded for demo evidence.
- Required demo scenarios should include representative PT-BR examples using foods such as arroz, feijao, batata frita, pizza, peito de frango, whey protein, leite, torrada, and hamburguer.
Success criteria to proceed:
- A curated set of scripted PT-BR meal examples works reliably in front of stakeholders.

### Phase 2
- Support a wider variety of meal descriptions.
- Improve confirmation wording and trust cues.
- Add lightweight history or recent-log visibility.
Success criteria to proceed:
- Stakeholders can try unscripted examples with acceptable results.

### Phase 3
- Expand beyond calories into richer nutrition tracking and broader user workflows.
Success criteria:
- The product shows repeatable value outside the internal demo setting.

## Success Metrics
- At least 3 to 5 scripted PT-BR demo meal messages complete successfully from input to reply.
- The bot uses the clarification step correctly on ambiguous scripted examples.
- The bot avoids unnecessary clarification questions when it can still produce a reasonable estimate.
- Stakeholders can understand the bot’s interpretation from the confirmation message without extra explanation.
- When available, item-level calorie details appear in a way that is easy to read in chat.
- Demo runs complete with minimal visible failures or manual intervention.

## Risks and Mitigations
- Risk: Stakeholders may assume the bot is more broadly accurate than it really is.
Mitigation: Position the demo clearly as a guided POC optimized for a narrow set of scenarios.
- Risk: Users may distrust calorie results if the confirmation is vague.
Mitigation: Echo the interpreted foods and keep the estimate language explicit.
- Risk: Ambiguous meal descriptions may create confusing outputs.
Mitigation: Limit the MVP to one clear clarification question and prefer direct estimates when ambiguity is acceptable.
- Risk: The team may add too much scope before the demo.
Mitigation: Keep the MVP focused on one core interaction and defer adjacent ideas.

## Architecture Decision Records
- [ADR-001: Guided Demo Path for the Telegram Calorie Bot POC](./adrs/adr-001.md) — The POC is optimized for a curated, low-risk internal demo centered on AI meal understanding.

## Open Questions
- Which 3 to 5 exact scripted PT-BR meal messages should be used in the live demo runbook?
