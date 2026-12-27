import { useCallback, useEffect, useState } from 'react';
import { load, save } from './storage.js';

const LIMIT = 100;

/** All requests plus undo history. The document is saved after every change. */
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
      const next = fn(s.doc);
      if (next === s.doc) return s;
      const past = group && group === s.group ? s.past : [...s.past, s.doc].slice(-LIMIT);
      return { doc: next, past, future: [], group };
    });
  }, []);

  const editGraph = useCallback((fn, group) => change((d) => {
    const graph = d.graphs.find((g) => g.id === d.current);
    const next = fn(graph);
    return next === graph ? d : { ...d, graphs: d.graphs.map((g) => (g === graph ? next : g)) };
  }, group), [change]);

  const undo = useCallback(() => setState((s) => (s.past.length
    ? { doc: s.past.at(-1), past: s.past.slice(0, -1), future: [s.doc, ...s.future], group: null } : s)), []);
  const redo = useCallback(() => setState((s) => (s.future.length
    ? { doc: s.future[0], past: [...s.past, s.doc], future: s.future.slice(1), group: null } : s)), []);

  // Switching between requests is not an edit, so it is left out of the history.
  const open = useCallback((id) => setState((s) => ({ ...s, doc: { ...s.doc, current: id }, group: null })), []);

  return {
    doc, change, editGraph, undo, redo, open, saved,
    graph: doc.graphs.find((g) => g.id === doc.current) || doc.graphs[0],
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
