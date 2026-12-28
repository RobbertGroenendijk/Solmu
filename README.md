# Solmu

A node-based dependency tracker for game development, inspired by Houdini's network editor but flowing from left to right. Every request starts at a request node and ends at a done node, with tasks in between.

## How it works

- **Everything is a task**, and any task can be broken up into sub-tasks, as many levels deep as you like. A task has a name, department, owner, description, Jira link and flag. The department shows as a coloured label on the card: click it to change it. When sub-tasks are of other departments, their labels are listed below it. A sub-task takes over the department and owner of the task it is in, unless it has its own.
- **On the canvas** a card lists its direct sub-tasks. Open a task to see those as cards with their own wires, which list their own sub-tasks in turn. Press `E` to lay out all networks in frames instead, at every depth.
- **Flags** are to do, awaiting, in progress, blocked, done or cut. Click a flag to mark a task.
  - A task that has not started is to do, and turns awaiting by itself once everything before it is done: it can start. Mark it awaiting by hand to allow that earlier.
  - A task with sub-tasks follows them: blocked if any is, done when all are, in progress once any has started, awaiting when at least one can start, and otherwise to do. Work inside waits for whatever the task itself depends on.
  - Cut means it is no longer part of the request. Everything downstream that is not done becomes blocked, however far along the wires, until you bring it back or remove the dependency. A cut sub-task no longer counts for the task it is in, unless it is wired to the end there.
- **Wires** connect tasks and sub-tasks in any combination, however deep. Wires that would make a loop are refused, also when the loop runs through other levels. A grey wire is still waiting, a green one is met and a purple one comes from something cut. A faint line shows where a task without wires fits in.
- **How every node works** is an example request in which each kind of node explains itself.
- **Merge nodes** bring in one or more tasks from other networks, in the same request or different ones, like an Object Merge in Houdini. With several, it lists them and is done when all of them are. Every task in that list also has a port of its own, for work that only waits for that one. Add one from the add menu, or by pulling a wire back from a task. It has the name and flag of its source, so work wired to it waits for that task. It can also wait for a whole request. Double-click it, or click a task in its list, to go there.
- **Visualisers** show how the work before a point in the network is going, as a ring, a bar, bars per status or department, a tile per task, or only a number. Select a wire to insert one in it, or add one from the menu. It counts everything before it, or only what is wired in. It passes dependencies on, and deleting it connects its neighbours again. Other nodes can show the same charts on their own card: turn on **Show visualiser** in Parameters.
- **Notify nodes** tell people about the tasks you wire into them, by Slack or email. Choose when: on any change, on awaiting, start, block, complete, cut, or when everything wired in is complete. They collect the updates until you send them, so ten changes make one message. The node and the bell at the top show what is waiting. Solmu opens your mail app with the message, or copies it and opens the Slack profile: sending by itself needs a backend.
- **Keys**: every task and request has a key of six characters that never changes, also when it is renamed. Merge nodes use it to find their source. Parameters shows it, and which networks a task is merged into.
- **The progress bar** shows how the work in the open network stands. A task with sub-tasks is counted as those.
- **Auto layout** keeps tasks arranged while you work: work that follows other work goes to the right of it, and work that can happen at the same time is stacked. Cards line up at the top, center or bottom, which you choose in the Layout menu. Moving a card by hand turns auto layout off.
- **Snap to grid** keeps cards you move by hand on the grid. Hold `Alt` to move one freely.
- **Owners** can have a link to their Slack profile. The initials on a card open it.
- **Jira**: paste the link of a Jira issue on a task to show its key and open it from there. Nothing is read from or written to Jira.
- **Notify downstream** writes a message for everyone who depends directly on a task, to copy or share. Solmu does not send it itself yet.

| Action | Mouse and keyboard | Touch |
| --- | --- | --- |
| Add a node | `Tab`, or double-click the canvas | Add node |
| Connect | Drag between ports, or click one and then the other | The same |
| Add a connected task | Pull a wire onto empty canvas | The same |
| Move around | Drag the canvas, scroll to zoom | Drag, pinch |
| Remove a task or wire | Select it, then `Delete` | Select a wire, or use Parameters for a task |
| Show everything / the selected task | `H` / `F` | Toolbar |
| Auto layout on or off | `L` | Layout menu |
| Snap to grid on or off | `G` | Layout menu |
| Show or hide parameters | `P` | Toolbar |
| Open the sub-tasks of a task | Double-click it, or select it and press `I` | Its network icon, or Parameters |
| Show all networks, or only cards | `E` | Layout menu |
| Up one level | `U` | The bar at the top left |
| Undo / redo | `Ctrl+Z` / `Ctrl+Shift+Z` | Toolbar |

## Where the data is

**Settings** in the `...` menu holds your preferences, such as whether new sub-tasks are in parallel (the default) or one after another.

Requests are saved in the browser you use, so other people can't see them yet. Use Export and Import in the `...` menu to pass a request on as a file. Merge nodes only find requests that are in the same browser. To share requests between people, connect a backend in `src/lib/storage.js`.

Requests from before everything was a task are converted when they are opened. The browser keeps the old version under `solmu:v1`.

## Development

```bash
npm install
npm run dev     # http://localhost:5173, rebuilds when you save (reload the page to see it)
npm test        # tests for the graph rules
npm run build   # production build into docs/
```

| File | What is in it |
| --- | --- |
| `src/config.js` | App name, departments and their colours |
| `src/lib/graph.js` | Rules: flags, dependencies, loops, auto layout |
| `src/lib/keys.js` | Making and reading keys |
| `src/lib/scene.js` | What is on the canvas and where |
| `src/lib/people.js` | Owners and Slack profile links |
| `src/lib/jira.js` | Reading Jira links |
| `src/lib/notify.js` | Who is downstream, and the message for them |
| `src/lib/progress.js` | What a visualiser counts |
| `src/lib/notices.js` | Notify nodes: what is news, and the message |
| `src/lib/storage.js` | Loading and saving |
| `src/lib/settings.js` | The settings and their options |
| `src/components/NetworkView.jsx` | Canvas, dragging and wiring |
| `src/components/TaskCard.jsx` | Cards and their sub-tasks |
| `src/components/Parameters.jsx` | Side panel |

## Hosting on GitHub Pages

The built app is committed in `docs/`. In the repo, go to **Settings → Pages**, choose **Deploy from a branch**, then pick `main` and `/docs`. After changing the code, run `npm run build` and commit `docs/` too.
