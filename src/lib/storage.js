// Where the work is kept. For now that is this browser only.
// To share requests between people, replace load() and save() with calls to a backend.
import { newId, readGraph } from './graph.js';
import { sampleGraphs } from './sample.js';

const KEY = 'solmu:v1';

/** A short code for what a request says, whatever its layout. */
export function fingerprint(graph) {
  const said = JSON.stringify([
    graph.nodes.map((n) => [n.id, n.name, n.description, n.department, n.owner, n.tasks.map((t) => [t.id, t.name, t.description, t.status, t.jira, t.owner]), ...(n.cut ? ['cut'] : [])]),
    graph.wires.map((w) => [w.from, w.to]),
  ]);
  let code = 0;
  for (const c of said) code = (Math.imul(code, 31) + c.codePointAt(0)) | 0;
  return code;
}

// Examples from earlier versions. An untouched one makes way for the current examples; one you changed is kept.
const OLD_EXAMPLES = { 'example-model': 1062121671, 'example-attack': -538763495 };

function refreshExamples({ graphs, current }) {
  const isOld = (g) => g.id === 'example' || g.id in OLD_EXAMPLES;
  if (!graphs.some(isOld)) return { graphs, current };
  const examples = sampleGraphs();
  const kept = graphs
    .filter((g) => !isOld(g) || (g.id !== 'example' && fingerprint(g) !== OLD_EXAMPLES[g.id]))
    .map((g) => (isOld(g) ? { ...g, id: newId() } : g));
  return { graphs: [...examples, ...kept], current: kept.some((g) => g.id === current) ? current : examples[0].id };
}

export function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    const { graphs, current } = refreshExamples({ graphs: raw.graphs.map(readGraph), current: raw.current });
    if (graphs.length) return { graphs, current: graphs.some((g) => g.id === current) ? current : graphs[0].id };
  } catch { /* Nothing saved yet, or storage is unavailable. */ }
  const graphs = sampleGraphs();
  return { graphs, current: graphs[0].id };
}

/** Returns false when the browser refused to store the data. */
export function save(doc) {
  try {
    localStorage.setItem(KEY, JSON.stringify(doc));
    return true;
  } catch {
    return false;
  }
}
