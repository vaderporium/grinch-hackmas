import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeReport } from '../decoy/read-email.mjs';
import { startFight } from '../src/fight.mjs';
import { noteFrom, noteFor } from '../src/scamta.mjs';
import { THEMES } from '../src/tricks.mjs';
import { makeScamtaClaus, makeVillain } from '../src/villain.mjs';

const over = (villain, status) => ({ ...startFight(villain), status });
const parcel = () => makeVillain(makeReport(readFileSync(new URL('../samples/parcel.eml', import.meta.url), 'utf8')));

test('Scamta leaves a note after every fight, won or lost, but not during one', () => {
  assert.equal(noteFrom(startFight(parcel()), 0), null);
  assert.ok(noteFrom(over(parcel(), 'won'), 1).text);
  assert.ok(noteFrom(over(parcel(), 'lost'), 0).text);
  assert.notEqual(noteFrom(over(parcel(), 'won'), 1).text, noteFrom(over(parcel(), 'lost'), 0).text);
});

test('every kind of villain has its own note', () => {
  assert.equal(new Set(THEMES.map(noteFor)).size, THEMES.length);
});

test('he signs with initials until three clues give him away', () => {
  assert.equal(noteFrom(over(parcel(), 'won'), 2).signed, 'S.C.');
  assert.equal(noteFrom(over(parcel(), 'won'), 3).signed, 'Scamta Claus');
});

test('beating Scamta himself gets a last note, and he never says he was sent by anyone', () => {
  const scamta = makeScamtaClaus([]);
  assert.doesNotMatch(scamta.entrance, /S\.C\./);
  assert.match(parcel().entrance, /S\.C\./);
  assert.ok(scamta.victory && scamta.defeat);
  assert.notEqual(noteFrom(over(scamta, 'won'), 3).text, noteFrom(over(scamta, 'lost'), 3).text);
});
