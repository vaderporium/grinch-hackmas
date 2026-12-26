import { TRICKS } from './tricks.mjs';

const CUPS_OF_COCOA = 3;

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
    hinted: false,
    opening: held.has(current.id)
      ? `${villain.entrance} And look, it is ${TRICKS[current.id].name}! Thou fell for that one last time.`
      : villain.entrance,
    current,
    queue,
  };
}

export function answer(fight, words) {
  if (fight.status !== 'fighting') throw new Error('This fight is over');
  const named = namedTricks(words);
  if (!named.length && !fight.hinted) {
    fight.hinted = true;
    return { result: 'hint', says: `Close, but how does the trick work? ${TRICKS[fight.current.id].hint}` };
  }

  // Any trick still in play counts, not only the one being tried right now.
  const inPlay = [fight.current, ...fight.queue];
  const spotted = named.length <= 2 ? inPlay.find((t) => named.includes(t.id)) : undefined;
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
  fight.current = fight.status === 'fighting' ? fight.queue.shift() : null;
  return {
    result: spotted ? 'hit' : 'miss',
    says: spotted
      ? `KA-JINGLE! Thou hast spotted ${name}! ${lesson}`
      : `Oof! That was ${name}, and it spilled thy cocoa. ${lesson}`,
  };
}

export function namedTricks(words) {
  return Object.keys(TRICKS).filter((id) => TRICKS[id].spot.test(words));
}
