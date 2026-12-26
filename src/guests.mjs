import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as wait } from 'node:timers/promises';
import { readEmail } from '../decoy/read-email.mjs';
import { openCampaign } from './campaign.mjs';
import { handler, json, jsonOf, mustBeOurs, page, Refusal } from './http.mjs';
import { createGame } from './server.mjs';

// Shared by all guests. Everything but `guests` starts again at midnight UTC.
const LIMITS = { guests: 300, decoys: 15, spokenLetters: 15_000, listens: 100 };
const MOST_KEPT_LINES = 500;
const hash = (text) => createHash('sha256').update(text).digest('hex');
const plain = (code) => (typeof code === 'string' ? code : '').toLowerCase().replace(/[^a-z0-9]/g, '');

// The game for visitors who have the passcode. Each one gets a separate campaign and made-up scams only.
// It is never given the owner's inbox or campaign, so it has nothing of theirs to show.
export function createGuestHouse({ passcode, dir, open, tell, speak, listen, limits, wrongCodeDelay = 1000 }) {
  if (plain(passcode).length < 12) throw new Error('The guest passcode needs at least 12 letters or digits');
  const most = { ...LIMITS, ...limits };
  mkdirSync(join(dir, 'games'), { recursive: true, mode: 0o700 });
  const take = allowance(join(dir, 'used.db'));
  const games = new Map();
  const spoken = new Map();

  function speakOnce(line) {
    if (!spoken.has(line)) {
      if (!take('spokenLetters', line.length, most.spokenLetters)) throw new Refusal(429, 'Grin:)ch has shouted himself hoarse today. The words still work!');
      if (spoken.size >= MOST_KEPT_LINES) spoken.delete(spoken.keys().next().value);
      spoken.set(line, speak(line).catch((problem) => { spoken.delete(line); throw problem; }));
    }
    return spoken.get(line);
  }

  function gameFor(id) {
    let special = false;
    return createGame({
      guest: true,
      campaign: openCampaign(fileOf(id)),
      // The samples are our own, so reading one on the main machine is safe when the decoys run out.
      async open(email, { onStep }) {
        special = take('decoys', 1, most.decoys);
        if (special) return open(email, { onStep });
        onStep('Today’s throwaway machines are used up, so this made-up scam is read right here');
        return readEmail(email);
      },
      tell: async (villain, report) => (special ? tell(villain, report) : { ...villain, toldBy: 'prewritten' }),
      speak: async (line) => speakOnce(line),
      async listen(audio, type) {
        if (!take('listens', 1, most.listens)) throw new Refusal(429, 'My ears are full of snow today. Type it instead!');
        return listen(audio, type);
      },
    });
  }

  const fileOf = (id) => join(dir, 'games', `${hash(id)}.db`);

  function guestOf(request) {
    const id = /(?:^|;\s*)__Host-guest=([A-Za-z0-9_-]{43})(?:;|$)/.exec(request.headers.cookie ?? '')?.[1];
    if (!id) return null;
    if (!games.has(id)) {
      if (!existsSync(fileOf(id))) return null;
      games.set(id, gameFor(id));
    }
    return games.get(id);
  }

  async function enter(request) {
    mustBeOurs(request);
    const { code } = await jsonOf(request, 1000);
    if (!timingSafeEqual(Buffer.from(hash(plain(code))), Buffer.from(hash(plain(passcode))))) {
      await wait(wrongCodeDelay);
      throw new Refusal(403, 'That is not the passcode. Snow entry!');
    }
    if (readdirSync(join(dir, 'games')).filter((file) => file.endsWith('.db')).length >= most.guests) {
      throw new Refusal(503, 'The workshop is full. No more room at the grin!');
    }
    const id = randomBytes(32).toString('base64url');
    games.set(id, gameFor(id));
    return json({ welcome: true }, 200, { 'set-cookie': `__Host-guest=${id}; Path=/; Max-Age=1209600; HttpOnly; Secure; SameSite=Strict` });
  }

  const door = handler(async (request, path) => {
    if (request.method === 'GET' && path === '/') return page('door.html');
    if (request.method === 'GET' && path === '/door.js') return page('door.js');
    if (request.method === 'GET' && path === '/style.css') return page('style.css');
    if (path === '/api/enter') return enter(request);
    throw new Refusal(401, 'Passcode first, please');
  });

  return (request, response) => {
    let game = null;
    try {
      game = guestOf(request);
    } catch (problem) {
      console.warn('Could not open a saved game', problem);
    }
    return (game ?? door)(request, response);
  };
}

// Counts what guests use each day in a file, so a restart doesn't reset it.
function allowance(file) {
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE IF NOT EXISTS used (day TEXT, kind TEXT, amount INTEGER NOT NULL, PRIMARY KEY (day, kind))');
  return (kind, amount, most) => {
    const day = new Date().toISOString().slice(0, 10);
    const used = db.prepare('SELECT amount FROM used WHERE day = ? AND kind = ?').get(day, kind)?.amount ?? 0;
    if (used + amount > most) return false;
    db.prepare('INSERT OR REPLACE INTO used (day, kind, amount) VALUES (?, ?, ?)').run(day, kind, used + amount);
    return true;
  };
}

// The plan has room for one live decoy, so everybody waits their turn.
export function oneAtATime(task) {
  let last = Promise.resolve();
  return (...args) => {
    const next = last.then(() => task(...args));
    last = next.catch(() => {});
    return next;
  };
}
