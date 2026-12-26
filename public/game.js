// Everything from an email is shown with textContent, so it can only ever be words.
const FACES = { parcel: '👺📦', prize: '🎰🤑', boss: '👹👔', 'tech-support': '👾💻', bank: '🧛💰', plea: '😭🎻', mystery: '👻❓', scamta: '🎅😈' };
const SAMPLES = { parcel: '📦 Parcel', prize: '🎰 Prize', boss: '👔 Boss', 'tech-support': '💻 Tech support', bank: '💰 Bank', 'sob-story': '🎻 Sob story', 'real-reminder': '🦷 Harmless one' };
const WELCOMES = [
  'Seasoned greetings! Bring me a scam and I shall knit it into a MONSTER! Beware the S-elvish Scanners. Their boss is up to snow good!',
  'One note from this “S.C.” already! He is mint to be behind this! He smells of peppermint. Bring me another scam!',
  'Two notes! A red hat, a rented beard… I am getting Claus-trophobic! One more villain!',
  'It is HIM! SCAMTA CLAUS! He and his S-elvish Scanners sent every last scam! It is the Claus of all our problems! Face him!',
];
const IDLE_AFTER = 10 * 60_000;
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
};

let state = null;
let drawn = '';
let lastScene = '';
let lastTap = Date.now();
let leftFight = false;
let sound = localStorage.getItem('sound') !== 'off';
const speaker = new Audio();

async function call(path, body) {
  const options = body === undefined ? {} : { method: 'POST', headers: { 'x-grinch': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const response = await fetch(`/api/${path}`, options);
  const reply = await response.json();
  if (response.status === 401) location.reload();
  if (!response.ok) throw new Error(reply.error);
  return reply;
}

function complain(problem) {
  $('notice').textContent = problem.message || 'The sleigh lost its signal. Try again.';
  $('notice').hidden = false;
}

async function act(path, body = {}) {
  try {
    show(await call(path, body));
    return true;
  } catch (problem) {
    complain(problem);
    return false;
  }
}

function show(next) {
  state = next;
  const look = JSON.stringify([state, leftFight]);
  if (look === drawn) return;
  drawn = look;
  const { fight, busy, monster, notice } = state;
  const inFight = Boolean(fight) && (fight.status === 'fighting' || !leftFight);
  $('notice').textContent = notice;
  $('notice').hidden = !notice;
  $('says').textContent = inFight ? fight.says
    : busy ? 'Stand back! I am shaking the globe! The S-elvish Scanners cannot reach it in there. Snow way!'
      : monster ? 'Jingle jingle! Somebody nasty is at the door, and the gift tag is signed “S.C.” Icy trouble ahead!'
        : WELCOMES[state.clues.length] ?? WELCOMES.at(-1);
  $('stage').replaceChildren(inFight ? drawFight(fight) : busy ? drawGlobe() : monster ? drawPoster(monster) : drawMail());
  drawTrophies();
  const scene = inFight ? 'fight' : busy ? 'globe' : monster ? 'poster' : 'mail';
  document.body.classList.toggle('in-fight', scene === 'fight');
  if (scene !== lastScene) scrollTo({ top: 0, behavior: 'smooth' });
  lastScene = scene;
}

function drawMail() {
  const paste = el('textarea', { rows: 5, placeholder: 'Paste the words of a scam here', ariaLabel: 'Email text' });
  return el('section', { className: 'card' }, ...[
    state.scamtaUnlocked ? faceScamta() : null,
    el('h2', { textContent: state.guest ? 'Pick a scam to unwrap' : 'Feed me a scam' }),
    ...(state.guest ? [el('p', { textContent: 'Every one is made up. Each becomes a different villain!' })] : [
    el('p', { textContent: 'Forward or send one from your own email to:' }),
    el('p', { className: 'address', textContent: state.inboxAddress }),
    el('div', { className: 'row' },
      button('📋 Copy address', () => navigator.clipboard.writeText(state.inboxAddress).then(() => complain({ message: 'Copied!' }), complain), 'plain'),
      button('📬 Check the mail', () => act('check'))),
    el('h3', { textContent: 'Or fight a made-up one' })]),
    el('div', { className: 'row' }, ...Object.entries(SAMPLES).map(([sample, name]) => button(name, () => act('open', { sample }), 'plain'))),
    state.guest ? null : el('details', {}, el('summary', { textContent: '✂️ Or paste one' }), paste, button('Unwrap it', () => act('open', { text: paste.value }), 'big')),
  ].filter(Boolean));
}

function drawGlobe() {
  return el('section', { className: 'card poster' },
    el('h2', { textContent: 'Opening it in the snow globe. Snow peeking!' }),
    el('div', { className: 'globe', textContent: '✉️' }),
    el('p', { textContent: 'It is sealed inside a throwaway machine. Nothing gets out.' }),
    el('ul', { className: 'steps' }, ...state.steps.map((step) => el('li', { textContent: `❄️ ${step}` }))));
}

function drawPoster({ villain, report }) {
  return el('section', { className: 'card poster' },
    el('span', { className: 'face', textContent: FACES[villain.theme] }),
    el('h2', { textContent: villain.name }),
    el('p', { textContent: villain.title }),
    el('p', { className: 'tag', textContent: '🏷️ To: Thee. From: S.C. Scanned by the S-elvish Scanners. Do not open until fooled!' }),
    report?.links?.length ? el('p', { textContent: `🔗 Links found and never visited: ${report.links.map((link) => link.goesTo).join(', ')}` }) : null,
    report?.attachments?.length ? el('p', { textContent: `📎 Attachments thrown away: ${report.attachments.map((file) => file.type).join(', ')}` }) : null,
    button('⚔️ FIGHT!', () => fightNow({}), 'big'));
}

function drawFight(fight) {
  const over = fight.status !== 'fighting';
  const card = el('section', { className: `card poster fight ${fight.result ?? ''}` },
    el('span', { className: 'face', textContent: fight.status === 'won' ? '🏆' : FACES[fight.villain.theme] }),
    el('h2', { textContent: fight.villain.name }),
    el('div', { className: 'meters' },
      meter('Monster', '❤️', '🖤', fight.health, fight.maxHealth),
      meter('Your cocoa', '☕', '💧', fight.cocoa, 3)));
  if (over) {
    card.append(
      el('p', { className: 'attack', textContent: `“${fight.lastWords}”` }),
      el('h2', { textContent: fight.status === 'won' ? '🎉 THOU SLEIGHED! 🎉' : '💧 COCOA-TASTROPHE! 💧' }),
      el('p', { textContent: 'Something flutters down the chimney…' }),
      drawNote(fight.note),
      button(fight.status === 'won' ? '🎄 Onward!' : '☕ Refill and try again', () => { leftFight = true; show(state); }, 'big'));
    return card;
  }
  const words = el('input', { placeholder: 'What trick is this?', ariaLabel: 'Name the trick', maxLength: 500, autocomplete: 'off', enterKeyHint: 'send' });
  const reply = async (said) => { if (said.trim() && await act('answer', { words: said })) { celebrate(); speak(); } };
  const send = () => reply(words.value);
  words.addEventListener('keydown', (event) => { if (event.key === 'Enter') send(); });
  card.append(...[
    el('p', { className: 'attack', textContent: `“${fight.attack}”` }),
    el('p', { className: 'evidence' }, el('b', { textContent: 'From the email: ' }), fight.evidence),
    el('p', { className: 'tell' }, el('b', { textContent: '👀 The tell: ' }), fight.tell),
    fight.choices ? el('div', { className: 'choices' }, el('b', { textContent: 'Is it one of these?' }), ...fight.choices.map((choice) => button(choice, () => reply(choice), 'plain'))) : null,
    el('div', { className: 'row answer' }, words, button('Zing!', send)),
    el('div', { className: 'row' }, microphone(words), button('🔊 Say it again', () => speak(true), 'plain')),
    fight.choices ? null : button('🤔 I’m stuck', () => reply('I’m stuck'), 'plain'),
    el('p', { textContent: 'Say how the trick works, in your own words. Only naming the wrong trick spills cocoa.' }),
  ].filter(Boolean));
  return card;
}

function drawNote({ text, signed }) {
  return el('div', { className: 'letter' }, el('p', { textContent: text }), el('p', { className: 'signed', textContent: `~ ${signed} 🎅` }));
}

function drawTrophies() {
  const { clues, grudges, scamtaUnlocked } = state;
  const left = 3 - clues.length;
  $('trophies').replaceChildren(...[
    el('h2', { textContent: scamtaUnlocked ? '🎅 It was Scamta Claus!' : '🔎 Who is S.C.?' }),
    el('p', { className: 'stockings', ariaLabel: `${Math.min(clues.length, 3)} of 3 clues found`, textContent: '🎁'.repeat(Math.min(clues.length, 3)) + '🧦'.repeat(Math.max(left, 0)) }),
    ...clues.map(({ clue, note }) => el('details', {}, el('summary', { textContent: `✨ ${clue}` }), drawNote({ text: note, signed: scamtaUnlocked ? 'Scamta Claus' : 'S.C.' }))),
    scamtaUnlocked
      ? faceScamta()
      : el('p', { textContent: `Somebody bosses the S-elvish Scanners who send all these scams. Beat ${left} more ${left === 1 ? 'kind' : 'kinds'} of villain to fill the stockings and unmask him.` }),
    grudges ? el('p', { textContent: `Grin:)ch remembers ${grudges} ${grudges === 1 ? 'trick' : 'tricks'} that got you.` }) : null,
  ].filter(Boolean));
}

const faceScamta = () => button('🎅 Face SCAMTA CLAUS', () => fightNow({ scamta: true }), 'big');

async function fightNow(which) {
  leftFight = false;
  if (await act('fight', which)) speak();
}

function meter(name, full, empty, left, most) {
  return el('div', { ariaLabel: `${name}: ${left} of ${most}` }, el('b', { textContent: name }), full.repeat(left) + empty.repeat(most - left));
}

function button(name, onclick, className = '') {
  return el('button', { type: 'button', textContent: name, className, onclick });
}

// A little run of bells, made here so there is no recording to load.
let bells = null;
function jingle(notes) {
  if (!sound || !bells) return;
  notes.forEach((pitch, i) => {
    const at = bells.currentTime + i * 0.11;
    for (const [times, loud] of [[1, 0.12], [2.76, 0.05], [5.4, 0.02]]) {
      const tone = bells.createOscillator();
      const fade = bells.createGain();
      tone.frequency.value = pitch * times;
      fade.gain.setValueAtTime(loud, at);
      fade.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
      tone.connect(fade).connect(bells.destination);
      tone.start(at);
      tone.stop(at + 0.6);
    }
  });
}

function celebrate() {
  const { result, status } = state.fight;
  if (status === 'won') jingle([784, 988, 1175, 988, 1175, 1568]);
  else if (result === 'hit') jingle([1175, 1568]);
  else if (result === 'miss') jingle([523, 415]);
  if (status !== 'won') return;
  $('party').replaceChildren(...Array.from({ length: 28 }, (_, i) => {
    const treat = el('i', { textContent: ['🎁', '🍬', '⭐', '🔔', '🍪', '❄️'][i % 6] });
    Object.assign(treat.style, { left: `${(i * 41) % 100}%`, animationDelay: `${(i % 7) * 0.12}s` });
    return treat;
  }));
  setTimeout(() => $('party').replaceChildren(), 4000);
}

let speech = 0;
async function speak(always) {
  if (!sound && !always) return;
  const turn = ++speech;
  const parts = Array.from({ length: state.fight?.voiceParts ?? 0 }, (_, part) => fetchVoice(part));
  parts.forEach((part) => part.catch(() => {}));
  try {
    for (const part of parts) {
      const audio = await part;
      if (turn !== speech) return;
      await play(audio);
    }
  } catch (problem) {
    if (always) complain(problem);
  }
}

async function fetchVoice(part) {
  const response = await fetch(`/api/voice/${part}`);
  if (!response.ok) throw new Error('Grin:)ch lost his voice. Try again.');
  return response.blob();
}

async function play(audio) {
  const address = URL.createObjectURL(audio);
  try {
    speaker.src = address;
    await speaker.play();
    await new Promise((done) => { speaker.onended = speaker.onpause = speaker.onerror = done; });
  } finally {
    URL.revokeObjectURL(address);
  }
}

function hush() {
  speech += 1;
  speaker.pause();
}

// iPhones only allow sound from a player that first played during a tap, so the first tap plays silence.
document.addEventListener('click', () => {
  bells = new AudioContext();
  const silence = new Uint8Array(844);
  silence.set(new TextEncoder().encode('RIFF\x44\x03\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1f\0\0\x40\x1f\0\0\x01\0\x08\0data\x20\x03\0\0'));
  silence.fill(128, 44);
  speaker.src = URL.createObjectURL(new Blob([silence], { type: 'audio/wav' }));
  speaker.play().catch(() => {});
}, { once: true, capture: true });

function microphone(words) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return null;
  let recorder = null;
  const talk = button('🎤 Say it', async () => {
    if (recorder) return recorder.stop();
    try {
      hush();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const pieces = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (event) => pieces.push(event.data);
      recorder.onstop = async () => {
        const type = recorder.mimeType;
        recorder = null;
        stream.getTracks().forEach((track) => track.stop());
        talk.textContent = '👂 Listening…';
        try {
          const response = await fetch('/api/listen', { method: 'POST', headers: { 'x-grinch': '1', 'content-type': type }, body: new Blob(pieces) });
          const heard = await response.json();
          if (!response.ok) throw new Error(heard.error);
          if (heard.words) words.value = heard.words;
          else complain({ message: 'I heard only jingling. Try again, or type it.' });
        } catch (problem) {
          complain(problem);
        }
        talk.textContent = '🎤 Say it';
      };
      recorder.start();
      setTimeout(() => { if (recorder?.state === 'recording') recorder.stop(); }, 15_000);
      talk.textContent = '⏹️ Done';
    } catch {
      recorder = null;
      complain({ message: 'I can’t use the microphone. You can type instead.' });
    }
  }, 'plain');
  return talk;
}

function drawRecord({ readAt, original, report, villain }) {
  return el('div', { className: 'record' },
    el('h3', { textContent: villain?.name ?? 'No tricks found' }),
    el('p', { textContent: `Read ${new Date(`${readAt.replace(' ', 'T')}Z`).toLocaleString()}` }),
    el('b', { textContent: 'Scam signs' }),
    el('ul', {}, ...(report?.signs ?? []).map((sign) => el('li', { textContent: `${sign.id.replace(/-/g, ' ')}: ${sign.evidence}` }))),
    villain ? el('p', {}, el('b', { textContent: 'Game text: ' }), [villain.entrance, ...villain.tricks.map((trick) => trick.attack)].join(' ')) : null,
    original ? el('details', {}, el('summary', { textContent: 'The original words' }),
      el('pre', { textContent: `From: ${original.from}\nSubject: ${original.subject}\n\n${original.text}` })) : null);
}

$('files').addEventListener('toggle', async () => {
  if (!$('files').open) return;
  try {
    const records = await call('records');
    $('records').replaceChildren(...(records.length ? records.map(drawRecord) : [el('p', { textContent: 'Nothing yet.' })]));
  } catch (problem) {
    complain(problem);
  }
});

$('ticker').textContent = [
  '🧝 WANTED: THE S-ELVISH SCANNERS, FOR CRIMES AGAINST GOOD CHEER', 'YULE BE SORRY IF YOU CLICK', 'OH DEER, IS THAT A PHISHING LINK?', 'S.C. IS UP TO SNOW GOOD',
  'BE THE RESTING GRIN:)CH FACE YOU WISH TO SEE', 'FLEECE NAVIDAD: DON’T GET FLEECED', 'ALL SCAM NO PRESENTS', 'THIS SWEATER IS KNIT PICKING',
].join('  🎄  ');

function drawSound() {
  $('sound').textContent = sound ? '🔔 Voice on' : '🔕 Voice off';
  $('sound').ariaPressed = String(sound);
}
$('sound').addEventListener('click', () => {
  sound = !sound;
  localStorage.setItem('sound', sound ? 'on' : 'off');
  if (!sound) hush();
  drawSound();
});
document.addEventListener('pointerdown', ({ clientX, clientY }) => {
  lastTap = Date.now();
  for (let i = 0; i < 5; i++) {
    const spark = el('i', { className: 'spark', textContent: ['✨', '⭐', '❄️'][i % 3], ariaHidden: 'true' });
    Object.assign(spark.style, { left: `${clientX - 12}px`, top: `${clientY - 12}px` });
    spark.style.setProperty('--x', `${(i - 2) * 26}px`);
    spark.onanimationend = () => spark.remove();
    document.body.append(spark);
    setTimeout(() => spark.remove(), 900);
  }
});

for (let i = 0; i < 14; i++) $('lights').append(el('i'));
for (let i = 0; i < 12; i++) {
  const flake = el('i', { textContent: '❄✻❅🧦'.match(/./gu)[i % 4] });
  Object.assign(flake.style, { left: `${(i * 37) % 100}%`, fontSize: `${14 + (i % 4) * 5}px`, animationDuration: `${8 + (i % 5) * 2}s`, animationDelay: `-${i * 1.7}s` });
  $('snow').append(flake);
}

// The machine sleeps when nobody asks it anything, so an idle or hidden page goes quiet.
let ticks = 0;
async function tick() {
  const awake = !document.hidden && Date.now() - lastTap < IDLE_AFTER;
  try {
    if (awake && state?.busy) show(await call('state'));
    else if (awake && state && !state.guest && !state.monster && state.fight?.status !== 'fighting' && ++ticks % 15 === 0) show(await call('check', {}));
  } catch {
    // The next tick tries again.
  }
  setTimeout(tick, 1000);
}

drawSound();
call('state').then(show, complain).finally(tick);
