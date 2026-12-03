import { Resend } from 'resend';
import type { Config } from './config.ts';
import { assertAllowed, normalizeAddress } from './recipient-guard.ts';

export interface PasswordResetInput {
  to: string;
  firstName: string;
  resetUrl: string;
  /** Sent as a Resend tag. */
  scenario: string;
  idempotencyKey?: string;
}

export type SendResult =
  | { ok: true; id: string; dryRun: boolean }
  | { ok: false; error: string; statusCode?: number | null };

// Resend tag values: letters, numbers, underscores and dashes only.
const tagValue = (v: string) => v.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 256);

export interface EmailClient {
  emails: { send: Resend['emails']['send'] };
}

export class Mailer {
  constructor(
    private readonly config: Config,
    private readonly client: EmailClient = new Resend(config.resendApiKey),
  ) {}

  async sendPasswordReset(input: PasswordResetInput): Promise<SendResult> {
    const to = normalizeAddress(input.to);
    assertAllowed([to], this.config.allowedRecipients);

    const tags = [
      { name: 'flow', value: 'password_reset' },
      { name: 'scenario', value: tagValue(input.scenario) },
    ];
    const variables = { USER_NAME: input.firstName, RESET_URL: input.resetUrl };

    if (this.config.dryRun) {
      console.log('[dry-run] would send password reset', { to, tags, variables });
      return { ok: true, id: `dry_run_${crypto.randomUUID()}`, dryRun: true };
    }

    // Use the published template if configured, otherwise inline content.
    const payload = this.config.passwordResetTemplateId
      ? {
          from: this.config.fromAddress,
          to: [to],
          template: { id: this.config.passwordResetTemplateId, variables },
          tags,
        }
      : {
          from: this.config.fromAddress,
          to: [to],
          subject: 'Reset your password',
          text: `Hi ${input.firstName},\n\nReset your password here: ${input.resetUrl}\n\nIf you didn't ask for this, ignore this email.`,
          html: `<p>Hi ${escapeHtml(input.firstName)},</p><p><a href="${escapeHtml(input.resetUrl)}">Reset your password</a></p><p>If you didn't ask for this, ignore this email.</p>`,
          tags,
        };

    try {
      const { data, error } = await this.client.emails.send(
        payload,
        input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined,
      );
      if (error) return { ok: false, error: `${error.name}: ${error.message}`, statusCode: error.statusCode };
      if (!data) return { ok: false, error: 'Resend returned no data and no error.' };
      return { ok: true, id: data.id, dryRun: false };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
