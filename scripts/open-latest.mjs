// Opens the owner's newest email in a decoy and prints the villain. Run it on the main Sprite.
// Needs SPRITES_TOKEN, AGENTMAIL_GATEWAY, GRINCH_INBOX and GRINCH_OWNER.
import { openInDecoy } from '../src/decoy.mjs';
import { inboxClient, toEmail } from '../src/inbox.mjs';
import { spritesClient } from '../src/sprites.mjs';
import { makeVillain } from '../src/villain.mjs';

const { SPRITES_TOKEN, AGENTMAIL_GATEWAY, GRINCH_INBOX, GRINCH_OWNER } = process.env;
const inbox = inboxClient({ gateway: AGENTMAIL_GATEWAY, inbox: GRINCH_INBOX, owner: GRINCH_OWNER });
const [latest] = await inbox.fromOwner();
if (!latest) {
  console.log('No mail from the owner yet.');
} else {
  const email = toEmail(await inbox.read(latest.message_id));
  const { report } = await openInDecoy(spritesClient({ token: SPRITES_TOKEN }), email, { onStep: (step) => console.log(`❄️  ${step}`) });
  console.log(JSON.stringify(report, null, 1));
  console.log(makeVillain(report)?.entrance ?? 'No tricks found.');
}
