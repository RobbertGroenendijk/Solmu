import { useCallback, useEffect, useRef, useState } from 'react';
import { noteChange } from '../../lib/backups.js';
import { tasksByKey } from '../../lib/graph.js';
import { FIRST } from '../../lib/projects.js';
import { isTeam } from '../../lib/shared.js';
import { load } from '../../lib/storage.js';
import { withExample } from './example.js';
import { merged } from './items.js';
import { drawExample } from './pictures.js';
import { loadCanvas, onOtherTab, saveCanvas, tidyPictures } from './store.js';

const LIMIT = 100;
const left = new Map(); // What you can undo in projects you left, by their id.

/** The canvas of a project. Like the task graph, the first project starts with an example. */
async function begin(project) {
  const kept = await loadCanvas(project);
  if (kept.rev || project !== FIRST || isTeam()) return kept;
  try {
    await drawExample();
    await saveCanvas(project, exampleFor(project, []), kept);
    return await loadCanvas(project);
  } catch { return kept; } // Without room for it there is no example.
}
/** A canvas with the example in it, as new. One request in it is fulfilled by a task of the example in the task graph, when that is there. */
export function exampleFor(project, items) { const tasks = tasksByKey(load(project).board); return withExample(items, (key) => tasks.has(key)); }

/**
 * The canvas of a project, saved after every change, with undo. items is null while it is loading.
 * past and future have steps { before, after }, so undo only turns around what you did yourself.
 */
export function useConcept(project) {
  const [state, setState] = useState({ items: null, past: [], future: [] });
  const [isSaved, setSaved] = useState(true);
  const now = useRef(state);
  now.current = state;
  const base = useRef(null); // What is kept, as { items, rev }.
  const saving = useRef(Promise.resolve());

  const store = useCallback(() => {
    saving.current = saving.current.then(async () => {
      const { items } = now.current;
      if (!base.current || items === base.current.items) return;
      try {
        const kept = await saveCanvas(project, items, base.current);
        base.current = kept;
        setSaved(true);
        noteChange();
        // Another tab changed something at the same moment, and both are in there now.
        if (kept.items !== items) setState((s) => ({ ...s, items: s.items === items ? kept.items : merged(items, s.items, kept.items) }));
      } catch { setSaved(false); }
    });
    return saving.current;
  }, [project]);

  useEffect(() => {
    let isGone = false;
    begin(project).then((kept) => {
      if (isGone) return;
      base.current = kept;
      const was = left.get(project);
      setState({ past: [], future: [], ...(was && JSON.stringify(was.items) === JSON.stringify(kept.items) ? { past: was.past, future: was.future } : {}), items: kept.items });
      tidyPictures().catch(() => {});
    }).catch(() => { if (!isGone) { setSaved(false); setState({ items: [], past: [], future: [] }); } });
    const hear = onOtherTab(project, async () => {
      await saving.current;
      const kept = await loadCanvas(project).catch(() => null);
      if (isGone || !kept || !base.current || kept.rev <= base.current.rev) return;
      const was = base.current.items;
      base.current = kept;
      setState((s) => ({ ...s, items: s.items === was ? kept.items : merged(was, s.items, kept.items) }));
    });
    const leave = () => { if (document.hidden) store(); };
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('pagehide', store);
    return () => {
      isGone = true;
      hear();
      document.removeEventListener('visibilitychange', leave);
      window.removeEventListener('pagehide', store);
      left.set(project, now.current);
      store();
    };
  }, [project, store]);
  useEffect(() => { const timer = setTimeout(store, 300); return () => clearTimeout(timer); }, [state.items, store]);

  /**
   * Changes the canvas. With isStep off it is not something to undo, such as the height that a text turns out to have.
   * Changes with the same group that come after each other, such as those of one slider, are one step.
   */
  const change = useCallback((fn, isStep = true, group = null) => setState((s) => {
    if (!s.items) return s;
    const items = fn(s.items);
    if (items === s.items) return s;
    if (isStep && group && s.group === group && s.past.length) return { ...s, items, past: [...s.past.slice(0, -1), { before: s.past.at(-1).before, after: items }], future: [] };
    return isStep ? { group, items, past: [...s.past, { before: s.items, after: items }].slice(-LIMIT), future: [] } : { ...s, items };
  }), []);
  const undo = useCallback(() => setState((s) => { const step = s.past.at(-1); return step ? { group: null, items: merged(step.after, step.before, s.items), past: s.past.slice(0, -1), future: [step, ...s.future] } : s; }), []);
  const redo = useCallback(() => setState((s) => { const [step] = s.future; return step ? { group: null, items: merged(step.before, step.after, s.items), past: [...s.past, step], future: s.future.slice(1) } : s; }), []);
  return { items: state.items, change, undo, redo, store, canUndo: state.past.length > 0, canRedo: state.future.length > 0, isSaved };
}
