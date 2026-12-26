import { TRICKS } from './tricks.mjs';

const CUPS_OF_COCOA = 3;

// Each round the villain tries one trick from the real email. Name the trick to land a hit.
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
    opening: held.has(current.id)
      ? `${villain.entrance} And look, it is ${TRICKS[current.id].name}! Thou fell for that one last time.`
      : villain.entrance,
    current,
    queue,
  };
}

export function answer(fight, words) {
  if (fight.status !== 'fighting') throw new Error('This fight is over');
  const trick = fight.current;
  const { name, lesson } = TRICKS[trick.id];
  const named = namedTricks(words);
  const hit = named.includes(trick.id) && named.length <= 2;

  if (hit) {
    fight.health -= 1;
    if (fight.health === 0) fight.status = 'won';
  } else {
    fight.cocoa -= 1;
    if (!fight.fellFor.includes(trick.id)) fight.fellFor.push(trick.id);
    fight.queue.push(trick);
    if (fight.cocoa === 0) fight.status = 'lost';
  }
  fight.current = fight.status === 'fighting' ? fight.queue.shift() : null;
  return {
    result: hit ? 'hit' : 'miss',
    says: hit
      ? `KA-JINGLE! Thou hast spotted ${name}! ${lesson}`
      : `Oof! That was ${name}, and it spilled thy cocoa. ${lesson}`,
  };
}

export function namedTricks(words) {
  return Object.keys(TRICKS).filter((id) => TRICKS[id].spot.test(words));
}
