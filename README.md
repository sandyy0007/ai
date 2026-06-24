# OneAtlas AppSpec Pipeline

Multi-stage TypeScript pipeline that converts a natural-language app prompt into a validated AppSpec. The app includes a Next.js UI, SSE job progress, provider routing config, integration registry, validation after every stage, and targeted repair strategies.

## Run locally

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000`.

Local mode is the default and needs no API keys:

```bash
AI_PROVIDER_MODE=local
```

To call live providers, set `AI_PROVIDER_MODE=live` and provide the relevant keys from `.env.example`.

## Scripts

```bash
pnpm typecheck
pnpm build
pnpm evaluate
```

`pnpm evaluate` runs all 12 trial prompts and writes `evaluation/evaluation-log.json`.

## API

- `POST /api/generate` accepts `{ "prompt": "..." }` and returns `{ "jobId": "..." }`.
- `GET /api/generate/:jobId/stream` emits `stage_start`, `stage_complete`, `stage_failed`, and `generation_complete` SSE events. Reconnects replay prior events.
- `GET /api/generate/:jobId` returns job status, AppSpec, repair log, costs, and latency.
- `GET /api/integrations` returns the full integration registry.
- `POST /api/generate/:jobId/repair` accepts `{ "stage": "intent|schema|appSpec", "errorHint": "..." }`. It also accepts optional `output` for direct malformed-output testing.

## Architecture

Stages are separated in `lib/pipeline.ts`:

1. Intent extraction produces `AppIntent`.
2. Schema generation produces `DataSchema`.
3. AppSpec generation produces pages, endpoints, auth rules, integration hooks, and workflow stubs.

Each stage calls `validateStage` before downstream handoff. Invalid output goes through `repairStageOutput`, which implements:

- structural repair for malformed or truncated JSON,
- field repair for missing or wrongly typed keys,
- consistency repair for broken references, relation inverses, page/API coverage, auth matrices, and integration actions.

The AI gateway in `lib/ai/providers.ts` is provider-agnostic and uses `lib/routing-config.ts` for stage-to-model routing. It supports OpenAI, Anthropic, Groq, Gemini, Google AI, DeepSeek, OpenRouter, Mistral, and local deterministic mode. OpenRouter is used as the universal fallback path for 429 and 5xx provider errors.

## Integrations

Implemented registry contracts:

- Slack
- Salesforce
- HubSpot
- WhatsApp via Twilio
- Gmail / Google Workspace
- Stripe
- Generic Webhook
- Google Sheets
- Jira

Stubbed with clear interfaces:

- Notion
- Airtable
- Twilio SMS
- GitHub
- Zapier

Live OAuth and third-party HTTP calls are intentionally stubbed. The AppSpec includes action IDs, trigger conditions, and payload mappings so a developer can implement the real transport.

## Deliberate cuts

- Jobs are stored in memory. Production should replace this with Redis or a database-backed queue for durable SSE replay.
- Local mode uses deterministic heuristics so the project runs without paid API keys. Live provider mode is wired but should get provider-specific retry/backoff hardening before production.
- The frontend is an operator console only. There is no auth shell, deployment-specific observability, or admin user management.
- Integration actions are metadata stubs, not live OAuth/API executions.
