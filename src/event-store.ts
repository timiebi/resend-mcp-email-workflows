// Append-only JSON Lines store for received webhook events.

import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface StoredEvent {
  /** svix-id header, used to ignore duplicate deliveries. */
  deliveryId: string;
  type: string;
  createdAt: string;
  receivedAt: string;
  emailId?: string;
  to: string[];
  subject?: string;
  tags?: Record<string, string>;
  detail?: unknown;
}

export class EventStore {
  private readonly file: string;
  private seen: Set<string> | undefined;

  constructor(dataDir: string) {
    this.file = join(dataDir, 'events.jsonl');
  }

  async all(): Promise<StoredEvent[]> {
    let raw: string;
    try {
      raw = await readFile(this.file, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw err;
    }
    return raw
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line) as StoredEvent);
  }

  /** Returns false if this delivery was already stored. */
  async add(event: StoredEvent): Promise<boolean> {
    if (!this.seen) this.seen = new Set((await this.all()).map((e) => e.deliveryId));
    if (this.seen.has(event.deliveryId)) return false;
    await mkdir(join(this.file, '..'), { recursive: true });
    await appendFile(this.file, JSON.stringify(event) + '\n', 'utf8');
    this.seen.add(event.deliveryId);
    return true;
  }

  async byEmailId(emailId: string): Promise<StoredEvent[]> {
    return (await this.all()).filter((e) => e.emailId === emailId);
  }

  async byRecipient(address: string): Promise<StoredEvent[]> {
    const a = address.toLowerCase();
    return (await this.all()).filter((e) => e.to.some((t) => t.toLowerCase() === a));
  }
}
