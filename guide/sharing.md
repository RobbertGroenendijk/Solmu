# Sharing

Solmu can keep projects in one browser, or share them with a team through a database. **Sharing is built, and switched off.** The published app does not use it and nobody signs in.

| To turn it on with | |
| --- | --- |
| [Your own server](server.md) | Node.js and one SQLite file. Tested from end to end |
| [Firebase](firebase.md) | A service from Google, without a server. Not tried on a real project yet |

## How it fits together

```mermaid
flowchart LR
  app[The app<br/>storage.js, departments.js, ...] <--> door[shared.js]
  door <-->|switched off| browser[This browser]
  door <-->|switched on| store[team/store.js<br/>rows, waiting changes]
  store <--> server[team/server.js] <--> node[server/<br/>Node.js, SQLite]
  store <--> firebase[team/firebase.js] <--> google[Firebase]
```

- **One door.** Projects, boards, departments and templates are only read and written through `src/lib/shared.js`. The rest of the app does not know where they are.
- **Rows.** `team/rows.js` turns a board into a row for every task, wire, box, comment and change. Only fields that changed are sent.
- **Working at the same time.** If two people change different fields of a task, both stay. For the same field, the last one wins. Removing a task wins from working on it. If two wires make a loop together, the later one goes.
- **Undo** turns around only your own change, on the board as it is now. See `step()` in `useDocument.js`.
- **Without a connection** you go on working. Changes wait in the browser, also when you close the page, and are sent later. Solmu opens with a copy of what was there last, as long as that fits in the browser.
- **Access.** Every project has a space of its own, and the database only gives the spaces that someone may see. `team/access.js` has the rule. Departments and templates are in the space `team`, which everyone sees.
- **Approvals** are a row for each person on each approval node, that only their own account can add to. If someone else brings one back, such as by undoing that a node was deleted, it is left out and has to be given again.
- **Your own things stay yours.** Settings, collapsed cards and which board you have open are not shared.

`CONNECTION` in `src/config.js` chooses. Solmu's own server puts a mark in the page it serves, so the same build works with and without one.

## A connection

Another database needs an object like the ones in `team/server.js` and `team/firebase.js`:

| | |
| --- | --- |
| `account()` | Who is signed in, `{ id, name, email, role }`, or null |
| `onAccount(fn)` | Calls back with null when someone is signed out, or with the account when their role changed |
| `signIn`, `join`, `signOut`, `rename` | Accounts |
| `start(onRows, onState)` | Gives `{ all: true, rows }` once, then `{ rows }` for everything that anyone changes, your own changes too. `{ rows: [], lost: [space] }` takes away what someone does not see any more. Goes on trying without a connection |
| `send(changes)` | Carries out all changes, or none. They are explained at the top of `rows.js` |
| `reload()`, `stop()` | |
| `people`, `invite`, `setRole`, `removePerson` | The team |
| `access`, `setProjectAccess`, `setPersonAccess` | Who sees which project |
| `forgot` or `resetFor` | A new password, by email or with a link from a manager |

A row is `{ space, id, fields }`, or `{ space, id, gone: true }`. The space is `team` for departments and templates, and `board-ID` for a project with its name and boards. Errors have a `kind`: `offline` to try again later, `refused` to take the change back, or `signed-out`.

The database has to check who may do what, because anyone can change the app in their own browser.

## Not there yet

- **Seeing who else is there**, and what they have selected.
- **Sending Slack messages and email.** They need a secret, so they belong on the server. `noticeText()` and `messageFor()` already make the texts.
- **Signing in with Google** or another account.
- **Changing one project and only viewing another.** What someone may do is the same in every project they see.
- **Templates for some people only.**
- **Fetching only the open project.** Everything is fetched at the start, which gets slower for a team with a lot of work.

## In new code

- Read and write anything that a team shares through `shared.js`, never `localStorage`.
- Give everything new an id. A new field on a task or wire needs nothing else to be shared.
- A list on a task counts as one field, so the last change wins. Give it rows of its own in `rows.js` if two people will add to it, as with comments.
- `canChange()` says whether someone may change things, and `isTeam()` whether a team shares them.
