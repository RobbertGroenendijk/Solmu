# Solmu

A node-based dependency tracker for game development, inspired by Houdini's network editor but flowing from left to right. Every request starts at a request node and ends at a done node. Departments add their own nodes in between.

## How it works

- **Nodes** have a name, a department, a description and a list of tasks.
- **Tasks** show their name. Click one to fold out its description.
- **Flags** are to do, ready, in progress or done. Click a task's flag to move it on. Ready is set for you: it shows that a task has not started but everything it (and its node) depends on is done. A node's flag follows its tasks: done when all are done, in progress once any has started, ready when none have started but at least one can, and otherwise to do. The done node follows everything wired into it.
- **The progress bar** at the bottom shows how many tasks of the open request are done, in progress, ready and to do.
- **Wires** connect nodes and tasks in any combination. Wires that would make a loop are refused. A dashed wire is still waiting, a solid green one is met.

| Action | Mouse and keyboard | Touch |
| --- | --- | --- |
| Add a node | `Tab`, or double-click the canvas | Add node |
| Connect | Drag between ports, or click one and then the other | The same |
| Add a connected node | Pull a wire onto empty canvas | The same |
| Move around | Drag the canvas, scroll to zoom | Drag, pinch |
| Remove a node or wire | Select it, then `Delete` | Select a wire, or use Parameters for a node |
| Show everything / the selected node | `H` / `F` | Toolbar |
| Arrange nodes | `L` | Toolbar |
| Show or hide parameters | `P` | Toolbar |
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
| `src/lib/graph.js` | Rules: flags, dependencies, loops, arranging |
| `src/lib/storage.js` | Loading and saving |
| `src/components/NetworkView.jsx` | Canvas, dragging and wiring |
| `src/components/NodeView.jsx` | Nodes and tasks |
| `src/components/Parameters.jsx` | Side panel |

## Hosting on GitHub Pages

The built app is committed in `docs/`. In the repo, go to **Settings → Pages**, choose **Deploy from a branch**, then pick `main` and `/docs`. After changing the code, run `npm run build` and commit `docs/` too.
