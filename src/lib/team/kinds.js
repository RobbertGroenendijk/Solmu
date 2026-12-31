// The kinds of database that a team can use. To add one, write a file like supabase.js and put it in this list: it is then in
// the window to choose a database, in links, in config.js and in the tests. guide/adding-a-database.md explains how.
//
//   kind      a short id, kept in links and settings, so never change it
//   name, hint, guide    what the window says. The guide is a file in guide/
//   fields    what someone fills in: [{ id, label, placeholder, help, tidy(text), check(value), isLong, show(value) }]
//             `check` gives what is wrong, or null. Links are checked with it as well, so it has to be strict. Nothing in here
//             may be secret, because it is in links and in the browser of everyone in the team.
//   steps(options, code)  what to do first: [{ text, link: { text, href }, copy: { text, value() } }]
//   address(options)      a short text to recognise it by
//   connect(options)      the connection itself, see guide/adding-a-database.md
//   test(options, code)   { isReady, hasManager, notes: [{ is: 'good', 'careful' or 'wrong', text }] }. Without a manager, the
//                         app makes one with join(), with the code that steps() got
import { firebase } from './firebase.js';
import { server } from './server.js';
import { supabase } from './supabase.js';

export const KINDS = [supabase, firebase, server];
export const kindOf = (choice) => KINDS.find((k) => k.kind === choice?.kind);

/** A choice with only what belongs in it, or null when something is wrong with it. A choice is { kind, ...a value per field }. */
export function readChoice(raw) {
  const kind = raw && typeof raw === 'object' ? kindOf(raw) : null;
  if (!kind) return null;
  try {
    const values = Object.fromEntries(kind.fields.map((f) => [f.id, f.tidy(raw[f.id] ?? '')]));
    return kind.fields.every((f) => !f.check(values[f.id])) ? { kind: kind.kind, ...values } : null;
  } catch { return null; }
}
export const isSameChoice = (a, b) => JSON.stringify(readChoice(a)) === JSON.stringify(readChoice(b));
/** For example: Supabase, abc.supabase.co. */
export const describe = (choice) => { const kind = kindOf(choice); const at = kind?.address(choice); return at ? `${kind.name}, ${at}` : kind?.name; };
