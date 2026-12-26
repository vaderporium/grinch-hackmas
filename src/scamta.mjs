// Scamta Claus is behind every scam. He leaves a note after each fight, and each one gives a little more away.
// His helpers are the S-elvish Scanners.
const AFTER_A_WIN = {
  parcel: 'Thou hast returned my Goblin to sender! No matter. My S-elvish Scanners wrap up new scams nightly. That’s a wrap! Ho ho no!',
  prize: 'The Baron was my favourite bauble, and thou hast popped him. Now I have lost my baubles! I make a list, thou knowest. I bill it twice.',
  boss: 'Thou saw through the Bossquerade? In his best tie? My S-elvish Scanners say he got the sack. It is MY sack. It is very roomy.',
  'tech-support': 'Thou unplugged my Helpless Desk! It is snow joke. I shall try turning my S-elvish Scanners off and on again.',
  bank: 'Count Overdraftula was meant to fill my stocking, and now I am in the red. I am always in the red. It is my suit.',
  plea: 'Boo-Hoo is boo-hooing for real now. I dried her tears with my beard. It is a rented beard. Fir-get I said that.',
  mystery: 'Thou beat a FRUITCAKE? That is nuts! I have been re-gifting that one since the first winter. I want it back.',
};
const AFTER_A_LOSS = [
  'Ho ho OH deer! Another name for my Nice-and-Easy list! My S-elvish Scanners send their worst fishes. I mean phishes.',
  'Thy cocoa is spilled and my sleigh is full. Do come back for a re-mitten-match!',
  'I sleigh thee! I see thee when thou art clicking. Sweet dreams, little snowflake!',
];
const FINALE = {
  won: 'Fine! I claus my case. My S-elvish Scanners have gone on strike for better elf care. Thou art on the Wise List now. Tell thy friends how I did it. No, wait. DON’T!',
  lost: 'I told thee I was behind it all! There is no escape claus! Fetch more cocoa. My sack of tricks is patient, and so am I.',
};
const CLUES_TO_NAME_HIM = 3;

export const noteFor = (theme) => AFTER_A_WIN[theme];

export function noteFrom({ status, villain, fellFor }, clues) {
  if (status === 'fighting') return null;
  if (villain.theme === 'scamta') return { text: FINALE[status], signed: 'Scamta Claus' };
  const text = status === 'won' ? noteFor(villain.theme) : AFTER_A_LOSS[(villain.name.length + fellFor.length) % AFTER_A_LOSS.length];
  return { text, signed: clues >= CLUES_TO_NAME_HIM ? 'Scamta Claus' : 'S.C.' };
}
