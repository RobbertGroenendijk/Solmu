// The work of a project: reading it, also from earlier versions, and saving it. Where it is kept is up to shared.js.
import { emptyMain, mainWith, readMain } from './board.js';
import { addTimes, refreshExamples as refreshTasks } from './examples.js';
import { newId } from './graph.js';
import { FIRST, boardKey, loadProjects } from './projects.js';
import { readGraph } from './read.js';
import { NODES_ID, sampleGraphs } from './sample.js';
import { isTeam, listenShared, readShared, removeShared, writeShared } from './shared.js';
import { carryOver } from './team/rows.js';

// From when every board was a request apart from the others, and from when nodes held tasks. They are read once and never
// changed, so they stay behind as a copy.
const OLD_KEYS = ['solmu:v2', 'solmu:v1'];

/** A short code for what a board says, whatever its layout. */
export function fingerprint(graph) {
  const said = (g) => [
    g.nodes.map((n) => [n.id, n.name, n.description, n.department, n.owner, n.status, n.jira, n.inside && said(n.inside), ...(n.sources || []), ...[n.charts, n.when, n.people, n.view, n.scope].filter(Boolean)]),
    g.wires.map((w) => [w.from, w.to]),
  ];
  let code = 0;
  for (const c of JSON.stringify(said(graph))) code = (Math.imul(code, 31) + c.codePointAt(0)) | 0;
  return code;
}

// Examples from earlier versions. An untouched one makes way for the current examples; one you changed is kept.
const OLD_EXAMPLES = {
  'example-character': [-241581927],
  'example-untidy': [1252408070],
  'example-model': [1528667725],
  'example-attack': [244708569],
  'example-character-2': [-2057784775],
};

// These were improved later. The new one takes the place of the earlier one, if you did not change that.
const REPLACED = [
  { id: 'example-1-attack', print: -1427399672, by: 'example-2-attack' },
  { id: 'example-1-nodes', print: 1205396826, by: NODES_ID },
  { id: 'example-2-nodes', print: 1535174438, by: NODES_ID },
];
const replaceExamples = (doc) => REPLACED.reduce(({ graphs, current }, { id, print, by }) => {
  const old = graphs.find((g) => g.id === id && fingerprint(g) === print);
  // Their merge nodes point at this one.
  if (!old || !graphs.some((g) => g.id === 'example-1-character')) return { graphs, current };
  const next = sampleGraphs().find((g) => g.id === by);
  return { graphs: graphs.map((g) => (g === old ? next : g)), current: current === id ? by : current };
}, doc);

function refreshExamples({ graphs, current }) {
  const isOld = (g) => g.id === 'example' || g.id in OLD_EXAMPLES;
  if (!graphs.some(isOld)) return { graphs, current };
  const examples = sampleGraphs().filter((e) => !graphs.some((g) => g.id === e.id));
  const kept = graphs
    .filter((g) => !isOld(g) || (g.id !== 'example' && !OLD_EXAMPLES[g.id].includes(fingerprint(g))))
    .map((g) => (isOld(g) ? { ...g, id: newId() } : g));
  return { graphs: [...examples, ...kept], current: kept.some((g) => g.id === current) ? current : examples[0]?.id };
}

// The example of every node came later. Whoever was here before gets it once, so deleting it is final.
const EXAMPLES_KEY = 'solmu:examples';
function addNodesExample({ graphs, current }) {
  if (!graphs.length || localStorage.getItem(EXAMPLES_KEY) || graphs.some((g) => [NODES_ID, 'example-1-nodes', 'example-2-nodes'].includes(g.id))) return { graphs, current };
  const example = sampleGraphs().find((g) => g.id === NODES_ID);
  // Its merge node needs another board to follow.
  const isThere = graphs.some((g) => g.id === 'example-1-character' && g.nodes.some((n) => n.id === 'model'));
  const source = graphs[0].nodes.find((n) => n.kind === 'start').key;
  const nodes = isThere ? example.nodes : example.nodes.map((n) => (n.kind === 'merge' ? { ...n, sources: [source] } : n));
  return { graphs: [...graphs, { ...example, nodes }], current };
}

// Whether examples from before there were time estimates got theirs.
const TIMES_KEY = 'solmu:example-times';

// A save that could not be read completely is kept here, because the next save replaces it.
const BACKUP_KEY = 'solmu:backup';

function keepCopy(text) {
  try { localStorage.setItem(BACKUP_KEY, text); } catch { /* No room for it. */ }
}

/** Reads every board that can be read, and counts the others. */
function readAll(list) {
  const graphs = list.flatMap((raw) => {
    try { return [readGraph(raw)]; } catch { return []; }
  });
  return { graphs, unreadable: list.length - graphs.length };
}

/** The main board from a save with separate boards, brought up to date: { board, path, unreadable }. */
function fromSeparate(raw) {
  const read = readAll(raw.graphs);
  const { graphs, current } = addNodesExample(refreshExamples(replaceExamples({ graphs: read.graphs, current: raw.current })));
  if (!graphs.length) throw new Error('Nothing in it');
  const isThere = graphs.some((g) => g.id === current);
  const inside = isThere && current === raw.current && Array.isArray(raw.path) ? raw.path.map(String) : [];
  return { board: mainWith(graphs), path: isThere ? [current, ...inside] : [], unreadable: read.unreadable };
}

// What the example said when there were still requests and networks. Older saves are left as they are until they are
// converted, because REPLACED knows its examples by their text.
const REWORDED = [
  ['The start of every request. Follow the wires to the right to see what each node does.', 'Shows every kind of node. Follow the wires to the right to see what each one does.'],
  ['The end of every request. It is done', 'The end of a board. It is done'],
  ['Merge node: follows one or more tasks in other networks.', 'Merge node: follows one or more tasks on other boards.'],
];
const reworded = (text) => REWORDED.reduce((said, [from, to]) => said.replaceAll(from, to), text);

/**
 * The saved work of a project: { board, path, unreadable }. Without any, the first project starts with the examples.
 * What a team shares is always in the newest form, and is left as it is.
 */
export function load(project = FIRST) {
  let text = null;
  try {
    text = readShared(boardKey(project));
    if (!text && (project !== FIRST || isTeam())) return { board: emptyMain(), path: [], unreadable: 0 };
    const isOld = !text;
    if (isOld) text = OLD_KEYS.map((key) => localStorage.getItem(key)).find(Boolean) || null;
    if (text) {
      const raw = JSON.parse(isOld ? text : reworded(text));
      const doc = isOld ? fromSeparate(raw) : { ...readMain(raw.board), path: Array.isArray(raw.path) ? raw.path.map(String) : [] };
      if (!isTeam()) doc.board = refreshTasks(doc.board);
      // Once, so an estimate you remove stays away.
      if (!isTeam() && !localStorage.getItem(TIMES_KEY)) doc.board = addTimes(doc.board);
      if (doc.unreadable) keepCopy(text);
      return doc;
    }
  } catch { /* Not readable at all, or storage is unavailable. */ }
  if (text) keepCopy(text);
  return { board: project === FIRST && !isTeam() ? mainWith(sampleGraphs()) : emptyMain(), path: [], unreadable: text ? 1 : 0 };
}

/**
 * A project as text, without the fields that say nothing. Most tasks have many of those, and a browser only has room for about five
 * million characters. Reading fills them in again. A database gets everything, so that emptying a field is a change too.
 */
export const asText = (doc) => JSON.stringify(doc, isTeam() ? undefined : (_, value) => (value === null || value === '' ? undefined : value));

/** What is stored for a project right now, to give to save() later. */
export function storedText(project = FIRST) {
  try { return readShared(boardKey(project)); } catch { return null; }
}

/**
 * Returns false when the browser refused to store the data, or the project was deleted by someone else. Otherwise it gives
 * { doc, text } as it was stored. `base` is that of the save or load before: { board, text }. If something else is stored
 * now, someone else changed it in the meantime, and only what you changed since is put on top.
 */
export function save(mine, project = FIRST, base = null) {
  try {
    if (!loadProjects().projects.some((p) => p.id === project)) return false;
    const now = base && readShared(boardKey(project));
    const theirs = now && now !== base.text ? JSON.parse(now).board : null;
    const doc = theirs && !isSameWork(theirs, base.board) ? { ...mine, board: carryOver(base.board, mine.board, readMain(theirs).board) } : mine;
    const text = asText(doc);
    writeShared(boardKey(project), text);
    localStorage.setItem(EXAMPLES_KEY, 'nodes');
    localStorage.setItem(TIMES_KEY, 'added');
    return { doc, text };
  } catch {
    return false;
  }
}

/** Calls back when another tab saved its work. Returns a function that stops listening. */
export function onOtherTab(callback, project = FIRST) {
  return listenShared((key, text) => { if (key === boardKey(project) && text) callback(); });
}

/** Whether two main boards say the same, however they were made. */
export const isSameWork = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b) || JSON.stringify(readGraph(a)) === JSON.stringify(readGraph(b));

/** Deletes the boards of a project. */
export function forget(project) {
  try { removeShared(boardKey(project)); } catch { /* Nothing was stored either. */ }
}

/** The saved work of the open project as it is stored, for a copy. */
export function savedText() {
  try { return readShared(boardKey(loadProjects().open)); } catch { return null; }
}
