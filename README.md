# Delivery Lab

A small transactional email app built on [Resend](https://resend.com), with a Claude Code setup that manages and debugs it through Resend MCP.

- The app (TypeScript, Resend SDK) sends password-reset emails, receives signed webhooks, and stores the events it receives.
- Claude Code creates the email template and webhook through MCP, and an `email-oncall` subagent investigates delivery problems with read-only tools.
- A recipient allowlist is enforced both in the app and by a Claude Code hook, so nothing goes out except to Resend's test addresses.

Works on a new Resend account with no verified domain: everything sends from `onboarding@resend.dev` to the simulator addresses (`delivered@`, `bounced@`, `complained@`, `suppressed@resend.dev`).

## Architecture

```mermaid
flowchart LR
  CC["Claude Code"] -- "MCP" --> MCP["Resend MCP"] --> R["Resend"]
  APP["App (Node + Resend SDK)"] -- "emails.send()" --> R
  R -- "signed webhooks" --> T["Tunnel"] --> APP
  APP --> STORE[("data/events.jsonl")]
```

## Layout

```text
src/
  config.ts            env loading and validation
  recipient-guard.ts   recipient allowlist
  mailer.ts            password-reset sender (template or inline)
  webhook-handler.ts   signature verification and dedupe
  event-store.ts       JSON Lines event store
  server.ts            HTTP server
scripts/
  run-scenarios.ts     sends to each simulator address
  report.ts            expected vs. received events for the latest run
  gen-claude-settings.mjs
.claude/
  settings.json        permission rules and hook registration
  hooks/send-firewall.mjs
  agents/email-oncall.md
test/
```

## Setup

Requires Node 20.6+, and for the webhook step a tunnel such as `cloudflared`.

```bash
npm install
cp .env.example .env   # add RESEND_API_KEY
npm test && npm run test:hook
```

If your Resend MCP tools use a prefix other than `mcp__resend__` (check with `/mcp` in Claude Code), regenerate the settings:

```bash
node scripts/gen-claude-settings.mjs <prefix>
```

## Usage

| Command | |
| --- | --- |
| `npm run dev` | Start the server (default port 3000) |
| `npm run send:scenarios` | Send a password reset to each simulator address |
| `npm run report` | Compare expected events with what was received |
| `npm test` / `npm run test:hook` | Tests |
| `npm run typecheck` | Type check |

Endpoints: `POST /webhooks/resend`, `POST /password-reset` (`{"to": "...", "scenario": "..."}`), `GET /timeline?email_id=` or `?to=`, `GET /health`.

`DRY_RUN=1` logs emails instead of sending. `SIMULATE_WEBHOOK_OUTAGE=1` makes the webhook endpoint return 503.
