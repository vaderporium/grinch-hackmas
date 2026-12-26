import { TRICKS } from './tricks.mjs';

const CUPS_OF_COCOA = 3;
const MOST_AT_ONCE = 3;
const CHEERS = ['Thou SLEIGHED it!', 'KA-JINGLE!', 'Tree-mendous!', 'Fir-real, well done!', 'Un-frost-gettable!'];
const GROANS = ['Snow, snow, snow!', 'Oh deer!', 'Icy what went wrong!'];

// Each round the villain tries one trick from the real email. Name a trick to land a hit.
export function startFight(villain, grudges = []) {
  const held = new Set(grudges.map((g) => g.trick));
  const queue = [...villain.tricks.filter((t) => held.has(t.id)), ...villain.tricks.filter((t) => !held.has(t.id))];
  const current = queue.shift();
  return {
    villain,
    health: villain.health,
    cocoa: CUPS_OF_COCOA,
    status: 'fighting',
    fellFor: [],
    stuck: false,
    opening: held.has(current.id)
      ? `${villain.entrance} And look, it is ${TRICKS[current.id].name}! Thou fell for that one last time.`
      : villain.entrance,
    current,
    queue,
  };
}

export function answer(fight, words) {
  if (fight.status !== 'fighting') throw new Error('This fight is over');
  // Any trick still in play counts, not only the one being tried right now.
  const inPlay = [fight.current, ...fight.queue];
  const spottedBefore = fight.villain.tricks.filter((t) => !inPlay.some((other) => other.id === t.id)).map((t) => t.id);
  const all = namedTricks(words);
  const named = all.filter((id) => !spottedBefore.includes(id));
  // Only naming a wrong trick costs cocoa. Not being understood, or repeating a right answer, never does.
  if (!named.length) {
    fight.stuck = true;
    return {
      result: 'hint',
      says: all.length ? 'True, but thou hast caught that one already! What is this new trick?' : 'I am at a frost for words, but thy cocoa is safe! Which of these is it?',
    };
  }

  const spotted = named.length <= MOST_AT_ONCE ? inPlay.find((t) => named.includes(t.id)) : undefined;
  if (spotted) {
    fight.queue = inPlay.filter((t) => t !== spotted);
    fight.health -= 1;
    if (fight.health === 0) fight.status = 'won';
  } else {
    if (!fight.fellFor.includes(fight.current.id)) fight.fellFor.push(fight.current.id);
    fight.queue = [...fight.queue, fight.current];
    fight.cocoa -= 1;
    if (fight.cocoa === 0) fight.status = 'lost';
  }
  const { name, lesson } = TRICKS[(spotted ?? fight.current).id];
  fight.stuck = false;
  fight.current = fight.status === 'fighting' ? fight.queue.shift() : null;
  return {
    result: spotted ? 'hit' : 'miss',
    says: spotted
      ? `${CHEERS[fight.health % CHEERS.length]} Thou hast spotted ${name}! ${lesson}`
      : `${GROANS[fight.cocoa % GROANS.length]} That was ${name}, and it spilled thy cocoa. ${lesson}`,
  };
}

// Three answers to tap, one of them right, once the player is stuck or has fallen for this trick before.
export function choicesFor(fight) {
  if (!fight.current || !(fight.stuck || fight.fellFor.includes(fight.current.id))) return null;
  const used = new Set(fight.villain.tricks.map((t) => t.id));
  const others = Object.keys(TRICKS).filter((id) => id !== fight.current.id);
  const wrong = [...others.filter((id) => !used.has(id)), ...others.filter((id) => used.has(id))].slice(0, 2);
  return Object.keys(TRICKS).filter((id) => id === fight.current.id || wrong.includes(id)).map((id) => TRICKS[id].pick);
}

export function namedTricks(words) {
  return Object.keys(TRICKS).filter((id) => TRICKS[id].spot.test(words));
}
