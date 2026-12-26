import { toEmail } from './inbox.mjs';
import { makeVillain } from './villain.mjs';

// Turns each new email into a waiting monster, one at a time, because only one decoy fits the plan.
export async function checkInbox({ inbox, open, tell, campaign, deleteAfter = false, dailyLimit = 20, onProblem = () => {} }) {
  const made = [];
  for (const { message_id: id } of (await inbox.fromOwner()).reverse()) {
    if (campaign.finishedWith(id)) continue;
    if (campaign.emailsToday() >= dailyLimit) {
      onProblem(`Reached today's limit of ${dailyLimit} emails. The rest will wait.`);
      break;
    }
    try {
      const { report } = await open(toEmail(await inbox.read(id)));
      const plain = makeVillain(report);
      const villain = plain && (await tell(plain, report));
      campaign.saveMonster(id, villain);
      made.push({ report, villain });
    } catch (problem) {
      campaign.couldNotRead(id);
      onProblem(`Could not read an email: ${problem.message}`);
      continue;
    }
    if (deleteAfter) {
      await inbox.remove(id).catch((problem) => onProblem(`Read an email but could not delete it: ${problem.message}`));
    }
  }
  return made;
}
