import { readFileSync } from 'node:fs';

const HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
};
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript' };

export class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const json = (value, status = 200, headers = {}) => [status, 'application/json', JSON.stringify(value), headers];

// Only for file names written in the code, never for one that comes from a request.
export const page = (file) => [200, `${TYPES[file.split('.').at(-1)]}; charset=utf-8`, readFileSync(new URL(`../public/${file}`, import.meta.url))];

export async function bodyOf(request, most) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > most) throw new Refusal(413, 'Too big');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function jsonOf(request, most) {
  const body = (await bodyOf(request, most)).toString();
  try {
    return JSON.parse(body || '{}') ?? {};
  } catch {
    throw new Refusal(400, 'Not JSON');
  }
}

// A page on another site can't add this header without permission, so it can't act for the player.
export function mustBeOurs(request) {
  if (request.method !== 'POST' || request.headers['x-grinch'] !== '1') throw new Refusal(403, 'Not from here');
}

// `route(request, path)` returns [status, type, body, headers].
export const handler = (route) => async (request, response) => {
  let reply;
  try {
    reply = await route(request, new URL(request.url, 'http://game').pathname);
  } catch (problem) {
    if (!(problem instanceof Refusal)) console.warn(problem);
    reply = problem instanceof Refusal ? json({ error: problem.message }, problem.status) : json({ error: 'Something fell off the sleigh' }, 500);
  }
  const [status, type, body, headers] = reply;
  response.writeHead(status, { ...HEADERS, 'content-type': type, ...headers });
  response.end(body);
};
