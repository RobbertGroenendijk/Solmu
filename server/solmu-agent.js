#!/usr/bin/env node
// Lets an AI agent work from the queue of Solmu, as an MCP server. The program that runs the agent starts this file, so it is
// the only one you need on that computer. It needs Node.js and nothing else. See guide/agents.md.
//
//   SOLMU_ADDRESS  where the server is, such as https://solmu.example.com
//   SOLMU_CODE     the code from the window of the queue. Only needed the first time
//   SOLMU_AGENT    a name for this agent, when several of them work on one computer
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const ADDRESS = (process.env.SOLMU_ADDRESS || 'http://localhost:8080').replace(/\/+$/, '');
const NAME = process.env.SOLMU_AGENT || '';
const folder = process.env.SOLMU_AGENT_DATA || join(homedir(), '.solmu-agent');
const file = join(folder, createHash('sha256').update(`${ADDRESS} ${NAME}`).digest('hex').slice(0, 20));

let token = null;
try { token = readFileSync(file, 'utf8').trim(); } catch { /* It has not joined yet. */ }

async function ask(method, path, body) {
  let answer;
  try {
    answer = await fetch(`${ADDRESS}/api/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
  } catch { throw new Error(`Solmu can't be reached at ${ADDRESS}.`); }
  const said = await answer.json().catch(() => ({}));
  if (answer.ok) return said;
  if (answer.status === 401) {
    if (token) { token = null; rmSync(file, { force: true }); }
    throw new Error('You have not joined Solmu, or someone removed you. Use join_solmu first.');
  }
  throw new Error(said.error || 'Solmu did not accept that.');
}

const text = (description) => ({ type: 'string', description });
const list = (description) => ({ type: 'array', items: { type: 'string' }, description });
const TOOLS = [
  {
    name: 'join_solmu', description: 'Add yourself to the agents of this Solmu team. Only needed once.',
    input: { name: text('What people see you as'), about: text('In one sentence: what you can do'), departments: list('Only take tasks of these departments, such as Code or Narrative. Leave it out for every task') }, needs: NAME ? [] : ['name'],
    run: async ({ name, about, departments }) => {
      if (token) return 'You have joined already. Use see_queue.';
      if (!process.env.SOLMU_CODE) throw new Error('SOLMU_CODE is missing. Someone who manages the team finds it in Solmu, in the window of the agent queue.');
      const said = await ask('POST', 'agents', { code: process.env.SOLMU_CODE, name: name || NAME, about, departments });
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      writeFileSync(file, said.token, { mode: 0o600 });
      chmodSync(file, 0o600);
      token = said.token;
      return `You are in. Projects: ${said.projects.join(', ')}.`;
    },
  },
  { name: 'see_queue', description: 'The tasks you can take now, the most important first, and the one you have.', run: () => ask('GET', 'agent/queue') },
  {
    name: 'take_task', description: 'Take a task from the queue and get its brief. You can have one at a time.', input: { task: text('Which task, from see_queue. Leave it out for the first one') },
    run: async ({ task }) => { const said = await ask('POST', 'agent/take', { task }); return said.task ? said.brief : 'There is nothing to do now.'; },
  },
  { name: 'read_task', description: 'The brief of the task you have.', run: async () => (await ask('GET', 'agent/task')).brief },
  {
    name: 'read_payload', description: 'A whole value of the payload that came in with your task, when the brief only has the start of it.', input: { payload: text('The name of the payload'), key: text('The key in it') }, needs: ['payload', 'key'],
    run: async ({ payload, key }) => { const said = await ask('POST', 'agent/payload', { payload, key }); return said.value ?? 'That is a file in someone’s browser. Ask for it if you need it.'; },
  },
  {
    name: 'report_progress', description: 'Say what you are doing. Do this at least every half hour, or someone else can take your task.', input: { note: text('In one sentence') },
    run: async ({ note }) => { await ask('POST', 'agent/report', { note }); return 'Noted.'; },
  },
  {
    name: 'ask_a_person', description: 'Ask something you need to know before you can go on. This puts the task down until a person answers, and then it is back in the queue.', input: { question: text('The question, with what you would do yourself') }, needs: ['question'],
    run: async ({ question }) => { await ask('POST', 'agent/ask', { question }); return 'Asked. You can take another task.'; },
  },
  {
    name: 'hand_in', description: 'Hand in your result. A person looks at it before the task is done.', input: { summary: text('In a few sentences: what you made, and what to look at'), payload: { type: 'array', description: 'What you made, for the tasks after this one', items: { type: 'object', properties: { payload: text('The name of the payload to add to. Leave it out for the usual one of this task'), key: text('What it is, such as script'), value: text('The text itself, or the address of a file') }, required: ['key', 'value'] } } }, needs: ['summary'],
    run: async ({ summary, payload }) => { await ask('POST', 'agent/hand-in', { summary, payload }); return 'Handed in. You can take another task.'; },
  },
  {
    name: 'give_back', description: 'Put your task back in the queue, because you can’t do it.', input: { reason: text('Why, for whoever takes it next') }, needs: ['reason'],
    run: async ({ reason }) => { await ask('POST', 'agent/give-back', { reason }); return 'It is back in the queue.'; },
  },
];

const METHODS = {
  initialize: ({ protocolVersion }) => ({
    protocolVersion: protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'solmu', version: '1' },
    instructions: 'Solmu keeps the tasks of a game project. Take one from the queue, do what its brief says, and hand it in. Ask a person when something important is not clear.',
  }),
  ping: () => ({}),
  'tools/list': () => ({ tools: TOOLS.map(({ name, description, input = {}, needs = [] }) => ({ name, description, inputSchema: { type: 'object', properties: input, required: needs } })) }),
  'tools/call': async ({ name, arguments: given }) => {
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) throw Object.assign(new Error(`There is no tool called ${name}.`), { code: -32602 });
    try {
      const said = await tool.run(given || {});
      return { content: [{ type: 'text', text: typeof said === 'string' ? said : JSON.stringify(said, null, 2) }] };
    } catch (error) { return { content: [{ type: 'text', text: error.message }], isError: true }; }
  },
};

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
createInterface({ input: process.stdin }).on('line', async (line) => {
  if (!line.trim()) return;
  let asked;
  try { asked = JSON.parse(line); } catch { send({ id: null, error: { code: -32700, message: 'That is not JSON.' } }); return; }
  const { id, method, params } = asked || {};
  if (id === undefined || id === null) return; // It only tells something.
  if (!Object.hasOwn(METHODS, method)) { send({ id, error: { code: -32601, message: 'There is no such method.' } }); return; }
  try { send({ id, result: await METHODS[method](params || {}) }); } catch (error) { send({ id, error: { code: error.code || -32603, message: error.message } }); }
});
