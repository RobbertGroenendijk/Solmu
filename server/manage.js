// For whoever runs the server:
//   node server/manage.js invite admin          a link to make an account
//   node server/manage.js reset anna@studio.com a link to choose a new password
//   node server/manage.js people                who is in the team
//   node server/manage.js backup solmu.db       a copy of the database, also while the server runs
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { accountsIn } from './accounts.js';
import { openDatabase } from './database.js';
import { ADDRESS, DATA } from './options.js';

const [what, value] = process.argv.slice(2);
mkdirSync(DATA, { recursive: true, mode: 0o700 });
const database = openDatabase(join(DATA, 'solmu.db'));
const accounts = accountsIn(database);
const actions = {
  invite: () => `${ADDRESS}/#join=${accounts.invite({ role: value || 'editor' })}\nIt works once, for a week.`,
  reset: () => `${ADDRESS}/#reset=${accounts.resetFor(accounts.byEmail(value)?.id)}\nIt works once, for a week.`,
  people: () => accounts.people().map((p) => `${p.role.padEnd(7)} ${p.name} <${p.email}>${p.guest ? ', only chosen projects' : ''}`).join('\n') || 'Nobody yet.',
  backup: () => {
    if (!value) throw new Error('Say where to put it, such as: backup solmu-backup.db');
    if (existsSync(value)) throw new Error(`${value} is already there.`);
    database.ask('VACUUM INTO ?').run(value);
    return `Saved a copy as ${value}`;
  },
};
try { console.log(actions[what] ? actions[what]() : 'Choose one of: invite, reset, people, backup'); } catch (error) { console.error(error.message); process.exitCode = 1; }
database.close();
