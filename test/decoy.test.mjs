import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { makeReport } from '../decoy/read-email.mjs';
import { spritesClient } from '../src/sprites.mjs';
import { openInDecoy } from '../src/decoy.mjs';

const raw = readFileSync(new URL('../samples/parcel.eml', import.meta.url), 'utf8');
const DENY = { rules: [{ domain: '*', action: 'deny' }] };

// A small stand-in for the Sprites API. The real service is checked by scripts/check-decoy.mjs.
async function fakeSprites(t, { policy = DENY, online = false, output, failWrite = false } = {}) {
  const calls = [];
  const sprites = new Set();
  let mail = null;
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const path = new URL(req.url, 'http://x').pathname;
    calls.push(`${req.method} ${path}`);
    const send = (status, data) => { res.writeHead(status); res.end(data === undefined ? '' : JSON.stringify(data)); };
    if (path.endsWith('/fork')) { sprites.add(JSON.parse(body).new_sprite_name); return send(200, { type: 'fork' }); }
    if (path.endsWith('/policy/network')) return send(200, policy);
    if (path.endsWith('/fs/write')) { mail = body; return failWrite ? send(500, { error: 'disk trouble' }) : send(200, {}); }
    if (path.endsWith('/exec')) {
      const { argv } = JSON.parse(body);
      const stdout = argv.join(' ').includes('read-email') ? output ?? JSON.stringify(makeReport(mail)) : online ? 'online' : 'offline';
      return send(200, { type: 'exec', exit_status: 0, stdout, stderr: '' });
    }
    if (req.method === 'DELETE') { sprites.delete(path.split('/').pop()); return send(204); }
    return send(404, { error: 'not found' });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const api = `http://127.0.0.1:${server.address().port}/v1`;
  return { client: spritesClient({ api, token: 'test' }), calls, sprites, mail: () => mail };
}

test('forks a decoy, reads the email in it, and destroys it', async (t) => {
  const s = await fakeSprites(t);
  const { report, decoy } = await openInDecoy(s.client, raw);
  assert.equal(report.verdict, 'scam');
  assert.match(decoy, /^grinch-decoy-/);
  assert.equal(s.sprites.size, 0);
});

for (const [name, options, message] of [
  ['its network is not fully blocked', { policy: { rules: [{ domain: '*.example', action: 'allow' }, ...DENY.rules] } }, /not fully blocked/],
  ['it has no network rules', { policy: { rules: [] } }, /not fully blocked/],
  ['it can still get online', { online: true }, /could get online/],
]) {
  test(`never hands over the email when ${name}`, async (t) => {
    const s = await fakeSprites(t, options);
    await assert.rejects(openInDecoy(s.client, raw), message);
    assert.equal(s.mail(), null);
    assert.equal(s.sprites.size, 0);
  });
}

test('destroys the decoy even when something breaks', async (t) => {
  const s = await fakeSprites(t, { failWrite: true });
  await assert.rejects(openInDecoy(s.client, raw), /disk trouble/);
  assert.equal(s.sprites.size, 0);
});

test('rejects a bad report and still destroys the decoy', async (t) => {
  const s = await fakeSprites(t, { output: '{"verdict":"trust me"}' });
  await assert.rejects(openInDecoy(s.client, raw), /decoy report/i);
  assert.equal(s.sprites.size, 0);
});
