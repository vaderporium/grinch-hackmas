import { toEmail } from './inbox.mjs';
import { makeVillain } from './villain.mjs';

export const DAILY_LIMIT = 20;

// Opens one email in a decoy and saves the monster it makes.
export async function makeMonster(id, email, { open, tell, campaign }) {
  try {
    const { report, original } = await open(email);
    const plain = makeVillain(report);
    const villain = plain && (await tell(plain, report));
    campaign.saveMonster(id, villain, { report, original });
    return { report, villain };
  } catch (problem) {
    campaign.couldNotRead(id);
    throw problem;
  }
}

// Turns each new email into a waiting monster, one at a time, because only one decoy fits the plan.
// Deleting is permanent, so it only happens once the whole email is in the saved record.
export async function checkInbox({ inbox, open, tell, campaign, deleteAfter = false, dailyLimit = DAILY_LIMIT, onProblem = () => {} }) {
  const made = [];
  for (const { message_id: id } of (await inbox.fromOwner()).reverse()) {
    const isNew = !campaign.finishedWith(id);
    if (isNew && campaign.emailsToday() >= dailyLimit) {
      onProblem(`Reached today's limit of ${dailyLimit} emails. The rest will wait.`);
      break;
    }
    try {
      if (isNew) made.push(await makeMonster(id, toEmail(await inbox.read(id)), { open, tell, campaign }));
    } catch (problem) {
      onProblem(`Could not read an email: ${problem.message}`);
      continue;
    }
    if (deleteAfter && campaign.fullyRecorded(id)) {
      await inbox.remove(id).catch((problem) => onProblem(`Read an email but could not delete it: ${problem.message}`));
    }
  }
  return made;
}
