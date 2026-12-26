// The real check, against Fly.io: opens every sample in its own decoy, one at a time,
// and confirms each decoy is gone afterwards. Run it on the main Sprite.
import { readdirSync, readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { openInDecoy } from '../src/decoy.mjs';
import { spritesClient } from '../src/sprites.mjs';

const client = spritesClient({ token: process.env.SPRITES_TOKEN });
const samples = new URL('../samples/', import.meta.url);
let failed = 0;

for (const file of readdirSync(samples).sort()) {
  const started = Date.now();
  try {
    const { decoy, report } = await openInDecoy(client, readFileSync(new URL(file, samples)));
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    let gone = false;
    for (let i = 0; i < 20 && !gone; i++) {
      gone = !(await client.exists(decoy));
      if (!gone) await wait(500);
    }
    if (!gone) failed += 1;
    console.log(`${gone ? 'ok  ' : 'FAIL'} ${file}: ${report.verdict}, wants ${report.wants.join(', ') || 'nothing'}, ${seconds}s, decoy ${gone ? 'gone' : 'STILL THERE'}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${file}: ${error.message}`);
  }
}
process.exitCode = failed ? 1 : 0;
