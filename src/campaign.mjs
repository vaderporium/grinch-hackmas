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

// The campaign remembers fights, tricks and a text-only case file for each email. It never stores attachments.
export function openCampaign(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS fights (id INTEGER PRIMARY KEY, theme TEXT NOT NULL, villain TEXT NOT NULL,
      won INTEGER NOT NULL, fought_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS mistakes (fight_id INTEGER NOT NULL REFERENCES fights(id), trick TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS emails (key TEXT PRIMARY KEY, tries INTEGER NOT NULL DEFAULT 0, villain TEXT,
      state TEXT NOT NULL DEFAULT 'failed', read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS unfinished (id INTEGER PRIMARY KEY CHECK (id = 1), fight TEXT);
  `);
  if (!db.prepare('PRAGMA table_info(emails)').all().some((column) => column.name === 'report')) {
    db.exec('ALTER TABLE emails ADD COLUMN report TEXT; ALTER TABLE emails ADD COLUMN original TEXT');
  }
  const saveEmail = db.prepare(`INSERT INTO emails (key, tries, villain, report, original, state) VALUES (?, 1, ?, ?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET tries = tries + 1, villain = excluded.villain, report = excluded.report, original = excluded.original, state = excluded.state, read_at = CURRENT_TIMESTAMP`);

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
    saveMonster: (messageId, villain, { report, original } = {}) =>
      void saveEmail.run(keyOf(messageId), villain && JSON.stringify(villain), JSON.stringify(report ?? null), JSON.stringify(original ?? null), villain ? 'waiting' : 'harmless'),
    couldNotRead: (messageId) => void saveEmail.run(keyOf(messageId), null, null, null, 'failed'),
    fullyRecorded(messageId) {
      const row = db.prepare("SELECT report, original FROM emails WHERE key = ? AND state != 'failed'").get(keyOf(messageId));
      return Boolean(row && JSON.parse(row.report) && JSON.parse(row.original)?.cut === false);
    },
    records: () => db.prepare("SELECT read_at, original, report, villain FROM emails WHERE state != 'failed' ORDER BY rowid DESC LIMIT 50").all()
      .map((row) => ({ readAt: row.read_at, original: JSON.parse(row.original), report: JSON.parse(row.report), villain: JSON.parse(row.villain) })),
    nextMonster() {
      const row = db.prepare("SELECT key, villain, report FROM emails WHERE state = 'waiting' ORDER BY rowid LIMIT 1").get();
      return row ? { id: row.key, villain: JSON.parse(row.villain), report: JSON.parse(row.report) } : null;
    },
    monsterFought: (id) => void db.prepare("UPDATE emails SET state = 'fought' WHERE key = ?").run(id),
    keepFight: (fight) => void db.prepare('INSERT OR REPLACE INTO unfinished (id, fight) VALUES (1, ?)').run(JSON.stringify(fight)),
    keptFight: () => JSON.parse(db.prepare('SELECT fight FROM unfinished').get()?.fight ?? 'null'),
    nextFight: (villain) => startFight(villain, campaign.grudges()),
    close: () => db.close(),
  };
  return campaign;
}
