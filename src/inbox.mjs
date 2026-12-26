import { randomBytes } from 'node:crypto';

// Reads Grin:)ch's inbox through the AgentMail connector. It never sends mail.
export function inboxClient({ gateway, inbox, owner }) {
  const base = `${gateway}/inboxes/${encodeURIComponent(inbox)}/messages`;
  async function call(path, method = 'GET') {
    const response = await fetch(`${base}${path}`, { method, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`AgentMail: ${response.status} ${(await response.text()).slice(0, 200)}`);
    return method === 'GET' ? response.json() : undefined;
  }
  return {
    // AgentMail leaves out spam and unauthenticated mail by default, so a faked sender doesn't get in.
    async fromOwner() {
      const { messages } = await call('');
      return messages.filter((m) => addressOf(m.from) === owner.toLowerCase());
    },
    read: (id) => call(`/${encodeURIComponent(id)}`),
    remove: (id) => call(`/${encodeURIComponent(id)}`, 'DELETE'),
  };
}

// The connector doesn't offer the original email file, so this rebuilds one from its parts.
// Attachments keep their name only. Their contents are never downloaded.
export function toEmail(message) {
  const boundary = `grinch-${randomBytes(12).toString('hex')}`;
  const line = (value) => String(value ?? '').replace(/[\r\n"]+/g, ' ');
  const base64 = (value) => Buffer.from(value, 'utf8').toString('base64').replace(/(.{76})/g, '$1\n');
  const part = (type, text) => `--${boundary}\nContent-Type: ${type}; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${base64(text)}\n`;
  const replyTo = [message.reply_to ?? []].flat()[0];

  return [
    `From: ${line(message.from)}\n`,
    replyTo ? `Reply-To: ${line(replyTo)}\n` : '',
    `Subject: =?utf-8?B?${Buffer.from(line(message.subject), 'utf8').toString('base64')}?=\n`,
    `MIME-Version: 1.0\nContent-Type: multipart/mixed; boundary="${boundary}"\n\n`,
    message.text ? part('text/plain', message.text) : '',
    message.html ? part('text/html', message.html) : '',
    ...(message.attachments ?? []).map((a) =>
      `--${boundary}\nContent-Type: application/octet-stream\nContent-Disposition: attachment; filename="${line(a.filename)}"\n\n\n`),
    `--${boundary}--\n`,
  ].join('');
}

function addressOf(from = '') {
  return (/<([^<>]*)>\s*$/.exec(from)?.[1] ?? from).trim().toLowerCase();
}
