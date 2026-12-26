// The scam tricks the game knows. `spot` is how a player might name the trick in their own words.
export const TRICKS = {
  urgency: {
    name: 'the false hurry',
    attack: 'Tick tock, tinsel-brain! No time to think!',
    hint: 'Hear that ticking? What is the villain doing to thy sense of time?',
    lesson: 'Scams rush you so you act before you check.',
    spot: /\b(rush\w*|hurry\w*|urgen\w*|pressur\w*|deadline|time limit|too fast)\b/i,
  },
  threat: {
    name: 'the empty threat',
    attack: 'Obey, or something DREADFUL happens to thy account!',
    hint: 'The villain growls loudly. What is the villain trying to make thee feel?',
    lesson: 'Scams invent a disaster so fear does the deciding.',
    spot: /\b(threat\w*|scar(e|ing|y)|intimidat\w*|bluff\w*|blackmail\w*)\b/i,
  },
  secrecy: {
    name: 'the hush-hush',
    attack: 'Psst! Tell nobody. Especially nobody sensible.',
    hint: 'Why might the villain not want thy friends to hear of this?',
    lesson: 'Scams want you alone, because a friend would spot them.',
    spot: /\b(secre\w*|hush\w*|isolat\w*|not to tell|don['’]?t tell|confidential)\b/i,
  },
  'too-good': {
    name: 'the impossible gift',
    attack: 'Riches! Heaps of them! For thee, a total stranger!',
    hint: 'Did thou enter any contest? Is this gift believable?',
    lesson: 'You can’t win a contest you never entered.',
    spot: /\b(too good|never entered|unrealistic|fake (prize|gift|win)|no such (prize|thing))\b/i,
  },
  'sob-story': {
    name: 'the violin solo',
    attack: 'Weep for me! WEEP! And then fetch thy wallet!',
    hint: 'Listen to that violin. What is it doing to thy feelings?',
    lesson: 'Scams pull on your kindness. Help people you can check are real.',
    spot: /\b(sob stor(y|ies)|guilt\w*|pity|sympathy|emotion\w*|manipulat\w*|heart ?strings?|fake family)\b/i,
  },
  'generic-greeting': {
    name: 'the nameless greeting',
    attack: 'Greetings, dear… er… customer-shaped person!',
    hint: 'Look at how the letter begins. Does the sender know who thou art?',
    lesson: 'A company you deal with usually knows your name.',
    spot: /\b(my name|generic|greeting|who i am|dear customer)\b/i,
  },
  'disguised-link': {
    name: 'the link in a costume',
    attack: 'Click here! It is DEFINITELY where it says it goes!',
    hint: 'Look where the villain wants thee to click. Is it truly what it says?',
    lesson: 'The words on a link and where it goes are two different things.',
    spot: /\b(link\w*|url|web ?site|web address|domain)\b/i,
  },
  'reply-elsewhere': {
    name: 'the sneaky reply address',
    attack: 'Write back! Thy letter goes… somewhere. Never mind where.',
    hint: 'Look at who sent it, and who would get thine answer.',
    lesson: 'When replies go to a different address, someone is hiding.',
    spot: /\b(reply|replies|sender|return address|email address)\b/i,
  },
  'risky-attachment': {
    name: 'the booby-trapped parcel',
    attack: 'Open my attachment! It is only slightly ticking!',
    hint: 'Something came along with the letter. Should thou open it?',
    lesson: 'Never open a file you did not ask for.',
    spot: /\b(attach\w*|file|download\w*|malware|virus)\b/i,
  },
  'asks-for-secrets': {
    name: 'the greedy question',
    attack: 'Now hand over the goods! It is purely… administrative!',
    hint: 'What does the villain want thee to hand over, and would an honest sender ask?',
    lesson: 'Real companies don’t ask for secrets by email.',
    spot: /\b(never asks?|shouldn['’]?t ask|asking for|wants? (my|me to)|after my|personal (info\w*|details)|private (info\w*|details)|steal\w*)\b/i,
  },
};

export const WANTS = {
  'card-number': 'card number',
  password: 'password',
  'bank-details': 'bank details',
  'gift-cards': 'gift cards',
  crypto: 'cryptocurrency',
  'id-document': 'passport',
  birthday: 'birthday',
  'remote-access': 'computer’s controls',
  money: 'money',
};

export const THEMES = ['parcel', 'prize', 'boss', 'tech-support', 'bank', 'plea', 'mystery'];
