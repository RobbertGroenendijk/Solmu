# Adding a database

Solmu doesn't know which database it uses. Everything about one kind is in one file, and the window to choose one, links, `config.js` and the tests all work from a list.

1. Write `src/lib/team/NAME.js`, with a **connection** and a **description**.
2. Add the description to `KINDS` in `src/lib/team/kinds.js`.
3. Add a line for it in `test/connections.js`, and run `npm test`. The tests in `connections.test.js` go through everything the app needs with several people. When they pass, it works.
4. Write a guide, `guide/NAME.md`.

`supabase.js` is the best one to start from. `server.js` is the shortest.

## The description

```js
export const example = {
  kind: 'example', // Kept in links and settings, so never change it.
  name: 'Example',
  hint: 'One line about when to choose this',
  guide: 'example.md',
  fields: [{
    id: 'url', label: 'Address', placeholder: 'https://...', help: 'Where to find it.',
    tidy: (text) => text.trim(),
    check: (url) => (/^https:\/\/[^\s/]+$/.test(url) ? null : 'This looks like https://...'),
  }],
  steps: ({ url }, code) => [{ text: 'What to do first.', link: { text: 'Open it', href: 'https://...' }, copy: { text: 'Copy the setup', value: () => '...' } }],
  address: ({ url }) => url,
  connect: exampleConnection,
  test: async ({ url }, code) => ({ isReady: true, hasManager: false, notes: [{ is: 'good', text: 'It answers.' }] }),
};
```

- **Fields are never secret.** They are in links, and in the browser of everyone in the team. Refuse secret keys in `check`.
- **`check` is also used for links that strangers send**, so be strict.
- `isLong` makes a field with more lines. `show(value)` turns a value that is not a text back into one.
- `code` is for the first manager. Put it in the setup as an invitation, and say `hasManager: false` until someone used it: the app then calls `join()` with it. When the first manager is made in another way, always say `hasManager: true`.

## The connection

`connect(options)` gives an object with these functions. All of them give a promise, except `onAccount` and `stop`.

| | |
| --- | --- |
| `kind` | The same as in the description |
| `account()` | Who is signed in, `{ id, name, email, role, guest }`, or null |
| `onAccount(fn)` | Calls back with null when someone is signed out or removed, or with the account when their role changed |
| `signIn({ email, password })`, `signOut()` | |
| `join({ code, email, name, password })` | Uses an invitation, or a code for a new password. Gives the account |
| `rename(name)` | Your own name |
| `start(onRows, onState)` | See below |
| `send(changes)` | Carries out all changes, or none |
| `reload()` | Gives everything again, after a change was refused |
| `stop()` | |
| `people()` | Everyone, as accounts |
| `invite({ role, guest, projects })` | Gives a code that works once, for a week |
| `setRole(id, role)`, `removePerson(id)` | |
| `access()` | A Map from the id of a project to `{ limited, people }` |
| `setProjectAccess(id, { limited, people })`, `setPersonAccess(id, { guest, projects })` | |
| `forgot(email)` or `resetFor(id)` | Sends an email, or gives a manager a code for a new password |
| `readLink(hash)` | Only when an email leads to an address of its own: gives `{ what: 'reset', code }` or null |

**Rows.** A row is `{ space, id, fields }`, or `{ space, id, gone: true }`. The space is `team` for departments and templates, and `board-ID` for a project with its name and boards.

**`start`** gives `{ all: true, rows }` once, then `{ rows }` for everything that anyone changes, your own changes too. `{ rows: [], lost: [space] }` takes away what someone does not see any more, or it gives everything again with `all`. It calls `onState(true)` or `onState(false)` when the connection comes and goes, and goes on trying without one.

**Changes** are `{ space, id, set, unset, gone }`:

- `gone: true` removes the row.
- `gone: false` makes it new, with only what is in `set`.
- Without `gone`, `set` and `unset` change fields of a row that is there. If it isn't, nothing happens.

The app sends 500 at most in one go, all of one space. Keep the order inside a value as it was: use text or `json`, not `jsonb`.

**Errors** come from `problem(kind, text)` in `problem.js`. Use `offline` when it can be tried again later, `refused` to take the change back, and `signed-out`. If you are not sure, use `offline`, because `refused` throws away what someone did.

## What the database has to check

Anyone can change the app in their own browser, so the database decides:

- Only people in the team read anything, and only the spaces that `maySee()` in `access.js` gives them.
- Viewers change nothing, except for giving their own approvals.
- Someone adds to a row `approval:KEY:NODE:PERSON` only when they are that person, and are in `approvers` of that node. Others who may edit can only take things away from it.
- A project that isn't there yet can be made by managers and editors. A guest who makes one gets access to it.
- Only managers change roles and access, make invitations and remove people. There is always a manager left.
- Changes have the shape that `readChange()` in `server/app.js` describes.
