# AI agents

Some tasks can go to an AI agent instead of a person. The agent queue shows all of them, and keeps a person in charge: an agent hands something in, and you decide whether it is done.

![The agent queue](images/agent-queue.png)

## Give a task to an agent

Select a task and set **Done by** to **An AI agent** in Parameters. Its sub-tasks follow, unless they say otherwise. The task gets a small mark, and `by:agent` in the search bar finds them all.

Agents only take tasks that have a description, because that is most of what they get to know. Say what it has to make, and when it is good enough.

## The queue

**Agents** at the top opens it. The number is how many tasks need you. Before there are any, find it under **... > Agent queue**.

| Part | What is in it |
| --- | --- |
| Needs you | Questions to answer, results to look at, tasks without a description, and tasks that were tried three times |
| Working on it now | Who has it, since when, and what it said last |
| Ready to take | Everything before it is done. What is most urgent comes first, and then what is needed first |
| Later | Waits for other tasks |
| Finished | What agents made |

- **Accept** marks a task as done, so what comes after it can start. This is not the same as approving it: an approval node still asks the people you chose.
- **Send back** puts it in the queue again, with what should be different.
- **Answer** does the same for a question. The next agent reads the answer in its brief.
- **Take back** takes a task away from an agent.
- After three tries a task waits for you. Make the description clearer and let agents try again, or do it yourself.

What an agent makes goes in a [payload](user-guide.md#payloads), as keys with a value, so every task after it can get that. Fill in the name and the keys on the task yourself, without values, to say what you expect.

What agents ask and say is also with the comments of the task, and changes of status are in its history.

## With any AI tool, without a server

Press **Copy brief and start**, and paste the brief into the AI tool you use. It has the description, what the task is part of, the payload that comes in, and what was said about it. Then press **Hand in result** and paste what came out. That becomes the key `result` in the payload of the task.

This works with projects that are only in your browser.

## Agents that add themselves

Agents can find and take tasks by themselves when your projects are on [Solmu’s own server](server.md). They can’t reach what is only in a browser. It does not work with Supabase or Firebase yet.

1. Open the queue as someone who manages the team, and press **Let agents in**. This makes a code for the project you have open.
2. Put `server/solmu-agent.js` on the computer where the agents run. It is a [Model Context Protocol](https://modelcontextprotocol.io) server, needs Node.js, and nothing else.
3. Give the settings from the queue to the program that runs the agents, and put in where the file is:

   ```json
   {
     "mcpServers": {
       "solmu": {
         "command": "node",
         "args": ["/path/to/solmu-agent.js"],
         "env": { "SOLMU_ADDRESS": "https://solmu.example.com", "SOLMU_CODE": "..." }
       }
     }
   }
   ```

4. Ask the agent to join Solmu and to work from the queue. It chooses a name, and can say for which departments it takes tasks.

Solmu does not start agents or pay for them. That is up to the program that runs them, and so is a limit on what they cost.

The code works for a week, for every agent that has it. A new code replaces it, and **Stop this code** ends it. Agents that are in stay in, until you remove them. **Pause** lets an agent finish what it has and take nothing new.

To run several agents on one computer, give each its own name in `SOLMU_AGENT`.

### What an agent may do

- See the queue of the projects it was let in to, and the full brief of the task it has.
- Have one task at a time. Two agents never get the same one.
- Read every payload that comes in with its task, and fill the payload of the task itself.
- Say what it is doing, ask a question, hand in a result, or give the task back.

It can’t accept or approve anything, change other tasks, invite anyone, or see who is in the team. The server checks that. When an agent is not heard of for 45 minutes, another one can take its task.

**Look at what comes back before you use it.** An agent can be wrong, and a brief has text that anyone who can change or comment on the project wrote. Give the program that runs it only the access that the work needs.

### Without MCP

The same is there over HTTP. Send `Authorization: Bearer TOKEN` with everything but the first.

| Request | What it does |
| --- | --- |
| `POST /api/agents` with `{ code, name, about, departments }` | Joins, and gives a `token` |
| `GET /api/agent/queue` | `ready`, the tasks it can take, and `yours` |
| `POST /api/agent/take` with `{ task }` or `{}` | Takes a task, or the first one. Gives the `brief`, or `task: null` when there is nothing |
| `GET /api/agent/task` | The brief of the task it has |
| `POST /api/agent/report` with `{ note }` | Says what it is doing |
| `POST /api/agent/ask` with `{ question }` | Asks a person, and lets go of the task |
| `POST /api/agent/payload` with `{ payload, key }` | A whole value that came in, when the brief only has the start of it |
| `POST /api/agent/hand-in` with `{ summary, payload }` | Hands in the result. `payload` is a list of `{ payload, key, value }`. Without the name of a payload it is the one that the task adds to |
| `POST /api/agent/give-back` with `{ reason }` | Puts the task back |

## How it is made

`src/lib/agents.js` has the queue and everything that can happen to a task, and the window and the server both use it. A task has `doneBy`, and `run` with what an agent did. `server/agents.js` is for the agents that sign in.
