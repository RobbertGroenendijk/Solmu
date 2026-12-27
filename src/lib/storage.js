// Where the work is kept. For now that is this browser only.
// To share requests between people, replace load() and save() with calls to a backend.
import { readGraph } from './graph.js';
import { sampleGraphs } from './sample.js';

const KEY = 'solmu:v1';

export function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    // Examples saved before auto layout existed get it as well. Your own requests stay as you placed them.
    let graphs = raw.graphs.map((g) => readGraph('auto' in g ? g : { ...g, auto: String(g.id).startsWith('example-') }));
    // An earlier version saved a single example under this id. Swap it for the current ones.
    if (graphs.some((g) => g.id === 'example')) graphs = [...sampleGraphs(), ...graphs.filter((g) => g.id !== 'example')];
    if (graphs.length) return { graphs, current: graphs.some((g) => g.id === raw.current) ? raw.current : graphs[0].id };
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
