import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { answer, choicesFor } from './fight.mjs';
import { checkInbox, DAILY_LIMIT, makeMonster } from './keeper.mjs';
import { noteFor, noteFrom } from './scamta.mjs';
import { TRICKS } from './tricks.mjs';
import { makeScamtaClaus } from './villain.mjs';

const SAMPLES = ['parcel', 'prize', 'boss', 'tech-support', 'bank', 'sob-story', 'real-reminder'];
const PAGES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/game.js': ['game.js', 'text/javascript; charset=utf-8'],
};
const HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
};

class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// The game for one player. It relies on Fly.io's sign-in: only the owner's account can open its URL.
export function createGame({ campaign, inbox, inboxAddress, open, tell, speak, listen, deleteAfter = false }) {
  let busy = false;
  let steps = [];
  let notice = '';
  let game = campaign.keptFight();
  let voice = [];

  function work(task) {
    if (busy) throw new Refusal(409, 'One email at a time, please');
    busy = true;
    steps = [];
    notice = '';
    const tools = { campaign, tell, open: (email) => open(email, { onStep: (step) => steps.push(step) }) };
    Promise.resolve().then(() => task(tools))
      .catch((problem) => {
        console.warn(problem.message);
        notice = 'Grin:)ch could not open that one. Nothing was lost. Try again in a minute.';
      })
      .finally(() => { busy = false; });
  }

  const actions = {
    check: () => work(async (tools) => {
      const made = await checkInbox({ ...tools, inbox, deleteAfter, onProblem: (problem) => { console.warn(problem); notice = problem; } });
      if (made.length && !made.at(-1).villain) notice = nothingFound;
    }),
    open({ sample, text }) {
      let email;
      if (sample !== undefined) {
        if (!SAMPLES.includes(sample)) throw new Refusal(400, 'No such sample');
        email = readFileSync(new URL(`../samples/${sample}.eml`, import.meta.url), 'utf8');
      } else {
        if (typeof text !== 'string' || !text.trim() || text.length > 200_000) throw new Refusal(400, 'Paste the text of one email');
        email = `Subject: \nContent-Type: text/plain; charset=utf-8\n\n${text}`;
      }
      if (campaign.emailsToday() >= DAILY_LIMIT) throw new Refusal(429, `That is ${DAILY_LIMIT} emails today. Grin:)ch needs a nap.`);
      work(async (tools) => {
        const { villain } = await makeMonster(`page:${randomUUID()}`, email, tools);
        if (!villain) notice = nothingFound;
      });
    },
    fight({ scamta }) {
      if (game?.fight.status === 'fighting') throw new Refusal(409, 'A fight is already on');
      const monster = scamta ? null : campaign.nextMonster();
      if (scamta ? !campaign.scamtaUnlocked() : !monster) throw new Refusal(409, 'Nobody to fight yet');
      const fight = campaign.nextFight(monster?.villain ?? makeScamtaClaus(campaign.grudges()));
      turn({ fight, monsterId: monster?.id ?? null, says: fight.opening, result: null });
    },
    answer({ words }) {
      if (game?.fight.status !== 'fighting') throw new Refusal(409, 'No fight is on');
      if (typeof words !== 'string' || !words.trim() || words.length > 500) throw new Refusal(400, 'Say what the trick is');
      const { fight } = game;
      const { result, says } = answer(fight, words);
      if (fight.status !== 'fighting') {
        campaign.record(fight);
        if (fight.status === 'won' && game.monsterId) campaign.monsterFought(game.monsterId);
      }
      turn({ ...game, says, result });
    },
  };

  function turn(next) {
    game = next;
    voice = [];
    campaign.keepFight(game);
  }

  function lastWords() {
    const { status, villain } = game.fight;
    if (status === 'won') return villain.victory ?? 'Oh, what a brr-utal defeat! Sleighed by a person in slippers! The boss in red will give me the sack!';
    if (status === 'lost') return villain.defeat ?? 'Ho ho HA! Thou hast been frosted! The boss in red sends his chilliest re-gards!';
    return null;
  }

  const note = () => noteFrom(game.fight, campaign.clues().length);

  // Spoken separately, so the first words don't wait for the last.
  const lines = () => [game.says, game.fight.current?.attack, lastWords(), note()?.text].filter(Boolean);

  function state() {
    const monster = campaign.nextMonster();
    return {
      busy, steps, notice, inboxAddress,
      monster: monster && { villain: poster(monster.villain), report: monster.report },
      fight: game && {
        villain: poster(game.fight.villain),
        maxHealth: game.fight.villain.health,
        health: game.fight.health,
        cocoa: game.fight.cocoa,
        status: game.fight.status,
        says: game.says,
        result: game.result,
        attack: game.fight.current?.attack ?? null,
        evidence: game.fight.current?.evidence ?? null,
        tell: game.fight.current ? TRICKS[game.fight.current.id].tell : null,
        choices: choicesFor(game.fight),
        lastWords: lastWords(),
        note: note(),
        voiceParts: lines().length,
      },
      clues: campaign.clues().map((found) => ({ ...found, note: noteFor(found.theme) })),
      grudges: campaign.grudges().length,
      scamtaUnlocked: campaign.scamtaUnlocked(),
    };
  }

  async function route(request, path) {
    if (request.method === 'GET') {
      if (PAGES[path]) {
        const [file, type] = PAGES[path];
        return [200, type, readFileSync(new URL(`../public/${file}`, import.meta.url))];
      }
      if (path === '/api/state') return json(state());
      if (path === '/api/records') return json(campaign.records());
      const part = /^\/api\/voice\/(\d)$/.exec(path)?.[1];
      if (part && game && lines()[part]) {
        const kept = voice;
        kept[part] ??= speak(lines()[part]).catch((problem) => { delete kept[part]; throw problem; });
        return [200, 'audio/mpeg', await kept[part]];
      }
      throw new Refusal(404, 'Nothing here');
    }
    // A page on another site can't add this header without permission, so it can't act for the player.
    if (request.method !== 'POST' || request.headers['x-grinch'] !== '1') throw new Refusal(403, 'Not from here');
    if (path === '/api/listen') {
      return json({ words: await listen(await bodyOf(request, 5_000_000), request.headers['content-type']) });
    }
    const action = path.startsWith('/api/') && Object.hasOwn(actions, path.slice(5)) && actions[path.slice(5)];
    if (!action) throw new Refusal(404, 'Nothing here');
    let input;
    try {
      input = JSON.parse((await bodyOf(request, 500_000)).toString() || '{}');
    } catch (problem) {
      throw problem instanceof Refusal ? problem : new Refusal(400, 'Not JSON');
    }
    action(input ?? {});
    return json(state());
  }

  return async (request, response) => {
    let reply;
    try {
      reply = await route(request, new URL(request.url, 'http://game').pathname);
    } catch (problem) {
      if (!problem.status) console.warn(problem);
      reply = json({ error: problem.status ? problem.message : 'Something fell off the sleigh' }, problem instanceof Refusal ? problem.status : 500);
    }
    const [status, type, body] = reply;
    response.writeHead(status, { ...HEADERS, 'content-type': type });
    response.end(body);
  };
}

const nothingFound = 'No tricks found, so no monster today. That is not a promise that the email is safe.';
const json = (value, status = 200) => [status, 'application/json', JSON.stringify(value)];
const poster = ({ theme, name, title, demand, entrance }) => ({ theme, name, title, demand, entrance });

async function bodyOf(request, most) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > most) throw new Refusal(413, 'Too big');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
