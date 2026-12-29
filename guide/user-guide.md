# User guide

- [Your first request](#your-first-request)
- [The main board](#the-main-board)
- [Tasks and sub-tasks](#tasks-and-sub-tasks)
- [Statuses](#statuses)
- [Wires](#wires)
- [Kinds of nodes](#kinds-of-nodes)
- [Telling people](#telling-people)
- [Progress](#progress)
- [Layout](#layout)
- [Settings](#settings)
- [Shortcuts](#shortcuts)
- [Your data](#your-data)
- [Problems](#problems)

## Your first request

1. Press **New request** and give the request node a name.
2. Pull a wire from its port onto empty canvas and choose **Task node**. Or press **Add node**.
3. Name the task, and pick a department by clicking the label on the card.
4. Keep pulling wires to add what comes next. Wire the last task to **Done**.
5. Click the coloured square on a card to change its status.

The request *How every node works* shows each kind of node with an explanation on the card.

![Every kind of node in one request](images/nodes.png)

## The main board

The main board holds all requests. Each one is a card that lists its tasks, because a request is a task too.

![The main board with a card for every request](images/board.png)

- **Double-click a request** to open it. Press `U`, or **Main board** at the top left, to go back.
- **Wire requests together** when one has to wait for another. You can also wire a single task in one request to a task in another.
- **Any kind of node works here**, such as a visualiser that shows how several requests are going.
- Requests without wires fill rows. Those that are wired together are laid out from left to right above them.
- Press `E` to see the networks of all requests on one sheet.

## Tasks and sub-tasks

Everything is a task. A task has a name, department, owner, description, Jira link and status, and can be broken up into sub-tasks, as many levels deep as you need.

- A card lists its direct sub-tasks. Click one to read its description.
- **Double-click a card** to open it. Its sub-tasks are then cards with wires of their own, between a request and a done node. The bar at the top left takes you back.
- **The menu at the top** has the main board and every request, with its tasks and their sub-tasks to fold out, and the status of each. Click a request or a task with sub-tasks to open it. Any other task shows in the network it is in. The bin on a row, or `Delete`, removes that request or task with everything in it. **Undo** brings it back.
- A sub-task takes over the department and owner of the task it is in, unless it has its own. When departments are mixed, the card lists all of them.
- Press `E` to see all networks at once, each in a frame.

![All networks of a request in one view](images/networks.png)

**Owners** can have a link to their Slack profile. The initials on a card open it.

**Jira**: paste the link of an issue to show its key on the task and open it from there. Nothing is read from or written to Jira.

**Keys**: every task and request has a key of six characters, shown in Parameters. It stays the same when you rename or move the task. Merge nodes use it to find what they follow.

## Statuses

| Status | Meaning |
| --- | --- |
| To do | Not started. Something before it is not done yet. |
| Awaiting | Not started, and everything before it is done. It can start. |
| In progress | Someone is working on it. |
| Blocked | It can't go on. |
| Done | Finished. |
| Cut | No longer part of the request. |

**Awaiting** comes by itself. You can also set it by hand, to let work start before everything in front of it is done.

**A task with sub-tasks follows them.** It is blocked if any of them is, done when all are, in progress once any has started, awaiting when at least one can start, and otherwise to do.

**Cutting** a task blocks everything after it that is not done, however far along the wires. Bring the task back or remove the wire to undo that. A cut sub-task no longer counts for the task it is in, unless it is wired to the end there.

## Wires

A wire means that the task on the right waits for the one on the left. You can wire tasks and sub-tasks in any combination.

| Colour | Meaning |
| --- | --- |
| Grey | Still waiting |
| Green | Done, so nothing to wait for |
| Purple | Comes from something that was cut |

**Wires from outside.** When a task waits for something outside the network you are in, the first node lists it under *Comes in*, with a wire to the task that needs it. The Done node lists what waits for work in here, under *Goes out to*. This is the same wire that you see one level up, so removing it in one place removes it in both.

- Pull a wire from a pin in either list to connect more tasks to it.
- *Before everything here* means that the whole network waits for it. *After everything here* means that it waits for the whole network.
- Click a name to go there.

Faint lines show where tasks without wires fit in. Solmu refuses a wire that would make work wait for itself, and says why.

## Kinds of nodes

### Task node

A piece of work, as described above.

### Merge node

Waits for tasks in other networks, in the same request or a different one, like an Object Merge in Houdini. It can also wait for a whole request. Use it where a wire on the main board would not be clear enough, or to follow work deep inside another request.

- Search for tasks by name, or paste a key. You can pick several.
- With several, it lists them and is done when all of them are. Each has a port of its own, for work that only waits for that one.
- Click a task in the list to go there. Parameters of that task shows where it is merged into.

Merge nodes only find requests that are in the same browser.

### Combine node

Turns many wires into one. Every task you wire in gets a pin of its own, with its name and status, and there is always an empty pin for the next one. A single pin comes out, and what comes after it waits for all of them. The card also shows how many are done.

Pins are listed in the order of the cards they come from, so wires cross as little as possible. Click a name to go to that task.

When a task already has several wires coming in, select it and press **Combine into one wire** in Parameters. Deleting a combine node connects its neighbours again.

A combine node works with wires in the network you are in. To wait for tasks in other networks, use a merge node.

### Visualiser node

Shows how work is going at that point: a ring, a bar, bars per status or department, a tile per task, or a number. It counts everything before it, or only what is wired in. Dependencies pass through it, so you can place it in the middle of a wire: select the wire to insert one.

Other nodes can show the same charts on their own card. Turn on **Show visualiser** in Parameters.

### Notify node

Tells people about the tasks wired into it. See below.

## Telling people

A **notify node** listens for the changes you choose:

| Option | When |
| --- | --- |
| On change | Any change of status |
| On awaiting | A task can start |
| On start | A task is in progress |
| On block | A task is blocked |
| On complete | A task is done |
| On all complete | Everything wired in is done |
| On cut | A task is cut |

It collects updates until you send them, so ten changes make one message. A status that changes back before you send leaves nothing behind. The node and the bell at the top show what is waiting.

**Notify downstream**, in Parameters of a task, writes one message for everyone who depends directly on it.

Solmu does not send anything by itself. For email it opens your mail app with the message filled in. For Slack it copies the message and opens the person's profile, and you paste it there.

## Progress

The bar at the bottom shows the open network. A task with sub-tasks is counted as those sub-tasks. What was cut no longer counts towards how much is done in a visualiser.

## Layout

The **Layout** menu decides where cards go.

- **Auto layout** arranges cards while you work: what follows goes to the right, and what can happen at the same time is stacked. Moving a card by hand turns it off.
- **Align top, center or bottom** says which side of the cards lines up.
- **Snap to grid** keeps cards you move by hand on the grid. Hold `Alt` to move one freely.
- **Grid, spacing and more** opens the settings.

## Settings

Open **Settings** in the `...` menu. Changes apply right away, and **Reset to defaults** brings everything back. Settings only apply to the browser you are in.

| Setting | What it does |
| --- | --- |
| Snap to grid, Grid size | Whether cards snap when you move them, and in which steps |
| Grid on the canvas | Lines, dots, or hidden |
| Wires snap to pins | How near to a pin you have to let go of a wire |
| Scrolling | Zooms, or moves the canvas. Moving suits a trackpad |
| Wires | Curved, straight or stepped |
| Space between cards | How much room auto layout leaves |
| Start with Parameters open | Whether the side panel is there when you open Solmu |
| Tasks with sub-tasks | A list on the card, or all networks in one view |
| Longest list on a card | How many rows show before the rest folds away |
| Descriptions | In full, two lines, or hidden on cards |
| Show what a task needs | The unfinished work a task is waiting for |
| Auto layout in new requests, Cards in new requests | How a new request starts out |
| New sub-tasks | In parallel, or one after another |
| Department of new tasks | What a new task starts with |
| New visualisers show, New notify nodes listen for | What those nodes start with |

## Shortcuts

| Action | Mouse and keyboard | Touch |
| --- | --- | --- |
| Add a node | `Tab`, or double-click the canvas | Add node |
| Connect | Drag between ports, or click one and then the other | The same |
| Add a connected node | Pull a wire onto empty canvas | The same |
| Move around | Drag the canvas, scroll to zoom | Drag, pinch |
| Remove a task or wire | Select it, then `Delete` | Select a wire, or use Parameters for a task |
| Show everything / the selected task | `H` / `F` | Toolbar |
| Open the sub-tasks of a task | Double-click it, or select it and press `I` | Its network icon, or Parameters |
| Up one level | `U` | The bar at the top left |
| Show all networks, or only cards | `E` | Layout menu |
| Auto layout on or off | `L` | Layout menu |
| Snap to grid on or off | `G` | Layout menu |
| Show or hide parameters | `P` | Toolbar |
| Undo / redo | `Ctrl+Z` / `Ctrl+Shift+Z` | Toolbar |

## Your data

Requests are saved in the browser you use, after every change. That means:

- Nobody else can see them, and you won't find them in another browser or on another device.
- Clearing the browser's data for the site removes them.
- Two tabs with Solmu follow each other. When one takes over the other's changes, its undo history starts again.

In the `...` menu, **Export everything** saves the main board with all requests as a file. That is the best backup. **Export request** saves only the request you are in, without its wires on the main board. **Import a file** opens either one and adds it to what you have.

## Problems

**"Not saved. This browser blocks storage."** The browser does not let the site keep data, for example in a private window. Use **Export everything** before you close the page.

**"Part of your saved work could not be read."** Requests that can be read are still there. The complete save is kept in the browser under `solmu:backup`. To get it, open the browser's developer tools, go to the storage of the site, and copy that value.

**"Solmu ran into a problem."** Your work is saved up to the last change. Reload to go on. If it comes back, use **Download a copy** first, and [open an issue](https://github.com/RobbertGroenendijk/Solmu/issues).

**A merge node says "Not in this browser".** The task it follows was deleted, or is in a request that you have not imported.
