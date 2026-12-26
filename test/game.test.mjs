import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeReport } from '../decoy/read-email.mjs';
import { checkReport } from '../src/report.mjs';
import { makeVillain, makeScamtaClaus } from '../src/villain.mjs';
import { startFight, answer, namedTricks } from '../src/fight.mjs';
import { openCampaign } from '../src/campaign.mjs';

const report = (n) => makeReport(readFileSync(new URL(`../samples/${n}.eml`, import.meta.url), 'utf8'));
const RIGHT = {
  urgency: "you're rushing me", threat: "that's an empty threat", secrecy: 'why the secrecy?',
  'too-good': 'too good to be true', 'generic-greeting': "you don't even know my name",
  'disguised-link': 'that link is fake', 'reply-elsewhere': 'the reply address is different',
  'sob-story': 'she is guilt-tripping me', 'risky-attachment': 'I am not opening that attachment', 'asks-for-secrets': 'a real company never asks for that',
};
const WRONG = 'it is a sob story'; // not in the emails that use it here
const win = (fight) => {
  let turn;
  while (fight.status === 'fighting') turn = answer(fight, RIGHT[fight.current.id]);
  return turn;
};

test('the parcel scam becomes the Parcel Goblin, who demands the card number', () => {
  const v = makeVillain(report('parcel'));
  assert.equal(v.name, 'The Parcel Goblin');
  assert.match(v.entrance, /Behold/);
  assert.match(v.entrance, /card number/);
  assert.equal(v.health, v.tricks.length);
});

test('each theme has a different villain', () => {
  const names = ['parcel', 'prize', 'boss', 'tech-support', 'bank', 'sob-story'].map((n) => makeVillain(report(n)).name);
  assert.equal(new Set(names).size, 6);
});

test('a harmless email makes no villain', () => {
  assert.equal(makeVillain(report('real-reminder')), null);
});

test('naming the trick lands a hit', () => {
  const fight = startFight(makeVillain(report('parcel')));
  const health = fight.health;
  const turn = answer(fight, RIGHT[fight.current.id]);
  assert.equal(turn.result, 'hit');
  assert.equal(fight.health, health - 1);
});

test('naming the wrong trick costs a cocoa and the trick comes back', () => {
  const fight = startFight(makeVillain(report('parcel')));
  const trick = fight.current.id;
  const turn = answer(fight, WRONG);
  assert.equal(turn.result, 'miss');
  assert.equal(fight.cocoa, 2);
  assert.deepEqual(fight.fellFor, [trick]);
  assert.ok(fight.queue.some((t) => t.id === trick));
});

test('spotting another real trick early still lands, and the current one stays', () => {
  const fight = startFight(makeVillain(report('sob-story')));
  const trick = fight.current.id;
  assert.equal(trick, 'sob-story');
  assert.equal(answer(fight, 'She wants my money!').result, 'hit');
  assert.equal(fight.current.id, trick);
  assert.equal(answer(fight, RIGHT[trick]).result, 'hit');
  assert.equal(fight.status, 'won');
});

test('the first vague answer gets a free hint, the second costs a cocoa', () => {
  const fight = startFight(makeVillain(report('sob-story')));
  const turn = answer(fight, "It's a finance scam!!!");
  assert.equal(turn.result, 'hint');
  assert.match(turn.says, /feelings/);
  assert.equal(fight.cocoa, 3);
  assert.deepEqual(fight.fellFor, []);
  assert.equal(answer(fight, 'a bad one').result, 'miss');
  assert.equal(fight.cocoa, 2);
});

test('listing every trick at once does not count as spotting one', () => {
  const fight = startFight(makeVillain(report('parcel')));
  assert.equal(answer(fight, Object.values(RIGHT).join(' ')).result, 'miss');
});

test('spotting everything wins, and three misses lose', () => {
  const winner = startFight(makeVillain(report('boss')));
  win(winner);
  assert.equal(winner.status, 'won');
  const loser = startFight(makeVillain(report('boss')));
  for (let i = 0; i < 3; i++) answer(loser, WRONG);
  assert.equal(loser.status, 'lost');
  assert.throws(() => answer(loser, 'rushing'), /over/);
});

test('every trick can be named in ordinary words', () => {
  for (const [id, words] of Object.entries(RIGHT)) assert.ok(namedTricks(words).includes(id), id);
});

test('a second session brings up a trick you fell for in the first', () => {
  const campaign = openCampaign(':memory:');
  const first = startFight(makeVillain(report('parcel')));
  const trick = first.current.id;
  answer(first, WRONG);
  win(first);
  campaign.record(first);
  const second = campaign.nextFight(makeVillain(report('bank')));
  assert.equal(second.current.id, trick);
  assert.match(second.opening, /last time/i);
});

test('memory survives closing and reopening the campaign', async (t) => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const dir = mkdtempSync('/tmp/grinch-');
  t.after(() => rmSync(dir, { recursive: true }));
  const one = openCampaign(`${dir}/c.db`);
  const fight = startFight(makeVillain(report('prize')));
  answer(fight, WRONG);
  win(fight);
  one.record(fight);
  one.close();
  const two = openCampaign(`${dir}/c.db`);
  assert.equal(two.clues().length, 1);
  assert.equal(two.grudges().length, 1);
  two.close();
});

test('three different villains beaten unlock Scamta Claus, but beating one three times does not', () => {
  const campaign = openCampaign(':memory:');
  const beat = (n) => { const f = startFight(makeVillain(report(n))); win(f); campaign.record(f); };
  beat('parcel'); beat('parcel'); beat('parcel');
  assert.equal(campaign.scamtaUnlocked(), false);
  beat('bank'); beat('boss');
  assert.equal(campaign.scamtaUnlocked(), true);
  const boss = makeScamtaClaus(campaign.grudges());
  assert.equal(boss.name, 'Scamta Claus');
  assert.ok(boss.health >= 5);
  const fight = startFight(boss);
  win(fight);
  assert.equal(fight.status, 'won');
});

test('losing gives no clue', () => {
  const campaign = openCampaign(':memory:');
  const fight = startFight(makeVillain(report('parcel')));
  for (let i = 0; i < 3; i++) answer(fight, WRONG);
  campaign.record(fight);
  assert.deepEqual(campaign.clues(), []);
});

test('an unfinished fight is not recorded', () => {
  const campaign = openCampaign(':memory:');
  assert.throws(() => campaign.record(startFight(makeVillain(report('parcel')))), /unfinished/);
});

test('the main Sprite accepts a good report', () => {
  assert.deepEqual(checkReport(JSON.stringify(report('tech-support'))), report('tech-support'));
});

test('the main Sprite rejects a tampered report', () => {
  const good = report('parcel');
  const bad = [
    'not json', 'null', JSON.stringify({ ...good, theme: '<script>' }), JSON.stringify({ ...good, wants: ['your soul'] }),
    JSON.stringify({ ...good, signs: [{ id: 'made-up-sign', evidence: 'x' }] }),
    JSON.stringify({ ...good, signs: [{ id: 'urgency', evidence: 'x'.repeat(500) }] }),
    JSON.stringify({ ...good, signs: Array(50).fill(good.signs[0]) }),
  ];
  for (const text of bad) assert.throws(() => checkReport(text), /decoy report/i, text.slice(0, 60));
});

test('unknown fields from the decoy are dropped', () => {
  assert.equal('orders' in checkReport(JSON.stringify({ ...report('parcel'), orders: 'obey' })), false);
});
