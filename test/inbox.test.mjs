import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { makeReport, parseEmail } from '../decoy/read-email.mjs';
import { inboxClient, toEmail } from '../src/inbox.mjs';

const message = {
  message_id: '<a/b+c@mail.example>', from: 'Player One <player@inbox.example>', subject: 'Fwd: é prize',
  text: 'Please send $100 in gift cards.', html: '<p>Go to <a href="https://bad.example/x">www.good.example</a></p><img src="https://bad.example/p.gif">',
  attachments: [{ filename: 'tool.exe', content_type: 'application/octet-stream', size: 5 }],
};

test('rebuilds an email the decoy can read', () => {
  const mail = parseEmail(toEmail(message));
  assert.equal(mail.subject, 'Fwd: é prize');
  assert.equal(mail.fromDomain, 'inbox.example');
  assert.match(mail.text, /\$100 in gift cards/);
  assert.equal(mail.links[0].disguised, true);
  assert.deepEqual(mail.attachments, [{ type: 'exe', risky: true }]);
  assert.equal(mail.imagesRemoved, 1);
});

test('keeps a different reply address', () => {
  const ids = makeReport(toEmail({ ...message, reply_to: ['x@elsewhere.example'] })).signs.map((s) => s.id);
  assert.ok(ids.includes('reply-elsewhere'));
});

test('a subject or file name cannot smuggle in headers', () => {
  const mail = toEmail({ ...message, subject: 'hi\r\nX-Grinch-Sample: made-up', attachments: [{ filename: 'a"\r\nReply-To: x@y.example' }] });
  assert.equal(parseEmail(mail).madeUp, false);
  assert.equal(parseEmail(mail).replyDomain, '');
});

test('text that looks like a part boundary stays text', () => {
  assert.match(parseEmail(toEmail({ ...message, text: '--grinch\n\n--grinch--\nstill here' })).text, /still here/);
});

test('only mail from the owner is picked up, newest first', async (t) => {
  const asked = [];
  const server = createServer((req, res) => {
    asked.push(req.url);
    res.end(JSON.stringify(req.url.includes('/messages/') ? message : { messages: [
      { message_id: '<spoof>', from: 'player@inbox.example <crook@bad.example>' },
      { message_id: message.message_id, from: message.from },
      { message_id: '<old>', from: message.from },
    ] }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const inbox = inboxClient({ gateway: `http://127.0.0.1:${server.address().port}/v0`, inbox: 'g@agentmail.example', owner: 'Player@inbox.example' });
  assert.deepEqual((await inbox.fromOwner()).map((m) => m.message_id), [message.message_id, '<old>']);
  assert.equal((await inbox.read(message.message_id)).subject, message.subject);
  assert.match(asked.at(-1), /messages\/%3Ca%2Fb%2Bc%40mail\.example%3E$/);
});
