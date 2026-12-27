# Solmu

A node-based dependency tracker for game development, inspired by Houdini's network editor but flowing from left to right. Every request starts at a request node and ends at a done node. Departments add their own nodes in between.

## How it works

- **Nodes** have a name, a department, a description and a list of tasks.
- **Tasks** show their name. Click one to fold out its description.
- **Networks inside tasks**: any task can be broken up into a network of its own, from request to done, as many levels deep as you like. Such a task has a network icon, and its flag follows the tasks inside. Work inside waits for whatever the task itself depends on, and is blocked or cut along with it.
- **Flags** are to do, awaiting, in progress, blocked, done or cut. Click a task's flag to mark it.
  - A task that has not started is to do, and turns awaiting by itself once everything it and its node depend on is done: it can start. Mark it awaiting by hand to allow that earlier.
  - A node's flag follows its tasks: blocked if any task is, done when all are, in progress once any has started, awaiting when at least one can start, and otherwise to do. The done node follows everything wired into it.
  - Cut means it is no longer part of the request. Everything downstream that is not done becomes blocked, however far along the wires, until you bring it back or remove the dependency. A cut task no longer counts for its own node. Cut a whole node in its parameters.
- **The progress bar** at the bottom shows how many tasks of the open request have each flag.
- **Auto layout** keeps nodes arranged while you work: work that follows other work goes to the right of it, and work that can happen at the same time is stacked. Moving a node by hand turns it off.
- **Owners**: give a node or a task an owner, with a link to their Slack profile if you like. A task without one belongs to the owner of its node. The initials on the node open Slack.
- **Jira**: paste the link of a Jira issue on a task to show its key on the node and open it from there. Nothing is read from or written to Jira.
- **Notify downstream**, in the parameters of a node, writes a message for everyone who depends directly on it, to copy or share. Solmu does not send it itself yet.
- **Wires** connect nodes and tasks in any combination. Wires that would make a loop are refused. A dashed wire is still waiting, a solid green one is met.

| Action | Mouse and keyboard | Touch |
| --- | --- | --- |
| Add a node | `Tab`, or double-click the canvas | Add node |
| Connect | Drag between ports, or click one and then the other | The same |
| Add a connected node | Pull a wire onto empty canvas | The same |
| Move around | Drag the canvas, scroll to zoom | Drag, pinch |
| Remove a node or wire | Select it, then `Delete` | Select a wire, or use Parameters for a node |
| Show everything / the selected node | `H` / `F` | Toolbar |
| Auto layout on or off | `L` | Toolbar |
| Show or hide parameters | `P` | Toolbar |
| Open the network inside a task | Double-click the task, or select it and press `I` | Its network icon, or fold it out |
| Up one level | `U` | The bar at the top left |
| Undo / redo | `Ctrl+Z` / `Ctrl+Shift+Z` | Toolbar |

## Where the data is

Requests are saved in the browser you use, so other people can't see them yet. Use Export and Import in the `...` menu to pass a request on as a file. To share requests between people, connect a backend in `src/lib/storage.js`.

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
| `src/lib/people.js` | Owners and Slack profile links |
| `src/lib/jira.js` | Reading Jira links |
| `src/lib/notify.js` | Who is downstream, and the message for them |
| `src/lib/storage.js` | Loading and saving |
| `src/components/NetworkView.jsx` | Canvas, dragging and wiring |
| `src/components/NodeView.jsx` | Nodes and tasks |
| `src/components/Parameters.jsx` | Side panel |

## Hosting on GitHub Pages

The built app is committed in `docs/`. In the repo, go to **Settings → Pages**, choose **Deploy from a branch**, then pick `main` and `/docs`. After changing the code, run `npm run build` and commit `docs/` too.
