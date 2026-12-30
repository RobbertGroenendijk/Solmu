# Sharing

Solmu keeps everything in one browser. Shared projects with a database come later, and will come for sure. This page is the plan, and says what new code has to keep possible.

## What is ready

- **One door.** Projects, boards, departments and templates are only read and written through `src/lib/shared.js`. A database takes the place of the five functions there: `open`, `read`, `write`, `remove` and `listen`. Nothing is shown before `open()` is done, so it can log in and fetch first. `test/backups.test.js` runs the app's storage on another store.
- **Yours and the team's are apart.** Settings, collapsed cards, your name and backups stay on your device, and do not go through that door.
- **Changes from elsewhere** already come in through `listen()`, because two tabs work like two people.
- **Every change has an author.** `me()` in `src/lib/me.js` gives an id and a name. With accounts, the id comes from there.
- **Lists that only grow.** Comments and history have an id, a time and an author on every entry, so the lists of two people can be put together without losing anything.
- **Knowing what changed.** `changesBetween()` in `src/lib/history.js` compares two boards and gives the changes for each task.
- **Ids that don't clash.** Tasks have a key that stays the same when they move, and it is made at random.

## What still has to be made

1. **Save per change.** `save()` writes a whole project at a time, so the last one to save would undo the work of others. Store each task and each wire as its own row, and send only what changed. `changesBetween()` covers the fields people care about; it leaves out where cards are, visualisers and notify nodes, so those have to be added.
2. **Put changes together.** When two people change different fields of a task, keep both. For the same field the last one wins, and the history shows it. After that, check for loops with `hasLoop()`: two wires can be fine apart and make a loop together. The wire that came last goes.
3. **Undo your own changes only.** Undo goes back to an earlier version of everything now. When others work along, it has to turn around just the change you made.
4. **Accounts and rights.** Who can see a project, and who can change it. This has to be checked by the database, because anyone can change the code in their browser.
5. **Working without a connection.** Keep a copy in the browser, and send what is waiting later.
6. **Moving over.** Offer to put the projects in this browser into the shared place. A backup file has everything that is needed (`makeBackup()`).
7. **Sending messages.** Slack and email need a secret, so they belong on the server and never in this code. `noticeText()` and `messageFor()` already make the texts.

GitHub Pages only serves files, so the database is a service next to it.

## Rows to expect

| Table | What is in it |
| --- | --- |
| projects | id, name, departments it uses, overtime, whether people do one task at a time |
| members | project, person, what they may do |
| nodes | project, id, the board it is on, kind, and the fields in the [data format](development.md#data-format) |
| wires | project, id, the board it is on, from, to |
| comments, history | task, id, time, author, and the rest of the entry |
| departments, templates | shared by a team instead of by all projects in a browser |

## Until then

- Read and write anything that a team shares through `shared.js`, never `localStorage`.
- Give everything new an id, and keep it out of places that only one list can hold.
- Add a watched field to `WATCHED` in `history.js` when people want to know that it changed.
