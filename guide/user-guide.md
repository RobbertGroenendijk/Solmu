# User guide

This is about the **task graph**. The menu at the top left also has the [concept graph](concepts.md), for images and notes. Both show the project that is open.

- [Boards and tasks](#boards-and-tasks)
- [Projects](#projects)
- [Departments](#departments)
- [Your first task](#your-first-task)
- [The main board](#the-main-board)
- [Tasks and sub-tasks](#tasks-and-sub-tasks)
- [Statuses](#statuses)
- [Wires](#wires)
- [Kinds of nodes](#kinds-of-nodes): [task](#task-node), [merge](#merge-node), [combine](#combine-node), [split](#split-node), [milestone](#milestone-node), [approval](#approval-node), [visualiser](#visualiser-node), [template](#from-a-template), [notify](#notify-node)
- [Group boxes and comment boxes](#group-boxes-and-comment-boxes)
- [Telling people](#telling-people)
- [Progress](#progress)
- [Due dates and priorities](#due-dates-and-priorities)
- [Timeline](#timeline)
- [Layout](#layout)
- [Settings](#settings)
- [Searching](#searching)
- [Shortcuts](#shortcuts)
- [Working with a team](#working-with-a-team)
- [Your data](#your-data)
- [Problems](#problems)

## Boards and tasks

There are two things in Solmu: boards and tasks. A board has tasks on it, and every task has a board of its own, to break the work up further. That goes as deep as you like, and every board works the same way.

You start on the **main board**. Like every other board it runs from a start node to a done node, with the tasks in between.

## Projects

A project is a main board with everything in it. Tasks, wires and merge nodes stay inside their project, and so do the [overtime](#timeline) switch and undo.

**Switch** in the menu at the top left: your projects are listed above the boards. **Manage** opens the page where you can:

- add, rename, duplicate and delete projects. Deleting can't be undone, so export the project first if you want a copy;
- see how far each one is;
- export a project as a file, or import one from a file as a new project;
- choose who sees a project, when a [team](#working-with-a-team) shares them;
- choose which departments a project uses. Tasks that already have another department keep it.

What you had before there were projects is in the first one, *My project*.

## Departments

All projects share one list of departments. **Manage departments** in the `...` menu opens it, to add departments, rename them, change their colour or remove them. When you remove one that tasks still have, those tasks keep it, but you can't choose it any more. **Bring back** undoes that.

A project uses all departments, unless you turn some off. After that, new departments are off in that project until you turn them on.

### People and hours

Each department says how many people it has and how long they work. The dates in the timeline, on cards and at milestones follow from that.

![The page to manage departments](images/departments.png)

| Field | When it is empty | What it does |
| --- | --- | --- |
| People | No limit | As many tasks without an owner can happen at the same time. The owners of tasks in the department are some of these people |
| Hours a week | 40 | How long everyone works, spread over five days |
| Overtime a week | 8 | Comes on top of that, only while [Overtime](#timeline) is on |

An estimate of 1 day is always 8 hours of work. Someone who works 20 hours a week needs two days for it.

**Per person** is for people with other hours than the rest. Add them with the name they have as owner of tasks. What you leave empty is the same as the department. If they own a task of another department, they work their own hours there too.

These settings are for all projects, but every project is planned by itself: someone who works on two projects is not shared between them. They are in a [backup](#your-data), and not in the file of a single project. For tasks without a department, a week has 40 hours, and 8 of overtime.

## Your first task

1. Press **Add node**, choose **Task node**, and give it a name.
2. Double-click the card to open its board, which goes from a start node to **Done**.
3. Pull a wire from the start onto empty canvas and choose **Task node**. Give it a name, and pick a department by clicking the label on the card.
4. Keep pulling wires to add what comes next. Wire the last task to **Done**.
5. Click the coloured square on a card to change its status. The task on the main board follows along.

The task *How every node works* on the main board shows each kind of node with an explanation on the card. *How every task feature works* does the same for everything a task can have: statuses, comments, dates, approval, charts and boxes.

![Every kind of node on one board](images/nodes.png)

## The main board

The main board is where you start. Each card on it is a task, and lists the tasks on its own board.

![The main board with a card for every task](images/board.png)

- **Double-click a card** to open its board. Press `U`, or **Main board** at the top left, to go back.
- **Wire cards together** when one has to wait for another. You can also wire a single task on one card to a task on another.
- **Any kind of node works here**, such as a visualiser that shows how several tasks are going.
- **Tasks run in parallel** between the start and done nodes, until you wire them in sequence. A faint line shows how a task without a wire fits in. The done node shows how everything together stands.
- Press `E` to see all boards on one sheet.

## Tasks and sub-tasks

Everything is a task. A task has a name, department, owner, description, Jira link and status, and can be broken up into sub-tasks, as many levels deep as you need.

- A card lists its direct sub-tasks. Click one to read its description.
- **Collapse the list** with the arrow above it. The card then shows how many sub-tasks there are, how many are done, and a small bar with their statuses. Settings decides whether cards start open or collapsed.
- **Move a task to another board** with **Move to…** in Parameters, or **Move this task** in the `...` menu when you are inside it. It keeps its key, its sub-tasks and its wires. Wires that make no sense in the new place are removed, and a message says how many.
- **Double-click a card** to open its board. Its sub-tasks are cards there, with wires of their own, between a start and a done node. The bar at the top left takes you back.
- **The menu at the top** has the main board and every task on it, with their sub-tasks to fold out, and the status of each. Click a task with sub-tasks to open its board. Any other task shows on the board it is on. The bin on a row, or `Delete`, removes that task with everything in it. **Undo** brings it back.
- A sub-task takes over the department and owner of the task it is in, unless it has its own. When departments are mixed, the card lists all of them.
- **Click a department label** on a card with sub-tasks to highlight the ones that have work for that department. Click it again to stop. On a card without sub-tasks, the label changes the department. For a task with sub-tasks, change it in Parameters.
- **Search tasks** at the top right of a board finds tasks on every board, by name, department, owner, key, Jira issue or description. Pick one to go to it. See [Searching](#searching) for patterns and filters.
- Press `E` to see all boards at once, each in a frame.

![A board with the boards inside it in one view](images/boards.png)

![The example with every feature of a task, and Overview at the right](images/task-features.png)

**Overview** is what Parameters shows when nothing is selected. It lists what is running late, what waits for approval, which tasks can start, how much work each person has, and how estimates compare with the time spent. Click a row to go there.

**Owners** can have a link to their Slack profile. Fold out a sub-task on a card to see its owner and open that link, or select a task to see it in Parameters.

**Jira**: paste the link of an issue to show its key on the task and open it from there. Nothing is read from or written to Jira.

**Time estimates**: type how long a task takes in Parameters, such as `4h`, `3d`, `1w 2d` or `1m`. A number alone is in days. A day is 8 hours, a week is 5 days and a month is 4 weeks. Minutes are `30min`. The card shows the estimate at the bottom right.

- A task with sub-tasks adds up what those take. Its own estimate only counts as long as none of them has one, so you can start with a rough guess and break it up later.
- The second bar at the bottom shows the total for the open board and what is left, split by department. Cut tasks don't count.
- You can turn this off in Settings. Your estimates are kept.

**Time spent**: type how long a task really took under its estimate, or press **+ 1h**, **+ 4h** or **+ 1d** while you go. What you spent comes off the estimate, so dates count only what is left. **Overview**, which Parameters shows when nothing is selected, compares estimates with time spent per department, for finished tasks that have both.

**Comments and history** are at the bottom of Parameters. Write a comment and press **Add comment**, or `Ctrl+Enter`. The first time you fill in your name, and you can change it in Settings. In a team it is the name of your account. The card shows how many comments there are, and you can delete your own. **History** lists what changed, when and by whom: the 40 latest changes for each task, from when this was added. Changes to the same field within ten minutes count as one.

**Keys**: every task has a key of six characters, shown in Parameters. It stays the same when you rename or move the task. Merge nodes use it to find what they follow.

## Payloads

Payloads move along the wires, from the start of a board to its end. Every payload has a name, and holds keys with a value, like a struct. Tasks on the way add their part, and tasks further down can get it by its name.

![A task that gets the payload “quest”, and adds a key to it](images/payload.png)

For example: “Quest idea” adds `story` to the payload `quest`, and “Quest outline” adds `steps`. “Write the dialogue” comes after both, so its `quest` has a story and steps, and it can add `speakers` to that.

**Add to the payload**, in the parameters of a task:

1. Press **Add a payload** and give it a name. Choose a name that comes in already to add to that one, or a new name to start another.
2. Fill in keys with a value. A value is a text for now. The address of a page becomes a link.

**Payload get** has a list of every payload that comes in. Choose one, and its keys and values show in the parameters and on the card, each with the task it is from. A task can get several.

- No task takes away what another one added. If two give the same key a value, the last one on the way counts, and the earlier values are still there below it.
- A payload also goes through other nodes, such as approval and combine nodes, and in and out of the boards of tasks.
- The start of a board shows what comes in, under **Payload in**, and the end shows everything that leaves, under **Payload out**. At the start of the main board it is empty.
- A wire with a green-blue line in it carries a payload.
- It is always what those tasks have now, so you can open it before they are done.

Find tasks with `payload:quest`, by the name of a payload or a key, or with `has:payload`.

## Statuses

| Status | Meaning |
| --- | --- |
| To do | Not started. Something before it is not done yet. |
| Awaiting | Not started, and everything before it is done. It can start. |
| In progress | Someone is working on it. |
| In review | Finished, and waiting for someone's approval. What comes after it still waits. |
| Blocked | It can't go on. |
| Done | Finished. |
| Cut | No longer part of the work. |

**Awaiting** comes by itself. You can also set it by hand, to let work start before everything in front of it is done.

**A task with sub-tasks follows them.** It is blocked if any of them is, done when all are, in review when all are done or in review, in progress once any has started, awaiting when at least one can start, and otherwise to do.

**Cutting** a task blocks everything after it that is not done, however far along the wires. Bring the task back or remove the wire to undo that. A cut sub-task no longer counts for the task it is in, unless it is wired to the end there.

## Wires

A wire means that the task on the right waits for the one on the left. You can wire tasks and sub-tasks in any combination.

| Colour | Meaning |
| --- | --- |
| Grey | Still waiting |
| Green | Done, so nothing to wait for |
| Purple | Comes from something that was cut |

**Wires from outside.** When a task waits for something outside the board you are on, the start node lists it under *Comes in*, with a wire to the task that needs it. The Done node lists what waits for work in here, under *Goes out to*. This is the same wire that you see one level up, so removing it in one place removes it in both.

- Pull a wire from a pin in either list to connect more tasks to it.
- *Before everything here* means that the whole board waits for it. *After everything here* means that it waits for the whole board.
- Click a name to go there.

**In Parameters.** At the bottom of a task's Parameters, *Depends on* lists what it waits for and *Needed by* lists what waits for it. Each shows its status and the departments that work on it. You see this in every view, also on the timeline.

- Press **Add a task** under either list and pick one from any board. This adds a wire. Tasks that would have to wait for themselves are left out. The list stays open until you press **Done**, so you can add several.
- Click a name to go to that task.
- Press the cross to remove the wire. Rows without a cross are indirect, and say why: through another node, or because the task around it waits.

Faint lines show where tasks without wires fit in. Solmu refuses a wire that would make work wait for itself, and says why.

## Kinds of nodes

### Task node

A piece of work, as described above.

### Merge node

Waits for tasks on other boards, like an Object Merge in Houdini. A task with sub-tasks counts as all of them. Use it where a wire on the main board would not be clear enough, or to follow work deep inside another task.

- Search for tasks by name, or paste a key. You can pick several.
- With several, it lists them and is done when all of them are. Each has a port of its own, for work that only waits for that one.
- Click a task in the list to go there. Parameters of that task shows where it is merged into.

Merge nodes only find tasks in the same project.

### Combine node

Turns many wires into one. Every task you wire in gets a pin of its own, with its name and status, and there is always an empty pin for the next one. A single pin comes out, and what comes after it waits for all of them. The card also shows how many are done.

Pins are listed in the order of the cards they come from, so wires cross as little as possible. Click a name to go to that task.

When a task already has several wires coming in, select it and press **Combine wires** under *Depends on* in Parameters. Deleting a combine node connects its neighbours again.

A combine node works with wires on the board you are on. To wait for tasks on other boards, use a merge node.

### Split node

The reverse of a combine node. Wire a task with sub-tasks into it, and every sub-task gets a pin of its own on the right, with its name and status. What you wire to a pin only waits for that sub-task, so it can start before the whole task is done.

- It takes one wire. New sub-tasks show up on the node by themselves. When you delete a sub-task, the wire from its pin goes too.
- Wire a combine node into it to get the separate tasks back.
- Wire a pin to another split node to go a level deeper.
- Pull wires from the pins, not from the node as a whole.
- Deleting a split node wires the sub-tasks directly to what came after them.

### Milestone node

A date that everything before it has to make, such as a vertical slice or an alpha. Wire in the last tasks that belong to it; what comes before those counts too. The card shows the date and how much is done. Work after a milestone waits for it.

From the time estimates, it also says whether you will make the date:

| It says | When |
| --- | --- |
| On time | There is a day or more to spare |
| Tight | There is less than a day to spare |
| Running short | The work takes longer than the time there is. The white line in the bar is the date |

It compares the working days until the date, today included, with the longest row of tasks that wait for each other. Tasks next to each other count as done at the same time, unless they have the same owner. While tasks have no estimate it says *so far*. A yellow line then shows how many of the open tasks that is, and Parameters lists them: click one to go there and fill it in. See [Due dates](#due-dates-and-priorities) for how it counts.

**What decides the date** in Parameters lists the tasks that set the date, in order, with the time each still takes. Making one of these shorter is what gets you there sooner. **Highlight them** fades everything else, on the board and on the timeline, as long as the milestone is selected. Tasks that will miss their due date show the same list.

### Approval node

![An approval node, with an orange dot on the tasks that are not approved yet](images/approval.png)

A point where people have to say yes before the work goes on. It lists tasks, each with a tickbox, and what comes after it waits until everything before it is done **and** every task on the list is approved.

**Which tasks are on the list** you choose on the tasks themselves: tick **Include in approval process** in their Parameters. The node lists every ticked task before it, however far back. It stops at an earlier approval node, because what comes before that was approved there. Sub-tasks count one by one. Without any ticked task the node keeps waiting, because nobody looked at anything.

**Who approves** you choose in Parameters of the node: one or more people, and whether all of them have to approve each task, or at least the number you choose.

**Approving** what is on the list happens on the node, on its card or in Parameters. Tick the box behind a task. You can do that once the task is in review or done, and only if you are one of the chosen people. If more people have to, the number before the box shows how many did. Click your own tick to take it back.

Approving never changes the status of a task. The task shows a small dot instead:

- **orange**: has to be approved, and is not yet;
- **green**: approved.

If an approved task is opened again, it has to be approved again. The other tasks stay approved.

**Without an approval node** you can approve a single task too: tick **Approved** in its Parameters, once it is in review or done. It gets the green dot, and Parameters shows who approved it and when. Nothing waits for this, and anyone who can change the task can do it. To see an orange dot until then, tick **Include in approval process** as well. As soon as an approval node lists the task, only the people chosen there count.

**Overview** lists the approval nodes where someone can approve something, with those that wait for you at the top, and finished tasks that have to be approved without a node. Comments and the history, at the bottom of Parameters, show who approved what and who changed the list of people.

Who you are depends on where your projects are. In one browser it goes by **Your name** in Settings, so there it is an agreement and not a lock: anyone who uses that browser can fill in another name. When a [team shares its projects](#working-with-a-team), you choose people from the team, and only they can approve, signed in to their own account. Someone who can only view the project can approve too.

Anyone who can change the board can also change the list of people, or wire around the node. The history shows changes to the list.

### Visualiser node

Shows how work is going at that point: a ring, a bar, bars per status or department, a tile per task, or a number. It counts everything before it, or only what is wired in. Dependencies pass through it, so you can place it in the middle of a wire: select the wire to insert one.

Any other node can show the same charts on its own card. In Parameters, pick one from **Add a visualiser**. You can add as many as you like, also to a visualiser node, and change or remove each of them there. With sub-tasks or wires coming in, every chart has its own choice of what it counts.

### From a template

Not a kind of node, but a task you saved before. Select a task and press **Save as template** at the bottom of Parameters. It keeps the task with everything inside: sub-tasks, wires, departments, owners and estimates. Statuses, dates, Jira links, time spent and comments are left out. Then pick **From a template** when you add a node, as often as you like.

**Templates** in the `...` menu is where you rename or delete them. All projects share them.

### Notify node

Tells people about the tasks wired into it. See below.

## Group boxes and comment boxes

![Two nodes in a group box](images/boxes.png)

Boxes keep a board tidy. They only organise what you see: they have no wires, and change nothing about statuses, progress or the timeline.

Add one with **Add node**, or with `Shift+O` for a group box and `Shift+P` for a comment box. Click its title to change it in Parameters, or double-click to go straight to the title there. A group box has its title above the outline and in the same colour, on the left, in the center or on the right. A comment box has a title and a description in it.

Both have the same settings for how they look:

| Setting | Range | A new group box | A new comment box |
| --- | --- | --- | --- |
| Font size | 10 to 96 px | 18 px | 18 px |
| Background opacity | 0% (none) to 100% (solid) | 0% | 100% |
| Outline thickness | 0 (none) to 16 px | 2 px | 2 px |

You also choose the colour, from the list or one of your own. A large font stays readable when you zoom out.

A **group box** holds nodes together:

- Drag a card into the box to put it in, and out of it to take it out. You can do the same with the list in Parameters.
- Drag the box by its title, and everything in it moves along.
- Drag the corner to make it larger. Cards that it reaches around then go in. It never gets too small for what is in it.
- Double-click inside it to add a node there.
- With a card selected, `Shift+O` makes a box around that card.
- A node is in one group box at a time, and a group box can't be in another one.

With **auto layout**, a group box is as large as its nodes need, and other cards stay out of it. Dragging a card in or out keeps auto layout on. Moving the whole box turns it off.

A **comment box** is a note that goes anywhere, and never holds nodes. It stays where you put it, also with auto layout. Cards that end up in the same place are drawn over it. Comment boxes don't show while the boards of sub-tasks are shown in place.

Deleting a box leaves the nodes in it on the board.

## Telling people

A **notify node** listens for the changes you choose:

| Option | When |
| --- | --- |
| On change | Any change of status |
| On awaiting | A task can start |
| On start | A task is in progress |
| On review | A task is ready to be approved |
| On block | A task is blocked |
| On complete | A task is done |
| On all complete | Everything wired in is done |
| On cut | A task is cut |

It collects updates until you send them, so ten changes make one message. A status that changes back before you send leaves nothing behind. The node and the bell at the top show what is waiting.

**Notify downstream**, in Parameters of a task, writes one message for everyone who depends directly on it.

Solmu does not send anything by itself. For email it opens your mail app with the message filled in. For Slack it copies the message and opens the person's profile, and you paste it there.

## Task requests

![The window with task requests: two for 3D art and Code, and one for Audio](images/task-requests.png)

Someone who works in the [concept graph](concepts.md#task-requests) can ask for a task there. When there are open requests, the button **Requests** at the top shows how many. It opens a window that lists them per department, with the most urgent first. A request for several departments is in the list of each. You can also show only one department.

- **Make task** adds a task to the board you have open, with the title, description, priority and date of the request, and the department you pressed it for. Undo takes the task away, and opens the request again.
- **Choose a task** is for when there is one already.
- **Show in concept graph** takes you to the request.

Either way the request is fulfilled and leaves the list. One task fulfils a request, also when it was for several departments. Parameters of the task show the request under **Requested in the concept graph**. Click it to go there, or press the cross to open it again.

The window is also under **Task requests** in the `...` menu. Requests stay in the browser where they were made, just like the rest of the concept graph. A team doesn't share them yet.

## AI agents

Set **Done by** to **An AI agent** in the parameters of a task, and it goes in the agent queue. Open that with **Agents** at the top. There you answer questions, and accept results or send them back. See [AI agents](agents.md).

## Progress

The bar at the bottom shows how many tasks of the open board have each status. With [time estimates](#tasks-and-sub-tasks), a second bar shows the time per department. On a phone the bars are thin lines: tap them to see the numbers. A task with sub-tasks is counted as those sub-tasks. What was cut no longer counts towards how much is done in a visualiser.

## Due dates and priorities

**Due date**: set it in Parameters. Under it you see when the task can be ready, from its estimate and everything it waits for. If that is after the due date, the task turns red and shows how many days late it will be. **Overview**, which Parameters shows when nothing is selected, lists everything that is running late on the open board and inside it.

How Solmu works out when something can be ready:

- It starts from today, and skips weekends. How much gets done in a day depends on the [hours people work](#people-and-hours).
- A task starts as soon as everything before it is ready and its owner is free.
- Someone does one task at a time. First what they started, then what is most urgent, and then what has the most work waiting behind it. Tasks without an owner are done by whoever is free in their department. If it doesn't say how many people it has, they can all happen at the same time. Sub-tasks have the owner of the task around them, unless they have their own.
- Work in progress takes its estimate, less the [time spent](#tasks-and-sub-tasks). Once that is all used, nobody knows how long it still takes, and the date says *or later*.
- A task without an estimate counts as no time at all. The date then says *or later*.

**Priority**: urgent, high, normal or low. Sub-tasks follow the task they are in, unless you choose another one. Cards show an arrow for every priority but normal, and the Awaiting list in Overview puts the most urgent first.

## Timeline

Press **Timeline** at the top, or `T`, to see the open board on a calendar. Press it again to go back to the cards.

![The timeline of the main board](images/timeline.png)

- A bar runs from when a task can start to when it can be ready. It has the colour of its status. A dashed box is a task without an estimate.
- To the right of the name is the estimate, such as `4h`, `3d`, `1w` or `1m`. For a task with sub-tasks they are added up, so its bar can be shorter when work happens at the same time. On a phone you see the two longest parts.
- A white mark is a due date. Red means it won't be made. A diamond is a milestone.
- Click a task to open its parameters. Lines show what it waits for and what waits for it. Double-click to open its board.
- **Add a task** with the plus button at the top. With a task selected it says **Sub-task**, and the new one goes inside that task. Press an empty spot first to add a task to the board itself.
- **The three dots** behind a task have more: open its board, show it on the board, add a sub-task or a task after it, move it, or delete it.
- The arrow in front of a name shows its sub-tasks, and **−** and **+** zoom.
- Work that is done or cut is not shown. The line at the bottom says how much that is.

**Overtime** shows the dates with overtime included. How much that is, you set for each department or person. **People and hours** next to it takes you there, and **Back** brings you to the timeline again. The switch counts for the whole project, so dates on cards and milestones always say the same as the timeline. Estimates stay the same, because the work doesn't change.

**Work per person** in Overview shows how much each owner has left, and when that can be done.

If tasks have no estimate, a line at the top says how many. **Fill in 1 day for each** gives them all one, on this board and inside its tasks, so there is something to look at. You can undo it, or change them one by one.

You can't drag the bars. They move when you change estimates, dependencies or statuses. To change what a task waits for without leaving the timeline, use *Depends on* and *Needed by* in [Parameters](#wires).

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
| Wires: shape | Curved, rounded corners, sharp corners, angled or straight |
| Wires: width | Thin, normal, thick or bold |
| Wires: colour | Only done and cut stand out, or always the status of the task a wire comes from |
| Wires: arrows | None, in the middle or at the end, pointing the way the work flows |
| Space between cards | How much room auto layout leaves |
| Start with Parameters open | Whether the side panel is there when you open Solmu |
| Tasks with sub-tasks | A list on the card, or all boards in one view |
| Lists on cards start | Open or collapsed. Changing it applies to every card, also ones you opened or collapsed yourself |
| Longest list on a card | How many rows show before the rest folds away |
| Descriptions | In full, two lines, or hidden on cards |
| Time estimates | The fields on tasks, the time on cards, the bar per department, and work per person in Overview |
| Your name | Shows with your comments and changes |
| Remind me to make a backup | Every day, week or month that something changed, or never |
| Show what a task needs | The unfinished work a task is waiting for |
| Auto layout on new boards, Cards on new boards | How the board of a new task starts out. Cards line up as on the board around it, unless you choose otherwise |
| New tasks | In parallel, or one after another, on every board |
| Department of new tasks | What a new task starts with |
| New visualisers show, New notify nodes listen for | What those nodes start with |

## Searching

While there is something in the search bar, matching tasks stay bright on the board and the rest fades. A collapsed card shows how many were found inside it. Press outside the list to see the board, and the cross to stop.

The **i** in the search bar explains all of this too, with examples to click.

| Type | To find |
| --- | --- |
| `jump` | Text anywhere in a name, department, owner, key, Jira issue or description |
| `"final sheet"` | Words that belong together |
| `final*`, `*sheet`, `?ace` | A pattern for the whole name: `*` is any text, `?` is one character |
| `depth:1`, `depth:2-3`, `depth:3+`, `depth:<3` | Tasks at that depth. The main board is depth 1 |
| `in:*attack` | Everything inside a task, however deep |
| `*attack/*`, `*attack/**` | A path from the main board: directly inside a task, or at any depth |
| `**/final*` | A name at the end of any path |
| `dept:audio` | A department, or `dept:none` |
| `status:blocked` | A status. `status:todo` is To do |
| `priority:urgent,high` | A priority, also when a sub-task takes it over |
| `due:late`, `due:overdue` | Won't make its due date, or is past it already |
| `due:today`, `due:week`, `due:month` | Due today, or not finished and due within a week or month. `due:none` is without a due date |
| `due:<2027-03-01` | Due before a date. Also `>`, `<=` and `>=` |
| `owner:anna`, `jira:GAME-12` | An owner or Jira issue, or `none` for tasks without one |
| `payload:quest` | Adds to a payload with that name or key, or gets it |
| `by:agent`, `by:person` | Who does it. Also the name of an agent |
| `has:subtasks` | Also `has:owner`, `has:jira`, `has:estimate`, `has:spent`, `has:comments`, `has:payload`, `has:due`, `has:department` and `has:description` |
| `name:`, `key:`, `desc:` | Text in only the name, key or description |

- A space means both: `depth:2 dept:code`.
- A comma means one or the other: `dept:audio,vfx`.
- A minus means not: `-status:done`.
- Filters take patterns too: `owner:a*`.

## Shortcuts

| Action | Mouse and keyboard | Touch |
| --- | --- | --- |
| Add a node | `Tab`, or double-click the canvas | Add node |
| Add a group box, around the selected card if there is one | `Shift+O` | Add node |
| Add a comment box | `Shift+P` | Add node |
| Search tasks | `/` or `Ctrl+K` | The magnifying glass at the top right |
| Connect | Drag between ports, or click one and then the other | The same |
| Add a connected node | Pull a wire onto empty canvas | The same |
| Move around | Drag the canvas, scroll to zoom | Drag, pinch |
| Remove a task or wire | Select it, then `Delete` | Select a wire, or use Parameters for a task |
| Show everything / the selected task | `H` / `F` | Toolbar |
| Open the board of a task | Double-click it, or select it and press `I` | Its door icon, or Parameters |
| Up one level | `U` | The bar at the top left |
| Show all boards, or only cards | `E` | Layout menu |
| Auto layout on or off | `L` | Layout menu |
| Snap to grid on or off | `G` | Layout menu |
| Timeline, or back to the cards | `T` | Toolbar |
| Show or hide parameters | `P` | Toolbar |
| Undo / redo | `Ctrl+Z` / `Ctrl+Shift+Z` | Toolbar |

## Working with a team

By default everything is in your own browser. To work on the same projects with others, connect Solmu to a database. One person sets it up, and becomes the first manager.

### Connecting

Open **... > Share with a team**, or **Team** at the top of the page to manage projects.

![Choosing a database](images/database.png)

1. Choose [Supabase](supabase.md), [Firebase](firebase.md) or [your own server](server.md). Supabase is the quickest to try.
2. Follow the steps, fill in the address and key, and press **Test the connection**. It says what is missing.
3. Connect, and make your account or sign in.
4. Choose which projects in this browser to share. They stay in this browser as well.

This is only for your own browser, until you publish the app with the database in it. The links you make take the database along, and Solmu asks people whether they trust it before it connects.

### People and roles

The menu now has **Team**.

![The people in a team, with their roles](images/team.png)

| | Manager | Editor | Viewer |
| --- | --- | --- | --- |
| See projects | All | Those they have access to | Those they have access to |
| Change them | Yes | Yes | |
| Approve something they were chosen for | Yes | Yes | Yes |
| Invite people, change roles and access, remove people | Yes | | |

- **Invite someone**: choose a role and which projects they see, and press **Make a link**. It is for one person, works once, and lasts a week. To try it yourself, open it in a private window.
- **Change a role** in the list. It counts right away.
- **Limit a project** to some people under **Manage projects**, with **Open to the team**. Or choose the projects of one person under **Team**, with **Sees ... projects**.
- **Remove someone** with the bin. Their tasks and comments stay.
- **A forgotten password**: with Supabase and Firebase you get an email, from **Forgot your password?** on the page to sign in. On your own server, a manager makes a link with **New password**.

### Working at the same time

- Changes show up for the others by themselves. If two people change different things about a task, both stay. For the same field, the last one counts.
- **Undo** only takes back what you did.
- Without a connection you can go on. The bar at the top says so, and your changes are sent when it is back.
- Projects, departments and templates are shared. [Concept graphs](concepts.md) are not yet: those stay in your browser. Settings, collapsed cards and the board you have open are your own.
- Your name on comments and changes is that of your account.

**Sign out** is in the `...` menu. **Disconnect**, under **Team**, goes back to the projects in your own browser. Nothing is removed from the database.

## Your data

This is about working on your own. When a team shares its projects, they are in the [database](#working-with-a-team) that you chose.

Your work is saved in the browser you use, after every change. That means:

- Nobody else can see it, and you won't find it in another browser or on another device.
- Clearing the browser's data for the site removes it.
- Two tabs with Solmu follow each other, and changes from both are kept. Undo only takes back what you did in that tab.

**Back up everything** in the `...` menu saves all projects, with their concept graphs, and the departments and templates in one file. Solmu reminds you when there are changes that no backup has: after a week, or as you choose in Settings. To put a backup back, open **Manage projects** and choose **Import a project or backup**. **Restore** replaces the projects that are here too, and leaves others alone. **Add as copies** keeps both.

**Export this project** saves only the open project, with its departments. **Export this task** saves only the task whose board you are on, without its wires to the outside. **Import a file** opens either one and adds it to the board you are on.

You start with four example tasks. *Make a character model* and *Make an attack* show how real work could look. *How every node works* explains each kind of node, and *How every task feature works* everything a task can have, such as statuses, comments, Jira links and charts. The people, addresses and times in them are made up.

**Reset the examples** in the `...` menu makes the four example tasks new again, with dates that count from today. What you changed in them is replaced, and examples you deleted come back. Your other tasks stay as they are, and you can undo it.

### Large projects

Solmu works with more than 10,000 tasks in one project. It is quickest when they are spread over many boards, because a board only draws what is on it.

The limit is the room that a browser gives to one site, which is about five million characters for all your projects together. A task takes about 220 of those. Descriptions, comments and the history of changes come on top, so a project that has been in use for a while can fill it with around 10,000 tasks. When it is full, a red message says that your work is not saved.

## Problems

**"Your last change was not accepted, so it was taken back."** The database refused it, for example because someone just changed your role or your access to the project.

**"Solmu can't open your team."** The page says why, such as a database that can't be reached or is not set up yet. **Change database** lets you check the connection, or go back to only this browser.

**"Not saved. This browser is full or blocks storage."** The browser has no room left, or it does not let the site keep data, for example in a private window. Use **Back up everything** before you close the page.

**"Part of your saved work could not be read."** Tasks that can be read are still there. The complete save is kept in the browser under `solmu:backup`. To get it, open the browser's developer tools, go to the storage of the site, and copy that value.

**"Solmu ran into a problem."** Your work is saved up to the last change. Reload to go on. If it comes back, use **Download a copy** first, and [open an issue](https://github.com/RobbertGroenendijk/Solmu/issues).

**A merge node says "Not in this browser".** The task it follows was deleted, or is in a task that you have not imported.
