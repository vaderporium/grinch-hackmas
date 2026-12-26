// The owner's game page, on port 8080. Runs on the main Sprite as its web service, and its URL stays private.
// With GRINCH_GUEST_PASSCODE set, a separate game for guests runs on port 8081, which has its own URL.
// Needs SPRITES_TOKEN, AGENTMAIL_GATEWAY, ANTHROPIC_GATEWAY, DEEPGRAM_GATEWAY, GRINCH_INBOX and GRINCH_OWNER.
// Set GRINCH_DELETE_MAIL=yes to delete each email for good once its record is saved.
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { openCampaign } from '../src/campaign.mjs';
import { openInDecoy } from '../src/decoy.mjs';
import { createGuestHouse, oneAtATime } from '../src/guests.mjs';
import { inboxClient } from '../src/inbox.mjs';
import { createGame } from '../src/server.mjs';
import { spritesClient } from '../src/sprites.mjs';
import { storyteller } from '../src/storyteller.mjs';
import { voiceBox } from '../src/voice.mjs';

const { SPRITES_TOKEN, AGENTMAIL_GATEWAY, ANTHROPIC_GATEWAY, DEEPGRAM_GATEWAY, GRINCH_INBOX, GRINCH_OWNER, GRINCH_DELETE_MAIL, GRINCH_GUEST_PASSCODE, PORT = 8080, GUEST_PORT = 8081 } = process.env;
const sprites = spritesClient({ token: SPRITES_TOKEN });

const shared = {
  open: oneAtATime((email, options) => openInDecoy(sprites, email, options)),
  tell: storyteller({ gateway: ANTHROPIC_GATEWAY }).tell,
  ...voiceBox({ gateway: DEEPGRAM_GATEWAY }),
};

mkdirSync('data', { recursive: true, mode: 0o700 });
createServer(createGame({
  campaign: openCampaign('data/campaign.db'),
  inbox: inboxClient({ gateway: AGENTMAIL_GATEWAY, inbox: GRINCH_INBOX, owner: GRINCH_OWNER }),
  inboxAddress: GRINCH_INBOX,
  ...shared,
  deleteAfter: GRINCH_DELETE_MAIL === 'yes',
})).listen(PORT, '0.0.0.0', () => console.log(`Grin:)ch is listening on ${PORT}`));

if (GRINCH_GUEST_PASSCODE) {
  createServer(createGuestHouse({ ...shared, passcode: GRINCH_GUEST_PASSCODE, dir: 'data/guests' }))
    .listen(GUEST_PORT, '0.0.0.0', () => console.log(`Guests can knock on ${GUEST_PORT}`));
}
