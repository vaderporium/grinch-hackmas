// Installs the email reader in the template Sprite, blocks its network and checkpoints it.
// Run it again after changing decoy/read-email.mjs. Needs SPRITES_TOKEN with full access.
// Set the spend limit on the template once, in the dashboard or with `fly sprites spend-limit`.
import { READER, READER_PATH, TEMPLATE, TEMPLATE_CHECKPOINT } from '../src/decoy.mjs';
import { spritesClient } from '../src/sprites.mjs';

const client = spritesClient({ token: process.env.SPRITES_TOKEN });
if (!(await client.exists(TEMPLATE))) await client.create(TEMPLATE);
await client.blockNetwork(TEMPLATE);
await client.writeFile(TEMPLATE, READER_PATH, READER);
await client.checkpoint(TEMPLATE, TEMPLATE_CHECKPOINT);
console.log(`${TEMPLATE} is ready at checkpoint ${TEMPLATE_CHECKPOINT}`);
