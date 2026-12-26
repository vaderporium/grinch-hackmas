// Checks the inbox every 15 seconds and turns new mail into monsters. Run it on the main Sprite:
//   node scripts/watch-inbox.mjs [minutes]      0, the default, checks once
// It stops by itself, because a watching Sprite can't sleep and costs money.
// Needs SPRITES_TOKEN, AGENTMAIL_GATEWAY, ANTHROPIC_GATEWAY, GRINCH_INBOX and GRINCH_OWNER.
// Set GRINCH_DELETE_MAIL=yes to delete each email for good once its monster is saved.
import { mkdirSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { openCampaign } from '../src/campaign.mjs';
import { openInDecoy } from '../src/decoy.mjs';
import { inboxClient } from '../src/inbox.mjs';
import { checkInbox } from '../src/keeper.mjs';
import { spritesClient } from '../src/sprites.mjs';
import { storyteller } from '../src/storyteller.mjs';

const { SPRITES_TOKEN, AGENTMAIL_GATEWAY, ANTHROPIC_GATEWAY, GRINCH_INBOX, GRINCH_OWNER, GRINCH_DELETE_MAIL } = process.env;
const until = Date.now() + Number(process.argv[2] ?? 0) * 60_000;
const sprites = spritesClient({ token: SPRITES_TOKEN });
const inbox = inboxClient({ gateway: AGENTMAIL_GATEWAY, inbox: GRINCH_INBOX, owner: GRINCH_OWNER });

mkdirSync('data', { recursive: true });
const campaign = openCampaign('data/campaign.db');
const { tell } = storyteller({ gateway: ANTHROPIC_GATEWAY });

do {
  const monsters = await checkInbox({
    inbox,
    campaign,
    tell,
    open: (email) => openInDecoy(sprites, email, { onStep: (step) => console.log(`❄️  ${step}`) }),
    deleteAfter: GRINCH_DELETE_MAIL === 'yes',
    onProblem: console.warn,
  }).catch((problem) => {
    console.warn(problem.message);
    return [];
  });
  for (const { villain } of monsters) {
    console.log(villain ? `👹 ${villain.entrance} (lines: ${villain.toldBy})` : 'No tricks found in that one.');
  }
  if (Date.now() < until) await wait(15_000);
} while (Date.now() < until);
campaign.close();
