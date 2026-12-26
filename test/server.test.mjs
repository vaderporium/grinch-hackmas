import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readEmail } from '../decoy/read-email.mjs';
import { openCampaign } from '../src/campaign.mjs';
import { createGame } from '../src/server.mjs';

async function game(t, options = {}) {
  const spoken = [];
  const campaign = options.campaign ?? openCampaign(':memory:');
  const server = createServer(createGame({
    campaign,
    inboxAddress: 'grin@inbox.example',
    inbox: { fromOwner: async () => [], read: async () => ({}), remove: async () => {} },
    open: options.open ?? (async (email, { onStep }) => { onStep('Outbound network is blocked'); return readEmail(email); }),
    tell: async (villain) => villain,
    speak: async (line) => { spoken.push(line); return Buffer.from('mp3'); },
    listen: async (audio) => `heard ${audio.length} bytes`,
  }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { 'x-grinch': '1', 'content-type': 'application/json' };
  const post = async (path, body = {}) => { const r = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  const state = async () => (await fetch(`${base}/api/state`)).json();
  const idle = async () => { let s; do { s = await state(); await new Promise((r) => setTimeout(r, 5)); } while (s.busy); return s; };
  return { base, post, state, idle, spoken, campaign };
}

test('a sample email becomes a monster with a reveal, then a fight', async (t) => {
  const g = await game(t);
  await g.post('/api/open', { sample: 'bank' });
  const s = await g.idle();
  assert.equal(s.monster.villain.name, 'Count Overdraftula');
  assert.equal(s.monster.report.verdict, 'scam');
  assert.equal(s.fight, null);
  const started = await g.post('/api/fight');
  assert.equal(started.fight.cocoa, 3);
  assert.match(started.fight.says, /Behold/);
});

test('the page is told the attack and the evidence, but not the answer', async (t) => {
  const g = await game(t);
  await g.post('/api/open', { sample: 'bank' });
  await g.idle();
  const { fight } = await g.post('/api/fight');
  assert.ok(fight.attack && fight.evidence);
  assert.doesNotMatch(JSON.stringify(fight), /"id"|urgency|disguised-link/);
  assert.ok(fight.tell);
  assert.equal(fight.choices, null);
  assert.equal((await g.post('/api/answer', { words: 'no idea' })).fight.choices.length, 3);
});

test('losing leaves the monster for a rematch, and the grudge is remembered', async (t) => {
  const g = await game(t);
  await g.post('/api/open', { sample: 'bank' });
  await g.idle();
  await g.post('/api/fight');
  let r;
  for (let i = 0; i < 3; i++) r = await g.post('/api/answer', { words: 'it is a sob story' });
  assert.equal(r.fight.status, 'lost');
  assert.equal(r.fight.note.signed, 'S.C.');
  assert.equal(r.fight.voiceParts, 3, 'the note is read aloud too');
  const s = await g.state();
  assert.equal(s.monster.villain.name, 'Count Overdraftula');
  assert.equal(s.grudges, 3);
  assert.match((await g.post('/api/fight')).fight.says, /last time/);
});

test('a fight survives a restart', async (t) => {
  const g = await game(t);
  await g.post('/api/open', { sample: 'bank' });
  await g.idle();
  await g.post('/api/fight');
  await g.post('/api/answer', { words: 'it is a sob story' });
  const again = await game(t, { campaign: g.campaign });
  assert.equal((await again.state()).fight.cocoa, 2);
});

test('Grin:)ch speaks only his own lines, one part at a time', async (t) => {
  const g = await game(t);
  await g.post('/api/open', { sample: 'bank' });
  await g.idle();
  assert.equal((await fetch(`${g.base}/api/voice/0`)).status, 404);
  const { fight } = await g.post('/api/fight');
  assert.equal(fight.voiceParts, 2);
  const audio = await fetch(`${g.base}/api/voice/0?say=anything`);
  assert.equal(audio.headers.get('content-type'), 'audio/mpeg');
  await fetch(`${g.base}/api/voice/1`);
  assert.deepEqual(g.spoken, [fight.says, fight.attack]);
  await fetch(`${g.base}/api/voice/0`);
  assert.equal(g.spoken.length, 2, 'the same line is only paid for once');
  assert.equal((await fetch(`${g.base}/api/voice/2`)).status, 404);
});

test('speech is turned into words', async (t) => {
  const g = await game(t);
  const r = await fetch(`${g.base}/api/listen`, { method: 'POST', headers: { 'x-grinch': '1', 'content-type': 'audio/mp4' }, body: 'abc' });
  assert.deepEqual(await r.json(), { words: 'heard 3 bytes' });
});

test('case files can be read back', async (t) => {
  const g = await game(t);
  await g.post('/api/open', { sample: 'bank' });
  await g.idle();
  const [record] = await (await fetch(`${g.base}/api/records`)).json();
  assert.equal(record.villain.name, 'Count Overdraftula');
  assert.ok(record.original.text);
});

test('other websites cannot press the buttons', async (t) => {
  const g = await game(t);
  const r = await fetch(`${g.base}/api/open`, { method: 'POST', body: '{"sample":"bank"}' });
  assert.equal(r.status, 403);
  assert.equal((await g.state()).busy, false);
});

test('only one email is opened at a time', async (t) => {
  let finish;
  const g = await game(t, { open: () => new Promise((r) => { finish = () => r(readEmail('')); }) });
  await g.post('/api/open', { sample: 'bank' });
  assert.equal((await g.post('/api/open', { sample: 'prize' })).status, 409);
  await new Promise((r) => setTimeout(r, 10));
  finish();
  assert.match((await g.idle()).notice, /no tricks/i);
});

test('a decoy failure is reported plainly', async (t) => {
  const g = await game(t, { open: async () => { throw new Error('decoy trouble'); } });
  await g.post('/api/open', { sample: 'bank' });
  assert.match((await g.idle()).notice, /could not/i);
});

test('bad requests are refused', async (t) => {
  const g = await game(t);
  assert.equal((await g.post('/api/open', { sample: '../package' })).status, 400);
  assert.equal((await g.post('/api/open', {})).status, 400);
  assert.equal((await g.post('/api/open', { text: 'x'.repeat(200_001) })).status, 400);
  assert.equal((await g.post('/api/answer', { words: 'hi' })).status, 409);
  assert.equal((await g.post('/api/fight')).status, 409);
  assert.equal((await g.post('/api/fight', { scamta: true })).status, 409);
  assert.equal((await fetch(`${g.base}/../package.json`)).status, 404);
  assert.equal((await fetch(`${g.base}/%2e%2e/package.json`)).status, 404);
});

test('the page is served with a strict content policy', async (t) => {
  const g = await game(t);
  const r = await fetch(g.base);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Grin:\)ch/);
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
});
