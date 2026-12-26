// Play one fight in the terminal: npm run play -- samples/parcel.eml [--decoy]
// "next" fights the oldest monster made from the inbox.
import { mkdirSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { makeReport } from '../decoy/read-email.mjs';
import { openCampaign } from '../src/campaign.mjs';
import { openInDecoy } from '../src/decoy.mjs';
import { answer, choicesFor } from '../src/fight.mjs';
import { spritesClient } from '../src/sprites.mjs';
import { TRICKS } from '../src/tricks.mjs';
import { makeScamtaClaus, makeVillain } from '../src/villain.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const say = (line = '') => console.log(line);

if (!file) {
  say('Usage: npm run play -- samples/parcel.eml [--decoy]\n       npm run play -- next\n       npm run play -- scamta');
  process.exit(1);
}

mkdirSync('data', { recursive: true });
const campaign = openCampaign('data/campaign.db');
const waiting = file === 'next' ? campaign.nextMonster() : null;
if (file === 'next' && !waiting) {
  say('No monsters are waiting. Forward an email to Grin:)ch first.');
  process.exit(0);
}
const villain = waiting?.villain ?? (file === 'scamta' ? finalBoss() : makeVillain(await read(file)));
if (!villain) {
  say('No tricks found, so no monster today. That is not a promise that an email is safe.');
  process.exit(0);
}

const fight = campaign.nextFight(villain);
say(`\n🎄 ${fight.opening}\n`);
const input = createInterface({ input: process.stdin });
showTurn();
for await (const words of input) {
  say(`\n${answer(fight, words).says}\n`);
  if (fight.status !== 'fighting') break;
  showTurn();
}
input.close();

if (fight.status === 'fighting') {
  say('Thou hast wandered off. This fight does not count.');
} else {
  campaign.record(fight);
  if (waiting && fight.status === 'won') campaign.monsterFought(waiting.id);
  const lastWords = fight.status === 'won' ? villain.victory : villain.defeat;
  if (lastWords) say(`“${lastWords}”`);
  say(fight.status === 'won' ? `🏆 ${villain.name} is defeated!` : `💀 ${villain.name} wins, and Grin:)ch will remember this.`);
  say(`Clues found: ${campaign.clues().length}.${campaign.scamtaUnlocked() ? ' Scamta Claus awaits: npm run play -- scamta' : ''}`);
}
campaign.close();

function showTurn() {
  say(`${'❤️ '.repeat(fight.health)} ${villain.name}   |   ${'☕ '.repeat(fight.cocoa)} you`);
  say(`“${fight.current.attack}”\n   Evidence: ${fight.current.evidence}`);
  say(`   The tell: ${TRICKS[fight.current.id].tell}`);
  const choices = choicesFor(fight);
  say(choices ? `What is the trick? ${choices.join(' / ')}` : 'What is the trick?');
}

function finalBoss() {
  if (campaign.scamtaUnlocked()) return makeScamtaClaus(campaign.grudges());
  say(`Scamta Claus is hiding. Thou hast ${campaign.clues().length} of 3 clues.`);
  process.exit(0);
}

async function read(path) {
  const email = readFileSync(path);
  if (!args.includes('--decoy')) {
    say('(Reading the email on this machine. Add --decoy to open it in a throwaway Sprite.)');
    return makeReport(email.toString('utf8'));
  }
  return (await openInDecoy(spritesClient({ token: process.env.SPRITES_TOKEN }), email, { onStep: (step) => say(`❄️  ${step}`) })).report;
}
