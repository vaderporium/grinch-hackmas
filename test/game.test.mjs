import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeReport } from '../decoy/read-email.mjs';
import { checkReport } from '../src/report.mjs';
import { makeVillain, makeScamtaClaus } from '../src/villain.mjs';
import { startFight, answer, choicesFor, namedTricks } from '../src/fight.mjs';
import { TRICKS } from '../src/tricks.mjs';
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

test('words that name no trick are always free, and bring up three answers to pick from', () => {
  const fight = startFight(makeVillain(report('sob-story')));
  assert.equal(choicesFor(fight), null);
  for (const words of ['hmm', 'I have no idea']) assert.equal(answer(fight, words).result, 'hint');
  assert.equal(fight.cocoa, 3);
  assert.deepEqual(fight.fellFor, []);
  const choices = choicesFor(fight);
  assert.equal(choices.length, 3);
  const right = choices.filter((words) => namedTricks(words).includes(fight.current.id));
  assert.equal(right.length, 1);
  assert.equal(answer(fight, right[0]).result, 'hit');
  assert.equal(choicesFor(fight), null, 'the next trick starts without them');
});

test('naming a trick already spotted is free', () => {
  const fight = startFight(makeVillain(report('sob-story')));
  answer(fight, 'She wants my money!');
  assert.equal(answer(fight, 'She wants my money!').result, 'hint');
  assert.equal(fight.cocoa, 3);
});

test('a trick that got you comes back with answers to pick from', () => {
  const fight = startFight(makeVillain(report('parcel')));
  const trick = fight.current.id;
  answer(fight, WRONG);
  while (fight.current.id !== trick) answer(fight, RIGHT[fight.current.id]);
  assert.equal(choicesFor(fight).length, 3);
});

test('each answer to pick names its own trick and no other', () => {
  for (const [id, trick] of Object.entries(TRICKS)) {
    assert.ok(trick.tell, id);
    assert.deepEqual(namedTricks(trick.pick), [id]);
  }
});

test('anyone could win by picking answers and learning from each miss', () => {
  for (const name of ['parcel', 'prize', 'boss', 'tech-support', 'bank', 'sob-story']) {
    const fight = startFight(makeVillain(report(name)));
    while (fight.status === 'fighting') {
      answer(fight, 'help');
      answer(fight, choicesFor(fight).find((words) => namedTricks(words).includes(fight.current.id)));
    }
    assert.equal(fight.status, 'won', name);
  }
});

test('ordinary ways of putting it are understood', () => {
  const said = {
    urgency: ['trying to make me act fast', 'no time to think', "they want me to panic and do it quickly", 'the clock is ticking'],
    threat: ['trying to frighten me', 'making me afraid', "he's using fear", 'she is warning me of something bad'],
    secrecy: ['wants me to keep quiet', "I can't tell anyone", 'tell nobody'],
    'too-good': ["I didn't win anything", 'nobody gives away free money', 'fake lottery', 'that is unbelievable'],
    'sob-story': ['making me feel bad', 'she wants me to feel sorry for her', 'playing on my kindness', 'fake tears', 'pulling at my heart', 'the violin solo', 'she is acting sad', 'trying to get sympathy', 'emotional blackmail', 'playing with my feelings'],
    'generic-greeting': ["they don't know who I am", 'no name', 'it was sent to everyone'],
    'disguised-link': ['fake website', "don't click it", 'the link goes somewhere else'],
    'reply-elsewhere': ['replies go to somebody else', 'different email address'],
    'risky-attachment': ["don't open the file", 'it has a virus in it', 'dangerous attachment'],
    'asks-for-secrets': ['She wants my money!', "It's a finance scam!!!", 'asking for gift cards', 'they want my password', 'trying to get my bank account', 'phishing for my details'],
  };
  for (const [id, ways] of Object.entries(said)) for (const words of ways) assert.ok(namedTricks(words).includes(id), `${id}: ${words} → ${namedTricks(words)}`);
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
