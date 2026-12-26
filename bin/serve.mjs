// The game page, for one player. Runs on the main Sprite as its web service.
// Needs SPRITES_TOKEN, AGENTMAIL_GATEWAY, ANTHROPIC_GATEWAY, DEEPGRAM_GATEWAY, GRINCH_INBOX and GRINCH_OWNER.
// Set GRINCH_DELETE_MAIL=yes to delete each email for good once its record is saved.
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { openCampaign } from '../src/campaign.mjs';
import { openInDecoy } from '../src/decoy.mjs';
import { inboxClient } from '../src/inbox.mjs';
import { createGame } from '../src/server.mjs';
import { spritesClient } from '../src/sprites.mjs';
import { storyteller } from '../src/storyteller.mjs';
import { voiceBox } from '../src/voice.mjs';

const { SPRITES_TOKEN, AGENTMAIL_GATEWAY, ANTHROPIC_GATEWAY, DEEPGRAM_GATEWAY, GRINCH_INBOX, GRINCH_OWNER, GRINCH_DELETE_MAIL, PORT = 8080 } = process.env;
const sprites = spritesClient({ token: SPRITES_TOKEN });

mkdirSync('data', { recursive: true, mode: 0o700 });
createServer(createGame({
  campaign: openCampaign('data/campaign.db'),
  inbox: inboxClient({ gateway: AGENTMAIL_GATEWAY, inbox: GRINCH_INBOX, owner: GRINCH_OWNER }),
  inboxAddress: GRINCH_INBOX,
  open: (email, options) => openInDecoy(sprites, email, options),
  tell: storyteller({ gateway: ANTHROPIC_GATEWAY }).tell,
  ...voiceBox({ gateway: DEEPGRAM_GATEWAY }),
  deleteAfter: GRINCH_DELETE_MAIL === 'yes',
})).listen(PORT, '0.0.0.0', () => console.log(`Grin:)ch is listening on ${PORT}`));
