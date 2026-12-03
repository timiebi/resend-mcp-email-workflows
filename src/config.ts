export interface Config {
  resendApiKey: string;
  webhookSecret: string | undefined;
  fromAddress: string;
  ownerEmail: string | undefined;
  allowedRecipients: string[];
  passwordResetTemplateId: string | undefined;
  port: number;
  dataDir: string;
  dryRun: boolean;
  simulateWebhookOutage: boolean;
}

export class ConfigError extends Error {}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigError(`Missing required environment variable ${name}. See .env.example.`);
  return value;
}

function optional(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

function flag(env: NodeJS.ProcessEnv, name: string): boolean {
  return ['1', 'true', 'yes'].includes((env[name] ?? '').trim().toLowerCase());
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dryRun = flag(env, 'DRY_RUN');
  const ownerEmail = optional(env, 'OWNER_EMAIL')?.toLowerCase();

  const allowedRecipients = (optional(env, 'ALLOWED_RECIPIENTS') ?? '*@resend.dev')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (ownerEmail && !allowedRecipients.includes(ownerEmail)) allowedRecipients.push(ownerEmail);

  const port = Number(optional(env, 'PORT') ?? '3000');
  if (!Number.isInteger(port) || port <= 0) throw new ConfigError('PORT must be a positive integer.');

  return {
    resendApiKey: dryRun ? optional(env, 'RESEND_API_KEY') ?? 're_dry_run' : required(env, 'RESEND_API_KEY'),
    webhookSecret: optional(env, 'RESEND_WEBHOOK_SECRET'),
    fromAddress: optional(env, 'FROM_ADDRESS') ?? 'Delivery Lab <onboarding@resend.dev>',
    ownerEmail,
    allowedRecipients,
    passwordResetTemplateId: optional(env, 'PASSWORD_RESET_TEMPLATE_ID'),
    port,
    dataDir: optional(env, 'DATA_DIR') ?? 'data',
    dryRun,
    simulateWebhookOutage: flag(env, 'SIMULATE_WEBHOOK_OUTAGE'),
  };
}
