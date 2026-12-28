import { useCallback, useEffect, useState } from 'react';
import { editInside, graphsAlong, linkGraphs, unlink } from './graph.js';
import { settle } from './notices.js';
import { load, save } from './storage.js';

const LIMIT = 100;

const rootOf = (doc) => {
  const graphs = linkGraphs(doc.graphs);
  return graphs.find((g) => g.id === doc.current) || graphs[0];
};

/** The path of the open network, without the part that no longer exists. */
const pathOf = (doc) => (doc.path || []).slice(0, graphsAlong(rootOf(doc), doc.path || []).length - 1);

/**
 * All requests plus undo history. The document is saved after every change.
 * doc = { graphs, current, path }, where path leads from the current request into its tasks.
 */
export function useDocument() {
  const [state, setState] = useState(() => ({ doc: load(), past: [], future: [], group: null }));
  const [saved, setSaved] = useState(true);
  const { doc } = state;

  useEffect(() => {
    const timer = setTimeout(() => setSaved(save(doc)), 200);
    const flush = () => save(doc);
    window.addEventListener('pagehide', flush);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', flush); };
  }, [doc]);

  // Edits in the same group (typing in one field) become a single undo step.
  const change = useCallback((fn, group = null) => {
    setState((s) => {
      let next = fn(s.doc);
      if (next === s.doc) return s;
      if (next.graphs !== s.doc.graphs) next = { ...next, graphs: settle(next.graphs) };
      const past = group && group === s.group ? s.past : [...s.past, s.doc].slice(-LIMIT);
      return { doc: next, past, future: [], group };
    });
  }, []);

  // Edits the graph at a path of task ids in the current request.
  const editAt = useCallback((path, fn, group) => change((d) => {
    const graph = rootOf(d);
    const next = editInside(graph, path, fn);
    return next === graph ? d : { ...d, graphs: d.graphs.map((g) => (g.id === graph.id ? unlink(next) : g)) };
  }, group), [change]);

  const undo = useCallback(() => setState((s) => (s.past.length
    ? { doc: s.past.at(-1), past: s.past.slice(0, -1), future: [s.doc, ...s.future], group: null } : s)), []);
  const redo = useCallback(() => setState((s) => (s.future.length
    ? { doc: s.future[0], past: [...s.past, s.doc], future: s.future.slice(1), group: null } : s)), []);

  // Moving around is not an edit, so it is left out of the history.
  const open = useCallback((id) => setState((s) => ({ ...s, doc: { ...s.doc, current: id, path: [] }, group: null })), []);
  const visit = useCallback((id, path) => setState((s) => ({ ...s, doc: { ...s.doc, current: id, path }, group: null })), []);
  const dive = useCallback((next) => setState((s) => ({ ...s, doc: { ...s.doc, path: next(pathOf(s.doc)) }, group: null })), []);

  const path = pathOf(doc);
  const graphs = graphsAlong(rootOf(doc), path);

  return {
    doc, change, editAt, undo, redo, open, visit, dive, saved, path, graphs,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
