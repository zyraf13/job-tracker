# AI Job Application Tracker

Track job applications at the speed of *paste*. Forward a job posting or recruiter
email to a Telegram bot → an LLM extracts structured data → it lands on a kanban
dashboard. Status changes happen by plain language or one inline-button tap.

**PRD:** [`../PRD-job-tracker.md`](../PRD-job-tracker.md)
**Live demo:** https://job-tracker-puce-seven.vercel.app

## What it demonstrates

| Capability | Where |
|---|---|
| **LLM structured output** (JSON schema, strict) | `src/lib/llm.ts` → `parseApplication` |
| **LLM tool calling** (function calling) | `src/lib/llm.ts` → `detectStatusIntent` |
| **Prompt engineering** (anti-hallucination rules, enums) | `src/lib/llm.ts` system prompts |
| **Backend enforcement** of LLM output | `validateParsed` — rejects junk instead of storing it |
| **Upsert / anti-duplicate** (app-level + DB unique constraint) | `src/lib/store.ts`, `supabase/schema.sql` |
| **Telegram webhook in a Next.js API route** (no separate Python server) | `src/app/api/telegram/route.ts` |
| **Inline keyboard** callback handling | `src/lib/telegram.ts` → `statusKeyboard` |
| **AI on the web side** (interview prep / follow-up draft) | `src/app/api/applications/route.ts` → `PATCH {kind}` |
| **Provider-agnostic LLM config** (swap model via env) | `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` |

## Flow

```
Telegram ──webhook──► /api/telegram ──► LLM (structured output / tool call)
                          │                        │
                          ▼                        ▼
                   store (Supabase | JSON)   validateParsed()
                          ▲
                          │
                   /api/applications ◄── Next.js dashboard (kanban + AI buttons)
```

## Quick start

```bash
npm install
cp .env.example .env.local   # fill in the keys
npm run dev                  # http://localhost:3000
```

Any [OI]-compatible endpoint works — Gemini free tier, OpenRouter, a local proxy:

```env
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
LLM_API_KEY=...
LLM_MODEL=gemini-2.5-flash
```

### Database

Run `supabase/schema.sql` in the Supabase SQL editor. The app falls back to a local
JSON store (`.data/`) when `SUPABASE_URL` / `SUPABASE_ANON_KEY` are unset, so the
dashboard runs with zero setup.

### Telegram

```bash
# after deploying to Vercel
curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  -d "url=https://<your-app>.vercel.app/api/telegram" \
  -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>"
```

Then message the bot:

- paste a posting/email → parsed + saved + inline status buttons
- `"Lamaran Ryvo naik ke interview besok"` → LLM calls `update_application_status`
- `/list`, `/stats`, `/help`

## Tests

```bash
node --test tests/parser.test.ts   # LLM-output validation: junk in, safe data out
```

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind · Supabase (Postgres) ·
[OI]-compatible LLM API · Telegram Bot API
