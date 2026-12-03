// Compares expected vs. received webhook events for the latest scenario run.

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadConfig } from '../src/config.ts';
import { EventStore } from '../src/event-store.ts';

interface RunFile {
  runId: string;
  results: { name: string; to: string; expect: string; result: { ok: boolean; id?: string; error?: string } }[];
}

async function main() {
  const config = loadConfig({ ...process.env, DRY_RUN: '1' });
  const runs = (await readdir(config.dataDir).catch(() => [])).filter((f) => f.startsWith('run-')).sort();
  const latest = runs.at(-1);
  if (!latest) {
    console.log('No runs yet. Run: npm run send:scenarios');
    return;
  }
  const run = JSON.parse(await readFile(join(config.dataDir, latest), 'utf8')) as RunFile;
  const store = new EventStore(config.dataDir);

  console.log(`Run ${run.runId}\n`);
  for (const r of run.results) {
    if (!r.result.ok || !r.result.id) {
      console.log(`${r.name.padEnd(11)} send failed: ${r.result.error}`);
      continue;
    }
    const events = await store.byEmailId(r.result.id);
    const types = events.map((e) => e.type);
    const status = types.includes(r.expect) ? 'OK     ' : 'MISSING';
    console.log(`${r.name.padEnd(11)} ${status} expected ${r.expect.padEnd(17)} saw [${types.join(', ') || 'nothing'}]  id=${r.result.id}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
