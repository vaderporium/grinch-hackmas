import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { makeReport, readEmail } from '../decoy/read-email.mjs';
import { openCampaign } from '../src/campaign.mjs';
import { startFight } from '../src/fight.mjs';
import { checkInbox } from '../src/keeper.mjs';
import { storyteller, dress } from '../src/storyteller.mjs';
import { makeVillain } from '../src/villain.mjs';

const readSample = (n) => readEmail(readFileSync(new URL(`../samples/${n}.eml`, import.meta.url), 'utf8'));
const report = (n) => makeReport(readFileSync(new URL(`../samples/${n}.eml`, import.meta.url), 'utf8'));

function setup(mail, { deleteAfter = false, open, tell = async (villain) => villain, dailyLimit } = {}) {
  const deleted = [];
  const opened = [];
  const campaign = openCampaign(':memory:');
  const inbox = {
    fromOwner: async () => mail.map((name) => ({ message_id: name })),
    read: async (id) => ({ message_id: id, from: 'p@inbox.example', subject: id, text: 'x' }),
    remove: async (id) => deleted.push(id),
  };
  const run = (more) => checkInbox({
    inbox, campaign, tell, deleteAfter, dailyLimit, ...more,
    open: open ?? (async (email) => { const name = /=\?utf-8\?B\?(.+)\?=/.exec(email)[1]; const id = Buffer.from(name, 'base64').toString(); opened.push(id); return readSample(id); }),
  });
  return { run, campaign, deleted, opened, inbox };
}

test('each new email becomes one monster, oldest first, and is never opened twice', async () => {
  const s = setup(['bank', 'parcel']);
  assert.deepEqual((await s.run()).map((m) => m.villain.name), ['The Parcel Goblin', 'Count Overdraftula']);
  assert.deepEqual(await s.run(), []);
  assert.deepEqual(s.opened, ['parcel', 'bank']);
  assert.equal(s.campaign.nextMonster().villain.name, 'The Parcel Goblin');
});

test('a monster waits until its fight is over', async () => {
  const s = setup(['parcel']);
  await s.run();
  const monster = s.campaign.nextMonster();
  s.campaign.monsterFought(monster.id);
  assert.equal(s.campaign.nextMonster(), null);
});

test('a harmless email is remembered but makes no monster', async () => {
  const s = setup(['real-reminder']);
  assert.equal((await s.run())[0].villain, null);
  assert.equal(s.campaign.nextMonster(), null);
  assert.deepEqual(await s.run(), []);
});

test('emails are only deleted when deleting is switched on, and only after saving', async () => {
  const off = setup(['parcel']);
  await off.run();
  assert.deepEqual(off.deleted, []);
  const on = setup(['parcel'], { deleteAfter: true });
  await on.run();
  assert.deepEqual(on.deleted, ['parcel']);
});

test('the record keeps the words, the scam signs and the game text', async () => {
  const s = setup(['tech-support']);
  await s.run();
  const [record] = s.campaign.records();
  assert.ok(record.original.subject && record.original.text.length > 50);
  assert.ok(record.report.signs.length);
  assert.ok(record.villain.entrance);
});

test('an email too long to record in full is not deleted', async () => {
  const s = setup(['parcel'], { deleteAfter: true, open: async () => { const read = readSample('parcel'); read.original.cut = true; return read; } });
  await s.run();
  await s.run();
  assert.deepEqual(s.deleted, []);
});

test('a delete that failed is tried again without opening the email twice', async () => {
  const s = setup(['parcel']);
  await s.run();
  s.inbox.remove = async () => { throw new Error('mail trouble'); };
  await s.run({ deleteAfter: true });
  s.inbox.remove = async (id) => s.deleted.push(id);
  await s.run({ deleteAfter: true });
  assert.deepEqual(s.deleted, ['parcel']);
  assert.deepEqual(s.opened, ['parcel']);
});

test('an email read before records existed is not deleted', async () => {
  const s = setup(['parcel'], { deleteAfter: true });
  s.campaign.saveMonster('parcel', makeVillain(report('parcel')), {});
  await s.run();
  assert.deepEqual(s.deleted, []);
});

test('an email the decoy cannot read is kept, and given up on after three tries', async () => {
  let tries = 0;
  const s = setup(['parcel'], { deleteAfter: true, open: async () => { tries += 1; throw new Error('decoy trouble'); } });
  for (let i = 0; i < 5; i++) await s.run();
  assert.equal(tries, 3);
  assert.deepEqual(s.deleted, []);
});

test('stops at the daily limit so a flood of mail cannot run up a bill', async () => {
  const s = setup(['bank', 'prize', 'parcel'], { dailyLimit: 2 });
  assert.equal((await s.run()).length, 2);
  assert.equal((await s.run()).length, 0);
});

const villain = () => makeVillain(report('parcel'));
const lines = (v) => ({ entrance: 'Lo! The Goblin!', attacks: v.tricks.map((t) => ({ trick: t.id, line: `Zing ${t.id}` })), victory: 'Drat!', defeat: 'Ha!' });

async function fakeClaude(t, reply) {
  const asked = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    asked.push({ url: req.url, body: JSON.parse(body) });
    const { status = 200, ...message } = reply;
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', usage: { input_tokens: 1, output_tokens: 1 }, ...message }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  return { asked, gateway: `http://127.0.0.1:${server.address().port}` };
}
const says = (value) => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: JSON.stringify(value) }] });

test('Claude writes the lines but cannot change the villain or the rules', async (t) => {
  const v = villain();
  const { gateway, asked } = await fakeClaude(t, says({ ...lines(v), health: 1, name: 'Bob' }));
  const told = await storyteller({ gateway }).tell(v, report('parcel'));
  assert.equal(told.entrance, 'Lo! The Goblin!');
  assert.equal(told.tricks[0].attack, `Zing ${v.tricks[0].id}`);
  assert.equal(told.name, v.name);
  assert.equal(told.health, v.health);
  assert.equal(told.toldBy, 'claude');
  assert.equal('tools' in asked[0].body, false);
  assert.equal(startFight(told).opening, 'Lo! The Goblin!');
});

for (const [name, reply] of [
  ['refuses', { stop_reason: 'refusal', content: [] }],
  ['is cut off', { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"entr' }] }],
  ['is unavailable', { status: 400, type: 'error', error: { type: 'invalid_request_error', message: 'no credit' } }],
]) {
  test(`the prewritten lines are used when Claude ${name}`, async (t) => {
    const { gateway } = await fakeClaude(t, reply);
    const told = await storyteller({ gateway, onProblem: () => {} }).tell(villain(), report('parcel'));
    assert.deepEqual(told, { ...villain(), toldBy: 'prewritten' });
  });
}

test('lines with links, or missing a trick, are not used', () => {
  const v = villain();
  const good = lines(v);
  assert.throws(() => dress(v, { ...good, entrance: 'Visit https://bad.example now' }), /link/);
  assert.throws(() => dress(v, { ...good, attacks: good.attacks.slice(1) }), /missing/);
  assert.throws(() => dress(v, { ...good, defeat: 'x'.repeat(400) }), /long/);
});
