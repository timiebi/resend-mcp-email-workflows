export class RecipientNotAllowedError extends Error {
  constructor(public readonly blocked: string[]) {
    super(`Recipient(s) not allowed in this sandbox: ${blocked.join(', ')}`);
  }
}

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** "Name <a@b.c>" or "a@b.c" -> "a@b.c" (lower-cased). */
export function normalizeAddress(input: string): string {
  const match = input.match(/<([^>]+)>/);
  const address = (match?.[1] ?? input).trim().toLowerCase();
  if (!EMAIL.test(address)) throw new Error(`Not a valid email address: ${input}`);
  return address;
}

/** Rules are exact addresses or "*@domain" (exact domain match, no subdomains). */
export function isAllowed(address: string, rules: readonly string[]): boolean {
  const addr = normalizeAddress(address);
  const domain = addr.slice(addr.lastIndexOf('@') + 1);
  return rules.some((rule) => {
    const r = rule.trim().toLowerCase();
    return r.startsWith('*@') ? domain === r.slice(2) : addr === r;
  });
}

export function assertAllowed(recipients: readonly string[], rules: readonly string[]): void {
  const blocked = recipients.filter((r) => !isAllowed(r, rules));
  if (blocked.length > 0) throw new RecipientNotAllowedError(blocked);
}
