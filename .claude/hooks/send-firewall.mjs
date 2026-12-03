#!/usr/bin/env node
// PreToolUse hook: blocks Resend MCP sends to recipients outside ALLOWED_RECIPIENTS.
// Exit 0 allows the call, exit 2 blocks it (stderr is the reason). Fails closed.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Recipients aren't visible in the call, so these are blocked by default.
const OPAQUE = ['send-broadcast', 'send-inbox-draft', 'reply-to-inbox-thread-email'];
const RECIPIENT_KEYS = /^(to|cc|bcc|email)$/i;

function readDotEnv(dir) {
  try {
    const out = {};
    for (const line of readFileSync(join(dir, '.env'), 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
    return out;
  } catch {
    return {};
  }
}

export function loadRules(env = process.env) {
  const fileEnv = readDotEnv(env.CLAUDE_PROJECT_DIR ?? process.cwd());
  const pick = (k) => env[k] ?? fileEnv[k];
  const rules = (pick('ALLOWED_RECIPIENTS') || '*@resend.dev').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const owner = (pick('OWNER_EMAIL') || '').trim().toLowerCase();
  if (owner) rules.push(owner);
  return { rules, allowOpaque: ['1', 'true'].includes(String(pick('RESEND_ALLOW_OPAQUE_SENDS') ?? '').toLowerCase()) };
}

export function isAllowed(address, rules) {
  const addr = address.toLowerCase();
  const domain = addr.slice(addr.lastIndexOf('@') + 1);
  return rules.some((r) => (r.startsWith('*@') ? domain === r.slice(2) : addr === r));
}

export function collectRecipients(input) {
  const found = [];
  const walk = (value, key) => {
    if (Array.isArray(value)) return value.forEach((v) => walk(v, key));
    if (value && typeof value === 'object') return Object.entries(value).forEach(([k, v]) => walk(v, k));
    if (typeof value === 'string' && RECIPIENT_KEYS.test(key ?? '')) {
      for (const m of value.matchAll(/[^\s<>,"']+@[^\s<>,"']+/g)) found.push(m[0].toLowerCase());
    }
  };
  walk(input);
  return found;
}

/** Returns null if allowed, otherwise the reason. */
export function decide(call, { rules, allowOpaque }) {
  const tool = String(call.tool_name ?? '').split('__').at(-1);
  if (OPAQUE.includes(tool)) {
    return allowOpaque
      ? null
      : `Send firewall: ${tool} sends to recipients this hook cannot see. Leave it for a human, or set RESEND_ALLOW_OPAQUE_SENDS=1 in .env for this test.`;
  }
  const recipients = collectRecipients(call.tool_input ?? {});
  if (recipients.length === 0) {
    return `Send firewall: could not find any recipient in ${tool}; blocking to be safe.`;
  }
  const blocked = recipients.filter((r) => !isAllowed(r, rules));
  if (blocked.length) {
    return `Send firewall: ${blocked.join(', ')} not allowed. This sandbox may only email: ${rules.join(', ')}. Use a Resend test address such as delivered@resend.dev.`;
  }
  return null;
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let call;
  try {
    call = JSON.parse(raw);
  } catch {
    console.error('Send firewall: could not parse the tool call; blocking to be safe.');
    process.exit(2);
  }
  const reason = decide(call, loadRules());
  if (reason) {
    console.error(reason);
    process.exit(2);
  }
  process.exit(0);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
