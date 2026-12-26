// Runs inside the decoy: a throwaway Sprite with all outbound network blocked.
// It reads an email as text and writes a short report. It never follows a link,
// never opens an attachment, and keeps no personal details in the report.
// The email's own words are returned separately, as plain text, for the player's case file.
// One file and no dependencies, so the decoy needs nothing but Node.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 1_000_000;
const MAX_WORDS = 100_000;
const MAX_DEPTH = 5;
const RISKY_TYPES = new Set(['exe', 'scr', 'js', 'vbs', 'bat', 'cmd', 'msi', 'iso', 'img', 'lnk', 'jar', 'apk', 'dmg', 'pkg',
  'zip', 'rar', '7z', 'html', 'htm', 'svg', 'docm', 'xlsm', 'pptm']);

const PRESSURE = [
  ['urgency', /\b(within \d+ (hours?|minutes?|days?)|immediately|urgent(ly)?|act now|right away|final notice|last chance|today|expires? (soon|tonight))\b/i],
  ['threat', /\b(suspended|destroyed|deleted|terminated|arrest(ed)?|legal action|locked|closed|penalty|prosecuted)\b/i],
  ['secrecy', /\b(confidential|keep this (a )?(secret|private|between)|(don['’]t|do not) tell|tell no one)\b/i],
  ['too-good', /\b(you have won|you['’]ve won|winner|lottery|jackpot|inheritance|free (gift|money)|guaranteed)\b/i],
  ['sob-story', /\b((need|beg(ging)? for|desperate for) your[!.]? help|please help (me|us)|my (family|child|children|mother|father) (is|are|needs?)|(care of|feed|support) my (family|child|children|kids|mother|father)|stranded|homeless|for surgery)\b/i],
  ['generic-greeting', /\bdear (customer|user|winner|friend|sir|madam|account holder|member|client)\b/i],
];

const WANTS = [
  ['card-number', /\b(card (number|details)|credit card|debit card|cvv)\b/i],
  ['password', /\b(password|passcode|pin code|login details|verification code)\b/i],
  ['bank-details', /\b(bank account|account number|sort code|routing number|bank details)\b/i],
  ['gift-cards', /\bgift ?cards?\b/i],
  ['crypto', /\b(bitcoin|crypto(currency)?|ethereum|usdt)\b/i],
  ['id-document', /\b(passport|driv(er|ing)['’]?s? licen[cs]e|social security|national id|identity card)\b/i],
  ['birthday', /\b(date of birth|birthday|birth date)\b/i],
  ['remote-access', /\b(remote access|anydesk|teamviewer|control of your computer)\b/i],
  ['money', /\b(pay|wire|send|transfer)\b[^.!?]{0,40}(\$|£|€|\bfee\b|\bmoney\b|\bpayment\b)/i],
];
const PROMISES_NOT_TO = /\b(never|will not|won['’]t|do not|don['’]t)\s+(ask|request|share|give|send|tell|reveal)\b/i;

const THEMES = [
  ['parcel', /\b(parcel|package|delivery|courier|depot)\b/i],
  ['boss', /\b(boss|in a meeting|at your desk)\b/i],
  ['prize', /\b(won|lottery|prize|jackpot|inheritance)\b/i],
  ['tech-support', /\b(virus|technician|remote access|infected)\b/i],
  ['bank', /\b(bank|account|savings)\b/i],
  ['plea', /\b(your[!.]? help|please help|my family|stranded|charity|donat(e|ion))\b/i],
];

export function readEmail(raw) {
  const mail = parseEmail(raw);
  const text = asWords(mail.everyWord);
  return {
    report: reportOn(mail),
    original: {
      from: asWords(mail.from).slice(0, 300),
      subject: asWords(mail.subject).slice(0, 1000),
      text: text.slice(0, MAX_WORDS),
      cut: text.length > MAX_WORDS || String(raw).length > MAX_BYTES,
    },
  };
}

export const makeReport = (raw) => reportOn(parseEmail(raw));

function reportOn(mail) {
  // Plain-text mail is wrapped at about 75 characters, so a long line runs on into the next.
  const unwrapped = mail.text.replace(/(?<=[^\n]{55})\n(?=\S)/g, ' ');
  const sentences = `${mail.subject}\n${unwrapped}`.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const signs = [];
  const add = (id, evidence) => signs.push({ id, evidence: redact(evidence.slice(0, 1000)).slice(0, 140) });

  for (const [id, pattern] of PRESSURE) {
    const hit = sentences.find((s) => pattern.test(s));
    if (hit) add(id, hit);
  }
  const link = mail.links.find((l) => l.disguised);
  if (link) add('disguised-link', `It says ${link.shown} but goes to ${link.goesTo}`);
  if (mail.replyDomain && mail.replyDomain !== mail.fromDomain) {
    add('reply-elsewhere', `Sent from ${defang(mail.fromDomain)} but replies go to ${defang(mail.replyDomain)}`);
  }
  const attachment = mail.attachments.find((a) => a.risky);
  if (attachment) add('risky-attachment', `It carries a .${attachment.type} file`);

  const asks = sentences.filter((s) => !PROMISES_NOT_TO.test(s) || /\bdon['’]t tell\b/i.test(s));
  const wants = [];
  let ask;
  for (const [id, pattern] of WANTS) {
    const hit = asks.find((s) => pattern.test(s));
    if (!hit) continue;
    wants.push(id);
    ask ??= hit;
  }
  if (wants.length) add('asks-for-secrets', ask);

  const everything = sentences.join('\n');
  return {
    version: 1,
    verdict: signs.length >= 3 || (wants.length && signs.length >= 2) ? 'scam' : signs.length ? 'suspicious' : 'no-tricks-found',
    theme: THEMES.find(([, pattern]) => pattern.test(everything))?.[0] ?? 'mystery',
    senderDomain: defang(mail.fromDomain),
    signs,
    wants,
    links: mail.links.slice(0, 10),
    attachments: mail.attachments,
    imagesRemoved: mail.imagesRemoved,
    madeUp: mail.madeUp,
  };
}

export function parseEmail(raw) {
  const source = String(raw).slice(0, MAX_BYTES).replace(/\r\n?/g, '\n');
  const found = { plain: [], html: [], attachments: [] };
  const headers = walk(source, found, 0);
  const html = readHtml(found.html.join('\n'));
  const text = found.plain.join('\n').trim() || html.text;
  return {
    subject: decodeWords(headers.subject ?? ''),
    from: decodeWords(headers.from ?? ''),
    fromDomain: domainOf(headers.from),
    replyDomain: domainOf(headers['reply-to']),
    text,
    everyWord: html.text && squash(html.text) !== squash(text) ? `${text}\n\n[The web version said]\n${html.text}` : text,
    links: html.links,
    attachments: found.attachments,
    imagesRemoved: html.images,
    madeUp: headers['x-grinch-sample'] === 'made-up',
  };
}

const squash = (text) => text.replace(/\s+/g, '');

function walk(source, found, depth) {
  // A part with no headers starts with its blank line.
  if (depth && source.startsWith('\n')) source = `\n${source}`;
  const split = source.indexOf('\n\n');
  const headers = readHeaders(split < 0 ? source : source.slice(0, split));
  const body = split < 0 ? '' : source.slice(split + 2);
  const type = (headers['content-type'] ?? 'text/plain').toLowerCase();
  const boundary = /boundary="?([^";\n]+)"?/i.exec(headers['content-type'] ?? '')?.[1];

  if (type.startsWith('multipart/') && boundary && depth < MAX_DEPTH) {
    const parts = `\n${body}`.split(`\n--${boundary}`).slice(1);
    for (const part of parts) {
      if (part.startsWith('--')) break;
      walk(part.replace(/^[^\n]*\n/, ''), found, depth + 1);
    }
    return headers;
  }
  const name = /(?:file)?name\*?="?([^";\n]+)"?/i.exec(`${headers['content-disposition'] ?? ''};${headers['content-type'] ?? ''}`)?.[1];
  if (/^attachment/i.test(headers['content-disposition'] ?? '') || name || !type.startsWith('text/')) {
    // The contents are dropped here, still encoded. Only the file type is kept.
    const extension = /\.([a-z0-9]{1,8})\s*$/i.exec(name ?? '')?.[1].toLowerCase() ?? 'unknown';
    found.attachments.push({ type: extension, risky: RISKY_TYPES.has(extension) });
    return headers;
  }
  const charset = /charset="?([\w-]+)/i.exec(type)?.[1] ?? 'utf-8';
  (type.startsWith('text/html') ? found.html : found.plain).push(decodeBody(body, headers['content-transfer-encoding'], charset));
  return headers;
}

function readHeaders(block) {
  const headers = {};
  for (const line of block.replace(/\n[ \t]+/g, ' ').split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] ??= line.slice(colon + 1).trim();
  }
  return headers;
}

function decodeBody(body, encoding = '', charset) {
  if (/base64/i.test(encoding)) return toText(Buffer.from(body, 'base64'), charset);
  if (/quoted-printable/i.test(encoding)) return toText(unquote(body.replace(/=\n/g, '')), charset);
  return body;
}

function unquote(text) {
  return Buffer.concat(text.split(/(=[0-9a-f]{2})/i).map((piece) =>
    /^=[0-9a-f]{2}$/i.test(piece) ? Buffer.from(piece.slice(1), 'hex') : Buffer.from(piece, 'utf8')));
}

function toText(buffer, charset) {
  try {
    return new TextDecoder(charset).decode(buffer);
  } catch {
    return buffer.toString('utf8');
  }
}

function decodeWords(value) {
  return value
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([\w-]+)\?([bq])\?([^?]*)\?=/gi, (_, charset, kind, data) =>
      toText(/b/i.test(kind) ? Buffer.from(data, 'base64') : unquote(data.replace(/_/g, ' ')), charset));
}

// A single left-to-right pass over the tags, so hostile markup can't make it slow.
function readHtml(html) {
  const links = [];
  let images = 0;
  let text = '';
  let hidden = null;
  let link = null;
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf('<', at);
    const words = html.slice(at, open < 0 ? undefined : open);
    if (!hidden) {
      text += words;
      if (link) link.shown += words;
    }
    if (open < 0) break;
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open);
      if (end < 0) break;
      at = end + 3;
      continue;
    }
    const close = html.indexOf('>', open);
    if (close < 0) break;
    const tag = html.slice(open + 1, close);
    at = close + 1;
    const name = /^\/?[a-z0-9]+/i.exec(tag)?.[0].toLowerCase();
    if (hidden) {
      if (name === `/${hidden}`) hidden = null;
    } else if (name === 'style' || name === 'script') {
      hidden = name;
    } else if (name === 'img') {
      images += 1;
    } else if (name === 'a') {
      const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(tag);
      link = { href: href?.[1] ?? href?.[2] ?? href?.[3] ?? '', shown: '' };
    } else if (name === '/a' && link) {
      links.push(link);
      link = null;
    } else if (/^\/?(p|div|br|li|tr|h[1-6])$/.test(name ?? '')) {
      text += '\n';
    }
  }
  return { text: unescapeHtml(text).replace(/[ \t]+/g, ' ').trim(), images, links: links.map(describeLink).filter(Boolean) };
}

function describeLink({ href, shown }) {
  const goes = hostOf(unescapeHtml(href));
  if (!goes) return null;
  const words = unescapeHtml(shown).trim();
  const claims = /^(https?:\/\/|www\.)\S+$|^[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(words) ? hostOf(words) : null;
  return { shown: claims ? defang(claims) : 'words', goesTo: defang(goes), disguised: Boolean(claims) && claims !== goes };
}

function hostOf(address) {
  try {
    const url = new URL(/^[a-z]+:/i.test(address) ? address : `https://${address}`);
    return /^https?:$/.test(url.protocol) ? url.hostname.replace(/^www\./, '') : null;
  } catch {
    return null;
  }
}

function domainOf(address = '') {
  return /@([a-z0-9.-]+)/i.exec(address)?.[1].toLowerCase() ?? '';
}

function defang(host) {
  return host.replace(/\./g, '[.]');
}

function unescapeHtml(text) {
  const names = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return text.replace(/&(?:#(\d{1,7})|(\w{2,6}));/g, (whole, code, name) =>
    code ? (Number(code) <= 0x10ffff ? String.fromCodePoint(Number(code)) : '') : names[name] ?? whole);
}

// Links can't be clicked by accident, and control characters are dropped.
function asWords(text) {
  return text
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\bhttp(s?):\/\/([^\s/]+)/gi, (_, s, host) => `hxxp${s}://${defang(host)}`);
}

function redact(text) {
  return text
    .replace(/\S+@\S+/g, '[address]')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '[link]')
    .replace(/\b\d{1,6}\s+([\w'.-]+\s+){1,4}(street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|court|ct|way)\b.*/gi, '[address]')
    .replace(/\+?\d[\d ().-]{6,}\d/g, '[number]')
    .replace(/\b(dear|hello|hi)\s+((?!customer|user|winner|friend|sir|madam|account|member|client|there)[^\s,]+(\s+[^\s,]+){0,2}),/gi, '$1 [name],');
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(readEmail(readFileSync(process.argv[2] ?? 0, 'utf8'))));
}
