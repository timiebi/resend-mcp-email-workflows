// Sends one password-reset email to each Resend simulator address.

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadConfig, ConfigError } from '../src/config.ts';
import { Mailer } from '../src/mailer.ts';

const runId = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
const scenarios = [
  { name: 'delivered', to: `delivered+lab${runId}@resend.dev`, expect: 'email.delivered' },
  { name: 'bounced', to: `bounced+lab${runId}@resend.dev`, expect: 'email.bounced' },
  { name: 'complained', to: `complained+lab${runId}@resend.dev`, expect: 'email.complained' },
  { name: 'suppressed', to: `suppressed+lab${runId}@resend.dev`, expect: 'email.suppressed' },
];

async function main() {
  const config = loadConfig();
  const mailer = new Mailer(config);
  console.log(`Run ${runId} | from ${config.fromAddress} | template: ${config.passwordResetTemplateId ?? '(inline fallback)'}\n`);

  const results = [];
  for (const s of scenarios) {
    const result = await mailer.sendPasswordReset({
      to: s.to,
      firstName: 'Ada',
      resetUrl: `https://example.com/reset?token=demo-${runId}-${s.name}`,
      scenario: `${s.name}-${runId}`,
      idempotencyKey: `delivery-lab-${runId}-${s.name}`,
    });
    results.push({ ...s, result });
    console.log(result.ok ? `  sent  ${s.name.padEnd(10)} -> ${s.to}  id=${result.id}` : `  FAIL  ${s.name.padEnd(10)} -> ${s.to}  ${result.error}`);
  }

  await mkdir(config.dataDir, { recursive: true });
  const file = join(config.dataDir, `run-${runId}.json`);
  await writeFile(file, JSON.stringify({ runId, sentAt: new Date().toISOString(), results }, null, 2));
  console.log(`\nSaved ${file}. Give webhooks a minute, then run: npm run report`);
  if (results.some((r) => !r.result.ok)) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof ConfigError ? err.message : err);
  process.exit(1);
});
