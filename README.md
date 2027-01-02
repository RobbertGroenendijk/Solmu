# Solmu

A suite of tools for making games. The menu at the top left switches between them, and they share the same projects:

- **Task graph**: a node-based dependency tracker, inspired by Houdini's network editor. It flows from left to right: a board starts on one side, departments add the tasks it takes, and it ends at done.
- **Concept graph**: image and text nodes, with wires that show how they relate. Statuses, departments, approval, and merge, combine and split nodes work as in the task graph. An image has a list of notes that you can draw on it for, and wire other nodes to. A collage is a board of its own with images inside, and shows all of them together. A task request node asks the departments you choose for a task in the task graph. This is a first version.

**[Open Solmu](https://robbertgroenendijk.github.io/Solmu/)**. It runs in your browser, without an account. When you want to work with others, you connect it to a database.

![A board in Solmu, with tasks from several departments wired together](guide/images/overview.png)

## What the task graph does

**Boards and tasks**

- **Shows what waits for what.** Wire tasks and sub-tasks together. A task turns to *awaiting* by itself once everything before it is done, and what comes after a task that was cut is blocked.
- **Breaks work up as far as you like.** Every task has a board of its own, for the tasks inside it. It all starts from one main board, and you can have several projects.
- **Has nodes for more than tasks:** [merge](guide/user-guide.md#merge-node), [combine](guide/user-guide.md#combine-node), [split](guide/user-guide.md#split-node), [milestone](guide/user-guide.md#milestone-node), [approval](guide/user-guide.md#approval-node), [visualiser](guide/user-guide.md#visualiser-node) and [notify](guide/user-guide.md#notify-node).
- **Keeps boards tidy.** Auto layout stacks parallel work and puts sequential work side by side. Group boxes and comment boxes, as in Houdini, organise the rest.
- **Finds any task.** Search by name, department, status, owner, priority or due date, with patterns and depth, on every board at once.
- **Saves work that comes back** as a template.

**Planning**

- **Adds up time estimates** per department, and compares them with the time work really took.
- **Shows a timeline.** Dates follow from the estimates, what waits for what, and how many people a department has and how long they work. With or without overtime.
- **Warns about dates.** See which tasks and milestones won't make it, and which tasks decide that.
- **Shows how much work each person has left.**

**Working together**

- **Shares projects with a team**, through Supabase, Firebase or a server of your own. Managers invite people, choose their role, and decide who sees which project.
- **Asks for approval.** Chosen people tick off tasks on an approval node before the work goes on.
- **Remembers what was said and changed** on every task.
- **Collects updates for people** and prepares one Slack or email message, instead of one for every change.
- **Links to Jira issues and Slack profiles.**

| | |
| --- | --- |
| ![The timeline of the main board](guide/images/timeline.png) | ![The boards of sub-tasks in one view](guide/images/boards.png) |
| The timeline | Boards inside a board |
| ![An approval node that lists two tasks](guide/images/approval.png) | ![The page to invite people and choose their roles](guide/images/team.png) |
| Approving tasks | Managing a team |

## Documentation

| | |
| --- | --- |
| [User guide](guide/user-guide.md) | Everything the app can do, with a list of shortcuts and search filters |
| [Concept graph](guide/concepts.md) | Images, collages, palettes, links and videos, with drawing, comments and wires |
| [Developer guide](guide/development.md) | How the code works, the data format, and how to add to it |
| [AI agents](guide/agents.md) | Giving tasks to AI agents, and looking at what they make |
| [Sharing](guide/sharing.md) | Choosing a database for a team, and how sharing works |
| [Supabase](guide/supabase.md) | The quickest way to try sharing |
| [Adding a database](guide/adding-a-database.md) | For developers: making Solmu work with another one |
| [Your own server](guide/server.md) | Running Solmu for a team on your own computer or server |
| [Firebase](guide/firebase.md) | Doing the same with Firebase |
| [Contributing](CONTRIBUTING.md) | Setting up, checks before a change, and publishing |

In the app itself, the task *How every node works* shows each kind of node, and *How every task feature works* everything a task can have.

## Good to know

- Without a database, your work is saved **only in the browser you use**. Other people can't see it, and clearing the browser's data removes it. Use **Back up everything** in the `...` menu for a copy.
- Concept graphs are always kept in your own browser for now, also when a team shares its projects.
- Sharing is new. The server of your own was tested from end to end. Supabase and Firebase were tested with stand-ins, and not on a real project yet. Keep a backup when you try them.
- Solmu does not send messages by itself. It opens your mail app, or copies the message and opens a Slack profile.
- Jira issues are links. Nothing is read from or written to Jira.

## Run it yourself

You need [Node.js](https://nodejs.org/) 22 or newer.

```bash
git clone https://github.com/RobbertGroenendijk/Solmu.git
cd Solmu
npm install
npm run dev     # http://localhost:5173
npm test        # the tests
npm run server  # the server for a team, see guide/server.md
```

Built with React and esbuild, and hosted on GitHub Pages.
