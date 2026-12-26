import { TRICKS, WANTS } from './tricks.mjs';

const CAST = {
  parcel: ['The Parcel Goblin', 'Hoarder of Held Deliveries'],
  prize: ['Baron Von Jackpot', 'Lord of the Lottery Thou Never Entered'],
  boss: ['The Bossquerade', 'Middle Manager of Mischief'],
  'tech-support': ['The Helpless Desk', 'Keeper of the Imaginary Virus'],
  bank: ['Count Overdraftula', 'Drainer of Accounts'],
  plea: ['Madame Boo-Hoo-Ho-Ho', 'Soloist of the World’s Tiniest Violin'],
  mystery: ['The Fruitcake of Unknown Origin', 'Nobody Ordered It, Everybody Got One'],
};

export function makeVillain(report) {
  if (!report.signs.length) return null;
  const [name, title] = CAST[report.theme];
  const demand = report.wants.length ? `thy ${listOf(report.wants.map((w) => WANTS[w]))}` : 'thy unquestioning trust';
  const made = villain(report.theme, name, title, report.signs, demand);
  return { ...made, entrance: `${made.entrance} The gift tag says “Wrapped by the S-elvish Scanners, with love from S.C.” Oh deer!` };
}

export function makeScamtaClaus(grudges) {
  const evidence = Object.fromEntries(grudges.map((g) => [g.trick, `This one fooled you ${g.times === 1 ? 'once' : `${g.times} times`}.`]));
  const favourites = ['disguised-link', 'urgency', 'asks-for-secrets', 'too-good', 'threat'];
  const tricks = [...new Set([...grudges.map((g) => g.trick), ...favourites])];
  const scamta = villain('scamta', 'Scamta Claus', 'He Knows When You Are Clicking',
    tricks.map((id) => ({ id, evidence: evidence[id] ?? 'An old favourite from his sack.' })), 'everything on thy list, and thy list');
  return {
    ...scamta,
    entrance: 'Sleigh bells! Soot! A smell of peppermint and fraud! It was him all along! Behold SCAMTA CLAUS, who demands everything on thy list, and thy list! His S-elvish Scanners cheer him on!',
    victory: 'No, no, NO-EL! I have been sleighed! Quick, S-elvish Scanners, to the get-a-sleigh car!',
    defeat: 'Ho ho ho! Down the chimney, through thy inbox, and I accept ALL thy cookies!',
  };
}

function villain(theme, name, title, signs, demand) {
  return {
    theme,
    name,
    title,
    demand,
    entrance: `Behold, ${name}, ${title}, who demands ${demand}!`,
    health: signs.length,
    tricks: signs.map(({ id, evidence }) => ({ id, evidence, attack: TRICKS[id].attack })),
  };
}

function listOf(items) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
