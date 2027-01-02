// The database: one SQLite file. Node has SQLite built in, so there is nothing to install.
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL, password TEXT NOT NULL, made TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS codes (hash TEXT PRIMARY KEY, role TEXT, person TEXT REFERENCES people(id) ON DELETE CASCADE, until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS rows (space TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0, fields TEXT NOT NULL, PRIMARY KEY (space, id)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS rows_rev ON rows (rev);
    CREATE TABLE IF NOT EXISTS limits (project TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS access (project TEXT NOT NULL, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, PRIMARY KEY (project, person)) WITHOUT ROWID;
  `);
  // What an AI agent is besides a row in people. Its role there is 'agent', and it never has a password.
  db.exec("CREATE TABLE IF NOT EXISTS agents (person TEXT PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE, about TEXT NOT NULL, departments TEXT NOT NULL, paused INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL)");
  // From before people could be limited to some projects.
  const hasColumn = (table, name) => db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().some((c) => c.name === name);
  if (!hasColumn('people', 'guest')) db.exec('ALTER TABLE people ADD COLUMN guest INTEGER NOT NULL DEFAULT 0');
  if (!hasColumn('codes', 'guest')) db.exec("ALTER TABLE codes ADD COLUMN guest INTEGER NOT NULL DEFAULT 0; ALTER TABLE codes ADD COLUMN projects TEXT NOT NULL DEFAULT '[]'");
  db.exec("UPDATE rows SET space = 'board-' || substr(id, 9) WHERE space = 'team' AND id LIKE 'project:%'");
  const known = new Map();
  /** Runs a statement, prepared once. */
  const ask = (sql) => { if (!known.has(sql)) known.set(sql, db.prepare(sql)); return known.get(sql); };
  /** Everything in fn happens, or nothing. */
  const together = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
  };

  const lastRev = () => ask('SELECT MAX(rev) AS rev FROM rows').get().rev || 0;
  const asRow = ({ space, id, gone, fields }) => (gone ? { space, id, gone: true } : { space, id, fields: JSON.parse(fields) });

  return {
    ask,
    together,
    lastRev,
    /** The rows of one space: a Map of an id to its fields. */
    rowsIn: (space) => new Map(ask('SELECT id, fields FROM rows WHERE space = ? AND gone = 0 ORDER BY id').all(space).map((r) => [r.id, JSON.parse(r.fields)])),
    rowOf: (space, id) => { const row = ask('SELECT * FROM rows WHERE space = ? AND id = ? AND gone = 0').get(space, id); return row && JSON.parse(row.fields); },
    /** Whether anything was ever kept there. */
    isKnown: (space) => Boolean(ask('SELECT 1 FROM rows WHERE space = ? LIMIT 1').get(space)),
    /** Every row that is there, or every row that changed after `since`, with the ones that are gone. */
    rows: (since = null) => (since === null
      ? ask('SELECT * FROM rows WHERE gone = 0 ORDER BY space, id').all()
      : ask('SELECT * FROM rows WHERE rev > ? ORDER BY rev').all(since)).map(asRow),
    /**
     * Carries out changes, and gives { rev, rows } with how those rows are now. The rules are the same as those of
     * applyChange() in src/lib/team/rows.js.
     */
    change: (changes) => together(() => {
      const rev = lastRev() + 1;
      const done = new Map();
      for (const { space, id, set = {}, unset = [], gone } of changes) {
        const was = ask('SELECT * FROM rows WHERE space = ? AND id = ?').get(space, id);
        const isThere = was && !was.gone;
        if (gone ? !isThere : gone === undefined && !isThere) continue;
        const fields = gone ? {} : { ...(gone === false ? {} : JSON.parse(was.fields)), ...set };
        unset.forEach((field) => delete fields[field]);
        // A row that is gone stays as a mark, for people who were away when it went.
        ask('INSERT INTO rows (space, id, rev, gone, fields) VALUES (?, ?, ?, ?, ?) ON CONFLICT (space, id) DO UPDATE SET rev = excluded.rev, gone = excluded.gone, fields = excluded.fields')
          .run(space, id, rev, gone ? 1 : 0, JSON.stringify(fields));
        done.set(`${space} ${id}`, gone ? { space, id, gone: true } : { space, id, fields });
      }
      return { rev: done.size ? rev : rev - 1, rows: [...done.values()] };
    }),
    close: () => db.close(),
  };
}

export const newId = () => `u-${randomBytes(9).toString('hex')}`;
