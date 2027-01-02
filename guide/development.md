# Developer guide

- [Overview](#overview)
- [The suite](#the-suite)
- [Files](#files)
- [Data format](#data-format)
- [How the rules work](#how-the-rules-work)
- [From an edit to the screen](#from-an-edit-to-the-screen)
- [Storage](#storage)
- [Changing things](#changing-things)
- [Speed](#speed)
- [Tests](#tests)

## Overview

Solmu is a suite of apps in one page, that works without a server and is made with React. A team can share projects through [a database](sharing.md): Supabase, Firebase or Solmu's own server. esbuild bundles `src/` into `docs/`, which GitHub Pages serves. There are no other runtime dependencies.

```mermaid
flowchart LR
  storage[storage.js<br/>load, save] <--> document[useDocument.js<br/>main board, undo]
  shared[shared.js<br/>this browser, or a team] <--> storage
  document --> app[TaskApp.jsx<br/>selection, actions]
  app --> scene[scene.js<br/>what goes where]
  scene --> view[BoardView.jsx<br/>canvas]
  app --> parameters[Parameters.jsx<br/>side panel]
  rules[graph.js<br/>rules] --> app
  rules --> scene
```

That is the task graph. [The suite](#the-suite) explains how it goes together with the other apps.

Two ideas explain most of the task graph:

1. **Everything is a task, and a task can hold a graph of sub-tasks.** The same functions work at every level.
2. **Graphs are never changed in place.** Every edit returns a new graph. That makes undo simple, and lets answers about a graph be remembered.

## The suite

```mermaid
flowchart LR
  root[Root.jsx<br/>open project, open app] --> tasks[apps/tasks<br/>TaskApp]
  root --> concepts[apps/concepts<br/>ConceptApp]
  tasks --> shared[components/ and lib/<br/>AppBar, useCanvas, settings, projects]
  concepts --> shared
  extras[apps/everything.js<br/>files, copies] --> tasks
  extras --> concepts
```

Every app shows the open project in its own way, and keeps its own work for it. They share:

| | |
| --- | --- |
| `components/AppBar.jsx` | The app menu, the project menu, the `...` menu, messages and the backup reminder |
| `components/Dropdown.jsx` | A button with a menu |
| `lib/useCanvas.js` | Moving and zooming with a mouse, trackpad or fingers, and fitting things in view |
| `lib/useSettings.js`, `lib/projects.js`, `lib/backups.js`, `lib/files.js` | Settings, projects and files |
| `styles.css` | The frame, buttons, menus and colours |

**To add an app:**

1. Make a folder in `src/apps/` with its main component. It gets `{ app, onApp, project, projects, onOpenProject, onManage }`. Use `SuiteMenu`, `ProjectMenu` and `MoreMenu` in the bar.
2. Add it to `APPS` in `src/apps/list.js` and to `VIEWS` in `src/apps/views.js`.
3. If it keeps something per project, add that to `src/apps/everything.js`, so that backups have it and it goes along when a project is copied or deleted.
4. Pass the settings it uses to `SettingsDialog` as `only`.

Most of `src/components/` and `src/lib/` was there before there were other apps, and is only for tasks. Move something to `src/apps/tasks/` when you work on it and nothing else needs it.

## Files

| File | What is in it |
| --- | --- |
| `build.mjs` | The build and the development server |
| `src/config.js` | App name, the departments everyone starts with, statuses, priorities, triggers and charts |
| `src/apps/` | The apps, see [The suite](#the-suite) |
| `src/apps/tasks/TaskApp.jsx` | The task graph: selection, shortcuts, and every action on the open board |
| `src/styles.css` | All styles |
| `src/main.jsx` | Starts the app: with a team or without, or with a link that someone opened |
| `server/` | The server for a team, see [Your own server](server.md) |
| `firebase/rules.json` | Who may do what in Firebase |
| `test/` | The tests, and stand-ins for Supabase and Firebase |

In `src/lib/`, without React unless noted:

| File | What is in it |
| --- | --- |
| `graph.js` | The rules: statuses, dependencies, loops, merge nodes, and edits |
| `projects.js` | The list of projects, and where each keeps its boards |
| `crew.js` | How many people a department has, and how many hours they work |
| `departments.js` | The list of departments, and which the open project uses |
| `files.js` | Projects to and from files |
| `board.js` | The main board, and tasks to and from files |
| `layout.js` | The grid and auto layout |
| `read.js` | Reading and cleaning saved boards and files, also from older versions |
| `boxes.js` | Group boxes and comment boxes: `graph.boxes`, apart from the nodes |
| `scene.js` | Which cards, frames and wires are on the canvas, and where |
| `wires.js` | The shapes of wires and their arrows |
| `progress.js` | What a visualiser counts |
| `notices.js` | Notify nodes: what is news, and the message |
| `dependencies.js` | What a task depends on, what needs it, and what can be added to either |
| `notify.js` | Who is directly downstream, and the message for them |
| `people.js` | Owners, recipients and Slack links |
| `jira.js` | Reading Jira links |
| `time.js` | Time estimates: reading, writing and adding up |
| `dates.js` | Dates without a time, and working days |
| `schedule.js` | When work can be ready, what is late, and the rows of the timeline |
| `agents.js` | The queue for AI agents, and what can happen to a task in it. The server uses it too |
| `payload.js` | Payloads: what a task adds, and the map that comes to it. `TYPES` has the kinds of values |
| `payload-files.js` | Files from the first version of payloads |
| `approval-tasks.js` | Which tasks an approval node lists, and how their approval stands |
| `approval.js` | Approval nodes: who can approve, and whether enough people did for a task |
| `outlook.js` | Whether a milestone will be made |
| `keys.js` | Making and reading the keys of tasks |
| `move.js` | Moving a task to another board, with its wires |
| `folds.js` | Which cards are collapsed, kept in this browser |
| `search.js` | Finding tasks on every board, and the patterns and filters for it |
| `sample.js` | The example tasks |
| `examples.js` | Bringing the examples on someone's main board up to date |
| `settings.js` | Preferences and their options |
| `shared.js` | Where everything is kept that a team can share: in the browser, or in a database |
| `team/rows.js` | Boards as rows, what changed between two, and putting the work of two people together |
| `team/store.js` | Keeps everything in a database, and what waits to be sent |
| `team/access.js` | Who sees which project. The server uses it too |
| `team/kinds.js` | The list of databases it can use. See [Adding a database](adding-a-database.md) |
| `team/supabase.js`, `team/firebase.js`, `team/server.js` | One of those each |
| `team/supabase-setup.js` | What runs in Supabase's SQL editor |
| `team/problem.js` | Errors that the app understands |
| `team/index.js` | Which one is used, links, and the team that is open |
| `team/switch.js` | Going from one to another |
| `storage.js` | Loading and saving the work of a project, also from earlier versions |
| `history.js` | Comments, and what changed on a task |
| `me.js` | Who you are |
| `templates.js` | Tasks to use again |
| `backups.js` | Everything in one file, and when to ask for it |
| `useDocument.js` | React hook with the main board and the undo history |

In `src/components/`, the main ones:

| File | What is in it |
| --- | --- |
| `BoardView.jsx` | The canvas: moving, zooming, dragging and wiring |
| `TaskCard.jsx` | Cards, their sub-tasks, and frames |
| `Parameters.jsx` | The side panel |
| `Dependencies.jsx` | *Depends on* and *Needed by* in the side panel, and the picker to add to them |
| `Merged.jsx`, `MergeDialog.jsx` | Merge nodes, and choosing what they follow |
| `LinkList.jsx` | What comes in from outside and goes out, on the start and done nodes |
| `Combined.jsx` | The pins of a combine node |
| `Gate.jsx` | Signing in, before the app opens. Only used when a team shares its projects |
| `Team.jsx` | People, and the state of the connection |
| `Database.jsx` | Choosing and testing a database |
| `Root.jsx` | Shows the open project, or the page to manage them |
| `Manage.jsx` | The page to manage projects, departments and the team |
| `Timeline.jsx` | The open board on a calendar |
| `Due.jsx` | Due dates in Parameters and on cards |
| `Decided.jsx` | The tasks that decide a date |
| `Workload.jsx` | Work per person, and estimates next to time spent, in Overview |
| `Talk.jsx` | Comments and history in the side panel |
| `TemplateDialog.jsx` | Picks a template, and manages them |
| `Box.jsx`, `BoxPanel.jsx` | Group boxes and comment boxes, on the board and in the side panel |
| `Approval.jsx` | Approval nodes, on the card, in the side panel and in Overview |
| `Outlook.jsx` | Whether a milestone will be made, on its card and in Parameters |
| `Visualiser.jsx` | The charts |
| `Notify.jsx`, `NotifyDialog.jsx` | Notify nodes, and notifying downstream |
| `MoveDialog.jsx` | Picks the board a task moves to |
| `Typed.jsx` | A text field that doesn't wait for the rest of the app |
| `Search.jsx`, `SearchHelp.jsx` | The search bar on a board, and its explanation |
| `BoardTree.jsx` | The menu at the top, with all boards and tasks |
| `ListLimit.jsx` | How long a list on a card gets before it folds |
| `PopMenu.jsx` | The menu that the other pop-up menus use |
| `ErrorScreen.jsx` | What is shown when something breaks |

## Data format

There are only boards and tasks. A graph is the data of a board. The outermost one is the main board, and every task can hold a graph `inside`. The same rules hold at every level.

A file with everything is `{ board: graph }`. A file with one task is the graph of its board, with its name and the rest on the start node.

```js
graph = {
  id,
  auto,    // Whether auto layout is on
  align,   // 'top', 'center', 'bottom', or null for the same as the graph it is in
  nodes: [node],
  wires: [{ id, from, to }],
  boxes,       // Optional group boxes and comment boxes, see boxes.js
  overtime,    // Only on the main board: true when dates include overtime
}

node = {
  id,          // Unique in its graph
  key,         // Six characters, unique everywhere, never changes. Tasks only
  kind,        // See below
  name, description, department, owner, jira,
  estimate,    // Hours, or null
  due,         // Such as '2027-01-14', or null. Tasks and milestones
  priority,    // 'urgent', 'high', 'normal', 'low', or null for the same as the task it is in
  status,      // 'todo', 'ready', 'progress', 'review', 'blocked', 'done' or 'cut'
  x, y,
  inside,      // A graph with sub-tasks, or null
  spent,       // Optional time spent, in hours
  forApproval, // Optional, true to show the task on the next approval node
  comments,    // Optional [{ id, at, by: { id, name }, text }]
  history,     // Optional [{ id, at, by, what, from, to }], see history.js
  charts,      // Optional [{ view, scope }], the visualisers on the card
}
```

| Kind | Extra fields | Notes |
| --- | --- | --- |
| `work` | | A task |
| `start`, `done` | | Every graph has exactly one of each. |
| `merge` | `sources: [key]` | Has no status of its own |
| `chart` | `view`, `scope` | Passes dependencies on. These are its first chart, `charts` has the others |
| `combine` | | Passes dependencies on, and nothing else |
| `split` | | Passes dependencies on, one sub-task at a time. What it splits into is not saved: see `partsOf()` |
| `milestone` | | Passes dependencies on. Uses `due` |
| `approval` | `approvers: [{ id, name }]`, `need`, `approvals: [{ id, task, at }]` | Passes dependencies on once every task it lists is approved. `id` is the approver and `task` the key of the task. See `approval.js` |
| `notify` | `when`, `people` | Nothing comes after it |

**Wire ends are paths of ids.** `model` is a task in the graph itself, and `model/textures` is a sub-task of it. The end `merge/KEY` is a single source of a merge node, and `split/KEY` a single sub-task on a split node. Both act as a merge node with one source. After every edit, `tidySplits()` takes away wires from pins that no longer exist. A wire between two sub-tasks of the same task is stored in that task's own graph.

A wire into a notify node also has `seen`: the status that people were last told about.

The status `ready` is shown as *Awaiting*. The id stayed the same so that older saves keep working.

## How the rules work

**Saved status and shown flag.** `status` is what someone set. `flagOf()` is what is shown: a task that is to do shows as awaiting when everything before it is done. A task with sub-tasks gets its status from them, in `statusOf()`.

**Boards inside tasks.** `boardOf(graph, id)` gives the graph inside a task, with a `context` that says where it is: the graph around it, the path to it, and what it has to wait for. Use it instead of `node.inside`, which knows nothing of its surroundings.

**The main board.** It is the only graph without a `context`, and `isMain()` recognises it. `pathOf()` gives the ids of the tasks a graph is inside of, `trailOf()` their names, and `rootOf()` the main board. Merge nodes find tasks anywhere on it.

The tests also use a graph without a context that is not the main board. That works like the board of a task on its own.

**Links to the outside.** A wire is stored in the innermost graph that holds both of its ends. `linksOf()` finds the wires around a board that lead into it or out of it, to show them on its start and done nodes. Nothing extra is stored for that. `wireFor()` says in which graph a wire pulled from such a pin belongs.

**Remembered answers.** `once(graph, question, answer)` works something out once for a graph object and remembers it. This is safe because graphs never change. An edit makes a new graph, which starts without answers. **Changing a graph in place would give outdated answers.**

**Loops.** `wireProblem()` says why a wire is not allowed, or gives null. It follows dependencies through sub-tasks and merge nodes, so it also finds loops that run through other boards.

**Large projects.** Ten thousand tasks have to stay workable, so a few things are done with care. `once()` remembers answers per board, and `letGo()` forgets them when a board only lives on in the undo history. `nodeOf()` and `sourcesOf()` use an index. Statuses ask for the statuses before them, so in a large project `prepare()` first goes through all of them in the order of the flow, or a long row of tasks would go deeper than a browser allows. For the same reason, code that follows wires uses `goThrough()` instead of calling itself. The flow and the plan are only made again when an edit changes something they look at. Text fields use `Typed.jsx`, so what you type shows before the rest is worked out. `test/large.test.js` guards this.

**The schedule.** `plan()` in `schedule.js` walks through the same flow that finds loops, and adds up how long work takes, in hours of ordinary days from now. It hands out tasks to people, one at a time: to their owner, or to anyone who is free in a department that says how many people it has. `crew.js` says who that is and how many hours they work. Its answers are remembered per board and version of the departments. Only the last step turns hours into dates, so what is remembered stays right when the day changes.

## From an edit to the screen

1. A component calls an action in `TaskApp.jsx`, such as `setFlag`.
2. The action calls a function from `graph.js` that returns a new graph. `editInside()` does this for a graph deeper inside.
3. `useDocument.change()` compares it with the one before and adds what changed to the history of each task (`withHistory()`). Then it stores it, adds the old one to the undo history, and runs `tidyApprovals()`, which takes the approval of a task away when it is opened again, and `settle()`, which updates what notify nodes are waiting to send. Changes with the same group name, such as typing in one field, become one step to undo.
4. `buildScene()` works out the cards, frames and wires, and `BoardView` draws them.
5. The document is saved 200 ms later, or right away when the page closes.

Cards measure themselves after they are drawn. Their sizes go back into `buildScene()`, because auto layout needs the heights.

## Storage

The task graph is in the browser's `localStorage`. The concept graph is in IndexedDB, see `src/apps/concepts/store.js`. A collage in it has a board inside, see `nest.js` there. Your own templates are a canvas too, in which every template is a collage, see `templates.js`. Boxes, search, layout and comments come from `src/lib`, and both apps use them.

| Name | What is in it |
| --- | --- |
| `solmu:projects` | `{ open, projects }`: each project has an `id`, `name` and `departments`, which is null for all of them |
| `solmu:v3` | `{ board, path }` of the first project: its main board, and which board is open |
| `solmu:v3:<id>` | The same for every other project |
| `solmu:departments` | The list of departments with their people and hours, once someone changed it |
| `solmu:v2`, `solmu:v1` | Saves from before the main board, and from before everything was a task. They are only read |
| `solmu:templates` | The list of templates |
| `solmu:me` | Your id and name |
| `solmu:backups` | When the last backup was, and the first change after it |
| `solmu:backup` | The last save that could not be read completely |
| `solmu:example-times` | That older examples got time estimates |
| `solmu:examples` | That the example of every node was added |
| `solmu:app` | Which app you used last |
| `solmu:folds` | Which cards are collapsed or open |
| `solmu:connection` | The database that was chosen in this browser |
| `solmu:first-code` | The code for the first manager, until it is used |
| `solmu:session`, `solmu:supabase:...`, `solmu:account` | With a team: your session, and who you are |
| `solmu:place`, `solmu:copy`, `solmu:waiting:...` | With a team: which board you have open, what the database had last, and what still has to be sent |
| `solmu:snap`, `solmu:grid-size` and so on | Settings, one for each id in `settings.js` |

A tab saves only when it has a change of its own, and takes over what other tabs save. If two tabs change something at the same moment, `save()` puts the changes together.

### With a team

`shared.js` then reads and writes in a database instead. See [Sharing](sharing.md) for how that works.

## Changing things

### A kind of database

See [Adding a database](adding-a-database.md).

### Departments

People change them in the app. `DEPARTMENTS` in `src/config.js` is what everyone starts with. Keep the ids, because saved tasks refer to them.

### A chart

1. Add it to `CHARTS` in `src/config.js`.
2. Draw it in `src/components/Visualiser.jsx`. The numbers come from `progressOf()`.

### A trigger for notify nodes

Triggers with the id of a status work by adding them to `TRIGGERS` in `src/config.js`. Anything else also needs a rule in `isNews()` in `src/lib/notices.js`.

### A setting

Add it to a group in `GROUPS` in `src/lib/settings.js`. The settings page shows it by itself, as a switch, a row of choices or a list. Read it in `TaskApp.jsx` with `settings['your-id']`.

### A kind of node

1. Add it to `KINDS` in `src/lib/read.js`, and read its fields there.
2. Decide in `src/lib/graph.js` what it means for the work around it: whether wires can go in and out (`endsProblem`), and whether dependencies pass through it (`passesOn`).
3. Add it to `src/components/AddMenu.jsx`, and make it in `addNode` in `TaskApp.jsx`.
4. Give it a card in `TaskCard.jsx` and fields in `Parameters.jsx`.
5. Add it to the example in `sample.js`, and to the user guide.

### Changing the data format

Everyone's work is in their own browser, so a new version has to read every older one.

- `readGraph()` in `read.js` is where all saved data and files come in. Give new fields a default there, and convert old ones.
- Don't trust anything it gets. A file can come from anywhere.
- Add a test with the old form.

In older data the `start` node has the kind `request`, and a file or saved text can still call a board that. `readGraph()` and `storage.js` convert it.

### Changing the examples

Show every new feature in an example. `test/examples.test.js` checks that together they have every kind of node, status, chart and field; add yours there.

People may have changed the examples they got. An example is only replaced when it is untouched. `taskPrint()` in `examples.js` gives the code of an example, and `EARLIER` lists the codes of earlier versions. Keep the ids of tasks the same, because wires and merge nodes lead to them. Examples with due dates can't be recognised as untouched, so people get newer versions of those with **Reset the examples**.

`REPLACED` and `fingerprint()` in `storage.js` do the same for saves from before the main board.

The concept graph has an example of its own, in `src/apps/concepts/example.js`, with pictures that are drawn in `scenes.js` and a clip in `sunrise.mp4`. Show every new feature there too. `test/concept-example.test.js` checks that it has every kind of node, shape, status and field. Keep the ids the same there as well, because wires that people made lead to them.

## Speed

Measured with 10,000 tasks on 100 boards, in Node.js on an ordinary computer:

| | Time |
| --- | --- |
| Reading everything that is saved | 130 ms |
| Working out statuses and dates after renaming a task | 55 ms |
| The same after changing an estimate | 170 ms |
| Making the text to save | 15 ms |

What keeps it fast:

- `once()` for anything asked about the same graph more than once.
- `Wires`, cards and frames are drawn again only when they change, not while the canvas moves.
- Moving the canvas only sets CSS variables, and those are not inherited, so cards keep their styles.
- `readGraph()` checks a board for loops once, and only goes wire by wire if there is something wrong.

## Tests

`npm test` runs the tests in `test/` with Node's own test runner. They cover `src/lib/` and `server/`; there are no automatic tests for the components.

- `connections.test.js` puts every kind of database through the same test, with several people.
- The tests for Supabase run its setup on a real PostgreSQL. They need one in `/usr/lib/postgresql`, as on Debian and Ubuntu, and are skipped without it.
- `large.test.js` has thousands of tasks, and `examples.test.js` checks that the examples show every feature.

`test/helpers.js` makes small graphs:

```js
import { flags, graph, mark, t } from './helpers.js';

const top = graph([t('a'), t('b', [t('x'), t('y')])], [['a', 'b/x']]);
flags(top, 'a', 'b/x');                    // 'ready todo'
flags(mark(top, 'a', 'done'), 'b/x');      // 'ready'
```
