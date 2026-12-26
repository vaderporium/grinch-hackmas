import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { checkReading } from './report.mjs';

export const TEMPLATE = 'grinch-decoy-template';
export const READER_PATH = '/opt/grinch/read-email.mjs';
export const READER = readFileSync(new URL('../decoy/read-email.mjs', import.meta.url));
// Named after the reader's contents, so a decoy never runs an out-of-date reader.
export const TEMPLATE_CHECKPOINT = `reader-${createHash('sha256').update(READER).digest('hex').slice(0, 12)}`;

const PROBE = 'if curl -sS -m 5 -o /dev/null https://example.com 2>/dev/null; then echo online; else echo offline; fi';

// Opens one email in a throwaway Sprite that can't reach the internet, then destroys it.
// The email is only handed over once the block has been checked.
export async function openInDecoy(client, email, { onStep = () => {} } = {}) {
  const decoy = `grinch-decoy-${randomBytes(4).toString('hex')}`;
  let forked = false;
  try {
    onStep(`Forking ${decoy}`);
    await client.fork(TEMPLATE, TEMPLATE_CHECKPOINT, decoy);
    forked = true;

    const rules = await client.networkRules(decoy);
    if (rules.length !== 1 || rules[0].domain !== '*' || rules[0].action !== 'deny') {
      throw new Error('The decoy’s network is not fully blocked, so it did not get the email');
    }
    if ((await client.run(decoy, ['sh', '-c', PROBE])).trim() !== 'offline') {
      throw new Error('The decoy could get online, so it did not get the email');
    }
    onStep('Outbound network is blocked');

    await client.writeFile(decoy, '/tmp/scam.eml', email);
    const reading = checkReading(await client.run(decoy, ['node', READER_PATH, '/tmp/scam.eml']));
    onStep('The email has been read');
    return { decoy, ...reading };
  } finally {
    // If the fork call itself failed, the decoy may still exist, so try anyway.
    try {
      await client.destroy(decoy);
      onStep(`Destroyed ${decoy}`);
    } catch (error) {
      if (forked) throw new Error(`Could not destroy ${decoy}, so destroy it by hand: ${error.message}`);
    }
  }
}
