import { useCallback, useEffect, useRef, useState } from 'react';
import { editInside, graphsAlong, linkGraphs, unlink } from './graph.js';
import { settle } from './notices.js';
import { isSameWork, load, onOtherTab, save } from './storage.js';

const LIMIT = 100;

const rootOf = (doc) => {
  const graphs = linkGraphs(doc.graphs);
  return graphs.find((g) => g.id === doc.current) || graphs[0];
};

/** The path of the open network, without the part that no longer exists. */
const pathOf = (doc) => (doc.path || []).slice(0, graphsAlong(rootOf(doc), doc.path || []).length - 1);

/**
 * All requests plus undo history. The document is saved after every change, and follows what other tabs save.
 * doc = { graphs, current, path }, where path leads from the current request into its tasks.
 */
export function useDocument() {
  const [state, setState] = useState(() => {
    const { unreadable, ...doc } = load();
    return { doc, past: [], future: [], group: null, unreadable };
  });
  const [saved, setSaved] = useState(true);
  const { doc } = state;

  // What the browser has now. Without a change there is nothing to save, so a tab that closes leaves the work of
  // another tab alone.
  const stored = useRef(null);
  const latest = useRef(doc);
  latest.current = doc;
  useEffect(() => {
    const store = () => {
      if (stored.current === doc) return;
      const ok = save(doc);
      if (ok) stored.current = doc;
      setSaved(ok);
    };
    const timer = setTimeout(store, 200);
    window.addEventListener('pagehide', store);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', store); };
  }, [doc]);

  useEffect(() => onOtherTab(() => {
    const mine = latest.current;
    if (stored.current !== mine) return; // A newer change in this tab is about to be saved.
    const { graphs, current } = load();
    if (isSameWork(graphs, mine.graphs)) return;
    const isOpen = graphs.some((g) => g.id === mine.current);
    const next = { graphs, current: isOpen ? mine.current : current, path: isOpen ? mine.path : [] };
    stored.current = next;
    // Undo would take the work of the other tab away again.
    setState((s) => ({ ...s, doc: next, past: [], future: [], group: null }));
  }), []);

  // Edits in the same group (typing in one field) become a single undo step.
  const change = useCallback((fn, group = null) => {
    setState((s) => {
      let next = fn(s.doc);
      if (next === s.doc) return s;
      if (next.graphs !== s.doc.graphs) next = { ...next, graphs: settle(next.graphs) };
      const past = group && group === s.group ? s.past : [...s.past, s.doc].slice(-LIMIT);
      return { ...s, doc: next, past, future: [], group };
    });
  }, []);

  // Edits the graph at a path of task ids in the current request.
  /** Edits the network at a path, in the open request or in the one with id `request`. */
  const editAt = useCallback((path, fn, group, request) => change((d) => {
    const graph = rootOf(request ? { ...d, current: request } : d);
    const next = editInside(graph, path, fn);
    return next === graph ? d : { ...d, graphs: d.graphs.map((g) => (g.id === graph.id ? unlink(next) : g)) };
  }, group), [change]);

  const undo = useCallback(() => setState((s) => (s.past.length
    ? { ...s, doc: s.past.at(-1), past: s.past.slice(0, -1), future: [s.doc, ...s.future], group: null } : s)), []);
  const redo = useCallback(() => setState((s) => (s.future.length
    ? { ...s, doc: s.future[0], past: [...s.past, s.doc], future: s.future.slice(1), group: null } : s)), []);

  // Moving around is not an edit, so it is left out of the history.
  const visit = useCallback((id, path) => setState((s) => ({ ...s, doc: { ...s.doc, current: id, path }, group: null })), []);
  const dive = useCallback((next) => setState((s) => ({ ...s, doc: { ...s.doc, path: next(pathOf(s.doc)) }, group: null })), []);

  const path = pathOf(doc);
  const graphs = graphsAlong(rootOf(doc), path);

  return {
    doc, change, editAt, undo, redo, visit, dive, saved, path, graphs, unreadable: state.unreadable,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
