// Tasks to use again, with everything inside them. All projects share them.
import { newId } from './graph.js';
import { readGraph, withOwnKeys } from './read.js';
import { readShared, writeShared } from './shared.js';

const KEY = 'solmu:templates';
const ends = [{ id: 'start', kind: 'start' }, { id: 'done', kind: 'done', name: 'Done' }];

/** A task as it is before anyone starts: without statuses, dates, links to Jira, time spent, approvals, comments and history. Payloads keep their keys and not the values. */
function asNew(node) {
  const { comments, history, spent, approvals, approved, run, payload, ...rest } = node;
  return {
    ...rest, ...(payload ? { payload: payload.map((p) => ({ ...p, keys: p.keys.map((k) => ({ ...k, type: 'string', value: '' })) })) } : {}), status: 'todo', due: null, jira: null,
    inside: node.inside && { ...node.inside, nodes: node.inside.nodes.map(asNew), wires: node.inside.wires.map(({ seen, ...w }) => w) },
  };
}

/** One template from storage or a file: { id, name, task }, or null when it is something else. */
function read(raw) {
  if (!raw?.task || typeof raw.task !== 'object') return null;
  try {
    const { nodes } = readGraph({ id: 'template', nodes: [...ends, { ...raw.task, id: 'task', kind: 'work' }], wires: [] });
    const task = nodes.find((n) => n.id === 'task');
    return { id: /^[\w-]+$/.test(raw.id ?? '') ? raw.id : newId(), name: typeof raw.name === 'string' ? raw.name : task.name, task };
  } catch { return null; }
}
export const readTemplates = (list) => (Array.isArray(list) ? list : []).map(read).filter((t, i, all) => t && all.findIndex((o) => o?.id === t.id) === i);

export function loadTemplates() {
  try { return readTemplates(JSON.parse(readShared(KEY))); } catch { return []; }
}
/** Returns false when there is no room for them. */
export function saveTemplates(list) {
  try { writeShared(KEY, JSON.stringify(list)); return true; } catch { return false; }
}
export const makeTemplate = (task) => ({ id: `t-${newId()}`, name: task.name.trim() || 'Untitled task', task: asNew(task) });

/** A new task from a template. Every task in it gets a key of its own, and merge and split nodes inside follow along. */
export function fromTemplate({ task }) {
  const alone = { nodes: [task], wires: [] };
  return { ...withOwnKeys(alone, [alone]).nodes[0], id: newId() };
}
