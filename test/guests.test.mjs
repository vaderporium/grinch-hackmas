import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { readEmail } from '../decoy/read-email.mjs';
import { createGuestHouse, oneAtATime } from '../src/guests.mjs';

const CODE = 'jolly-snow-1234';

async function house(t, options = {}) {
  const dir = options.dir ?? mkdtempSync('/tmp/grinch-guests-');
  const used = { decoys: 0, stories: 0, spoken: [], heard: 0 };
  const server = createServer(createGuestHouse({
    passcode: CODE, dir, wrongCodeDelay: 0,
    open: async (email) => { used.decoys += 1; return readEmail(email); },
    tell: async (villain) => { used.stories += 1; return { ...villain, toldBy: 'claude' }; },
    speak: async (line) => { used.spoken.push(line); return Buffer.from('mp3'); },
    listen: async () => { used.heard += 1; return 'hello'; },
    limits: options.limits,
  }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); if (!options.dir) rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  function visitor(cookie = '') {
    const self = {
      get cookie() { return cookie; },
      raw: (path, init = {}) => fetch(base + path, { ...init, headers: { cookie, 'x-grinch': '1', ...init.headers } }),
      get: async (path) => (await self.raw(path)).json(),
      post: async (path, body = {}) => { const r = await self.raw(path, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; },
      async enter(code = CODE) {
        const r = await self.raw('/api/enter', { method: 'POST', body: JSON.stringify({ code }) });
        cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
        return r;
      },
      async play(sample) {
        await self.post('/api/open', { sample });
        let s;
        do { await new Promise((r) => setTimeout(r, 3)); s = await self.get('/api/state'); } while (s.busy);
        return s;
      },
    };
    return self;
  }
  return { dir, used, visitor };
}

test('nothing works without the passcode', async (t) => {
  const { visitor } = await house(t);
  const stranger = visitor();
  assert.match(await (await stranger.raw('/')).text(), /passcode/i);
  for (const path of ['/api/state', '/api/records', '/api/voice/0']) assert.equal((await stranger.raw(path)).status, 401, path);
  for (const path of ['open', 'fight', 'answer', 'listen', 'check']) assert.equal((await stranger.post(`/api/${path}`)).status, 401, path);
  assert.equal((await stranger.enter('wrong')).status, 403);
  assert.equal((await stranger.enter('')).status, 403);
  assert.equal((await stranger.enter(null)).status, 403);
  assert.equal((await visitor('__Host-guest=made-up').raw('/api/state')).status, 401);
});

test('the passcode opens the game, however it is typed', async (t) => {
  const { visitor } = await house(t);
  const guest = visitor();
  const r = await guest.enter(' Jolly Snow 1234 ');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /HttpOnly.*Secure.*SameSite=Strict/);
  assert.match(await (await guest.raw('/')).text(), /id="stage"/);
  assert.equal((await guest.get('/api/state')).guest, true);
});

test('guests can only open made-up scams, and are never shown the inbox', async (t) => {
  const { visitor, used } = await house(t);
  const guest = visitor();
  await guest.enter();
  assert.equal((await guest.post('/api/open', { text: 'my real email' })).status, 403);
  assert.equal((await guest.post('/api/check')).status, 403);
  assert.equal((await guest.post('/api/open', { sample: '../package' })).status, 400);
  assert.equal('inboxAddress' in await guest.get('/api/state'), false);
  assert.equal(used.decoys, 0);
});

test('each guest has their own game', async (t) => {
  const { visitor } = await house(t);
  const [one, two] = [visitor(), visitor()];
  await one.enter();
  await two.enter();
  assert.notEqual(one.cookie, two.cookie);
  await one.play('bank');
  await one.post('/api/fight');
  const other = await two.get('/api/state');
  assert.equal(other.monster, null);
  assert.equal(other.fight, null);
  assert.deepEqual(await two.get('/api/records'), []);
});

test('a game survives a restart, and the cookie itself is not stored', async (t) => {
  const first = await house(t);
  const guest = first.visitor();
  await guest.enter();
  await guest.play('bank');
  const second = await house(t, { dir: first.dir });
  assert.equal((await second.visitor(guest.cookie).get('/api/state')).monster.villain.name, 'Count Overdraftula');
  assert.ok(!readdirSync(first.dir).join().includes(guest.cookie.split('=')[1]));
});

test('after the daily limit the game goes on without decoys or Claude, and says so', async (t) => {
  const { visitor, used, dir } = await house(t, { limits: { decoys: 1 } });
  const [one, two] = [visitor(), visitor()];
  await one.enter();
  await two.enter();
  await one.play('bank');
  const s = await two.play('parcel');
  assert.equal(s.monster.villain.name, 'The Parcel Goblin');
  assert.match(s.steps.join(), /used up/);
  assert.deepEqual([used.decoys, used.stories], [1, 1]);
  const later = await house(t, { dir, limits: { decoys: 1 } });
  await later.visitor(one.cookie).play('boss');
  assert.equal(later.used.decoys, 0, 'a restart does not reset the limit');
});

test('speech has a daily limit, and a line is only paid for once between all guests', async (t) => {
  const { visitor, used } = await house(t, { limits: { spokenLetters: 200, listens: 1 } });
  const [one, two] = [visitor(), visitor()];
  for (const guest of [one, two]) {
    await guest.enter();
    await guest.play('bank');
    await guest.post('/api/fight');
    assert.equal((await guest.raw('/api/voice/0')).status, 200);
  }
  assert.equal(used.spoken.length, 1);
  assert.equal((await one.raw('/api/voice/1')).status, 429);
  assert.equal((await one.raw('/api/listen', { method: 'POST', body: 'a' })).status, 200);
  assert.equal((await two.raw('/api/listen', { method: 'POST', body: 'a' })).status, 429);
  assert.equal(used.heard, 1);
});

test('there is room for only so many guests', async (t) => {
  const { visitor } = await house(t, { limits: { guests: 1 } });
  assert.equal((await visitor().enter()).status, 200);
  assert.equal((await visitor().enter()).status, 503);
});

test('decoys are opened one at a time, even after a failure', async () => {
  let open = 0;
  let most = 0;
  const run = oneAtATime(async (fail) => {
    most = Math.max(most, ++open);
    await new Promise((r) => setTimeout(r, 5));
    open -= 1;
    if (fail) throw new Error('trouble');
  });
  await Promise.allSettled([run(), run(true), run()]);
  assert.equal(most, 1);
});
