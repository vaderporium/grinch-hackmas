import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { startFight } from './fight.mjs';

const CLUES_NEEDED = 3;
const MOST_TRIES = 3;
const keyOf = (messageId) => createHash('sha256').update(messageId).digest('hex');
const CLUES = {
  parcel: 'A shipping label addressed to “S.C., North Pole-ish”.',
  prize: 'A lottery ticket signed “Ho ho ho-pe you fall for this”.',
  boss: 'A red hat, size extra smug.',
  'tech-support': 'A phone bill for one very large sleigh.',
  bank: 'A withdrawal slip that smells of peppermint and guilt.',
  plea: 'A damp handkerchief embroidered “Property of the Workshop”.',
  mystery: 'Half a fruitcake with a bite mark shaped like a beard.',
};

// The campaign remembers fights and tricks. It never stores an email.
export function openCampaign(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS fights (id INTEGER PRIMARY KEY, theme TEXT NOT NULL, villain TEXT NOT NULL,
      won INTEGER NOT NULL, fought_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS mistakes (fight_id INTEGER NOT NULL REFERENCES fights(id), trick TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS emails (key TEXT PRIMARY KEY, tries INTEGER NOT NULL DEFAULT 0, villain TEXT,
      state TEXT NOT NULL DEFAULT 'failed', read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  `);
  const saveEmail = db.prepare(`INSERT INTO emails (key, tries, villain, state) VALUES (?, 1, ?, ?)
    ON CONFLICT (key) DO UPDATE SET tries = tries + 1, villain = excluded.villain, state = excluded.state, read_at = CURRENT_TIMESTAMP`);

  const campaign = {
    record(fight) {
      if (fight.status === 'fighting') throw new Error('Cannot record an unfinished fight');
      const { theme, name } = fight.villain;
      const { lastInsertRowid } = db.prepare('INSERT INTO fights (theme, villain, won) VALUES (?, ?, ?)')
        .run(theme, name, fight.status === 'won' ? 1 : 0);
      const add = db.prepare('INSERT INTO mistakes (fight_id, trick) VALUES (?, ?)');
      for (const trick of fight.fellFor) add.run(lastInsertRowid, trick);
    },
    grudges() {
      return db.prepare('SELECT trick, COUNT(*) AS times FROM mistakes GROUP BY trick ORDER BY times DESC, trick').all()
        .map(({ trick, times }) => ({ trick, times }));
    },
    clues() {
      return db.prepare('SELECT DISTINCT theme FROM fights WHERE won = 1 ORDER BY theme').all()
        .filter(({ theme }) => theme in CLUES).map(({ theme }) => ({ theme, clue: CLUES[theme] }));
    },
    scamtaUnlocked: () => campaign.clues().length >= CLUES_NEEDED,
    finishedWith(messageId) {
      const email = db.prepare('SELECT tries, state FROM emails WHERE key = ?').get(keyOf(messageId));
      return Boolean(email) && (email.state !== 'failed' || email.tries >= MOST_TRIES);
    },
    // Counts every try, because each one uses a decoy.
    emailsToday: () => db.prepare("SELECT COALESCE(SUM(tries), 0) AS n FROM emails WHERE date(read_at) = date('now')").get().n,
    saveMonster: (messageId, villain) =>
      void saveEmail.run(keyOf(messageId), villain && JSON.stringify(villain), villain ? 'waiting' : 'harmless'),
    couldNotRead: (messageId) => void saveEmail.run(keyOf(messageId), null, 'failed'),
    nextMonster() {
      const row = db.prepare("SELECT key, villain FROM emails WHERE state = 'waiting' ORDER BY rowid LIMIT 1").get();
      return row ? { id: row.key, villain: JSON.parse(row.villain) } : null;
    },
    monsterFought: (id) => void db.prepare("UPDATE emails SET state = 'fought' WHERE key = ?").run(id),
    nextFight: (villain) => startFight(villain, campaign.grudges()),
    close: () => db.close(),
  };
  return campaign;
}
