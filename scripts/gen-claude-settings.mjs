#!/usr/bin/env node
// Writes .claude/settings.json for a given MCP tool prefix.
//   node scripts/gen-claude-settings.mjs mcp__resend__

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const prefix = process.argv[2] ?? 'mcp__resend__';
if (!/^mcp__.+__$/.test(prefix)) {
  console.error('Prefix must look like mcp__<server>__ (with the trailing double underscore).');
  process.exit(1);
}

// get-webhook is left out because it returns the signing secret.
const READ_ONLY = [
  'get-tiptap-json-content', 'list-api-keys', 'get-automation', 'get-automation-runs',
  'list-broadcasts', 'get-broadcast', 'list-broadcast-clicked-links', 'list-broadcast-recipients',
  'get-contact-import', 'list-contact-imports', 'list-contact-properties', 'get-contact-property',
  'list-contacts', 'get-contact', 'list-contact-segments', 'list-contact-topics',
  'list-domains', 'get-domain', 'get-domain-claim',
  'list-emails', 'get-email', 'list-received-emails', 'get-received-email',
  'list-received-email-attachments', 'get-received-email-attachment', 'get-email-metrics',
  'list-sent-email-attachments', 'get-sent-email-attachment',
  'list-inboxes', 'get-inbox', 'list-inbox-threads', 'search-inbox-threads', 'get-inbox-thread',
  'list-inbox-thread-emails', 'get-inbox-thread-email', 'list-inbox-labels', 'list-inbox-drafts',
  'get-inbox-draft', 'get-inbox-agent',
  'list-logs', 'get-log', 'list-oauth-grants',
  'list-segments', 'get-segment', 'list-suppressions', 'get-suppression',
  'list-templates', 'get-template', 'list-topics', 'get-topic', 'get-usage',
  'list-webhooks', 'list-webhook-events', 'get-webhook-event', 'list-webhook-event-attempts',
];

const DENY = [
  'create-api-key', 'update-api-key', 'remove-api-key', 'revoke-oauth-grant',
  'create-domain', 'update-domain', 'remove-domain', 'verify-domain', 'enable-forge',
  'create-domain-claim', 'verify-domain-claim',
  'remove-automation', 'remove-broadcast', 'remove-contact', 'remove-contact-property',
  'remove-segment', 'remove-template', 'remove-topic', 'remove-webhook',
  'remove-suppression', 'batch-remove-suppressions', 'rotate-webhook-signing-secret',
  'create-contact-import', 'send-broadcast',
  'remove-inbox', 'remove-inbox-thread', 'remove-inbox-label', 'remove-inbox-draft',
];

const ASK = [
  'send-email', 'send-batch-emails', 'send-event', 'cancel-email', 'update-email', 'share-email',
  'create-template', 'update-template', 'compose-template', 'publish-template', 'duplicate-template',
  'create-webhook', 'update-webhook', 'replay-webhook-event', 'get-webhook',
  'add-suppression', 'batch-add-suppressions',
];

const tools = (names) => names.map((n) => prefix + n);
const settings = {
  permissions: {
    allow: tools(READ_ONLY),
    ask: tools(ASK),
    deny: tools(DENY),
  },
  hooks: {
    PreToolUse: [
      {
        matcher:
          'mcp__.*resend.*__(send-email|send-batch-emails|send-event|send-broadcast|send-new-inbox-email|send-inbox-draft|reply-to-inbox-thread-email|forward-inbox-thread-email)',
        hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/.claude/hooks/send-firewall.mjs"' }],
      },
    ],
  },
};

mkdirSync('.claude', { recursive: true });
writeFileSync('.claude/settings.json', JSON.stringify(settings, null, 2) + '\n');
console.log(`Wrote .claude/settings.json for prefix "${prefix}": ${READ_ONLY.length} allow, ${ASK.length} ask, ${DENY.length} deny.`);

const agentFile = '.claude/agents/email-oncall.md';
try {
  const agent = readFileSync(agentFile, 'utf8');
  const updated = agent.replace(/mcp__[A-Za-z0-9_]*?__(?=[a-z-]+[,\s])/g, prefix);
  if (updated !== agent) {
    writeFileSync(agentFile, updated);
    console.log(`Updated tool prefix in ${agentFile}.`);
  }
} catch {
  console.log(`(${agentFile} not found; skipped)`);
}
