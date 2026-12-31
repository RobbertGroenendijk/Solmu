# Solmu

A node-based dependency tracker for game development. It is inspired by Houdini's network editor, and flows from left to right: a board starts on one side, departments add the tasks it takes, and it ends at done.

**[Open Solmu](https://robbertgroenendijk.github.io/Solmu/)**. It runs in your browser, without an account.

![A board in Solmu, with tasks from several departments wired together](guide/images/overview.png)

## What it does

- **Shows what waits for what.** Wire tasks and sub-tasks together. A task turns to *awaiting* by itself once everything before it is done.
- **Breaks work up as far as you like.** Every task has a board of its own, for the tasks inside it.
- **Starts from one main board.** It works like any other board, and everything else is inside its tasks.
- **Adds up time estimates** per department, for every board.
- **Plans per person.** Tasks with the same owner come after each other, and you see how much work everyone has left.
- **Learns from what work really took**, next to the estimates.
- **Remembers what was said and changed** on every task, and keeps templates for work that comes back.
- **Warns about dates.** Set due dates and milestones, and see on a timeline what won't be ready in time, and which tasks decide that.
- **Finds any task.** Search by name, department, owner, priority or due date, on every board at once.
- **Connects separate boards.** A merge node waits for tasks anywhere else.
- **Shows progress** at any point, in rings, bars, tiles or numbers.
- **Collects updates for people** and prepares one Slack or email message, instead of one for every change.
- **Arranges itself**, with parallel work stacked and sequential work side by side.

## Documentation

| | |
| --- | --- |
| [User guide](guide/user-guide.md) | Nodes, statuses, wires, layout, shortcuts and where your data is |
| [Developer guide](guide/development.md) | How the code works, the data format, and how to add to it |
| [Sharing](guide/sharing.md) | How a team shares projects, and choosing a database for it |
| [Supabase](guide/supabase.md) | The quickest way to try sharing |
| [Adding a database](guide/adding-a-database.md) | For developers: making Solmu work with another one |
| [Your own server](guide/server.md) | Running Solmu for a team on your own computer or server |
| [Firebase](guide/firebase.md) | Doing the same with Firebase |
| [Contributing](CONTRIBUTING.md) | Setting up, checks before a change, and publishing |

The task *How every node works* in the app shows each kind of node in use.

## Good to know

- Your work is saved **only in the browser you use**. Other people can't see it, and clearing the browser's data removes it. Use **Back up everything** in the `...` menu for a copy, or **Export this task** to pass one on.
- Solmu does not send messages by itself. It opens your mail app, or copies the message and opens a Slack profile.
- Jira issues are links. Nothing is read from or written to Jira.

## Run it yourself

You need [Node.js](https://nodejs.org/) 22 or newer.

```bash
git clone https://github.com/RobbertGroenendijk/Solmu.git
cd Solmu
npm install
npm run dev     # http://localhost:5173
```

Built with React and esbuild, and hosted on GitHub Pages.
