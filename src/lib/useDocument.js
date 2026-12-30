import { useCallback, useEffect, useRef, useState } from 'react';
import { editInside, graphsAlong } from './graph.js';
import { noteChange } from './backups.js';
import { withHistory } from './history.js';
import { me } from './me.js';
import { settle } from './notices.js';
import { isSameWork, load, onOtherTab, save } from './storage.js';

const LIMIT = 100;

// The history of projects you left, by their id, so undo still works when you come back.
const left = new Map();

/** The path of the open board, without the part that no longer exists. */
const pathOf = ({ board, path }) => path.slice(0, graphsAlong(board, path).length - 1);

/**
 * The main board plus undo history. The document is saved after every change, and follows what other tabs save.
 * doc = { board, path }, where path leads from the main board to the open board.
 */
export function useDocument(project) {
  const [state, setState] = useState(() => {
    const { unreadable, ...doc } = load(project);
    const before = left.get(project);
    if (before && isSameWork(before.doc.board, doc.board)) return before;
    return { doc, past: [], future: [], group: null, unreadable };
  });
  const [saved, setSaved] = useState(true);
  const { doc } = state;

  // What the browser has now. Without a change there is nothing to save, so a tab that closes leaves the work of
  // another tab alone.
  const stored = useRef(null);
  const edited = useRef(false); // Whether there is a change that no backup has.
  const latest = useRef(doc);
  latest.current = doc;
  useEffect(() => {
    const store = () => {
      if (stored.current === doc) return;
      const ok = save(doc, project);
      if (ok) stored.current = doc;
      if (ok && edited.current) { noteChange(); edited.current = false; }
      setSaved(ok);
    };
    const timer = setTimeout(store, 200);
    window.addEventListener('pagehide', store);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', store); };
  }, [doc]);

  // Leaving for another project does not wait for the timer.
  const now = useRef(state);
  now.current = state;
  useEffect(() => () => {
    if (stored.current !== latest.current) save(latest.current, project);
    left.set(project, { ...now.current, unreadable: 0 });
  }, [project]);

  useEffect(() => onOtherTab(() => {
    const mine = latest.current;
    if (stored.current !== mine) return; // A newer change in this tab is about to be saved.
    const { board } = load(project);
    if (isSameWork(board, mine.board)) return;
    const next = { board, path: mine.path };
    stored.current = next;
    // Undo would take the work of the other tab away again.
    setState((s) => ({ ...s, doc: next, past: [], future: [], group: null }));
  }, project), [project]);

  // Edits in the same group (typing in one field) become a single undo step. What changed goes into the history of each
  // task, unless it is quiet.
  const change = useCallback((fn, group = null, { isQuiet = false } = {}) => {
    edited.current = true;
    setState((s) => {
      let next = fn(s.doc);
      if (next === s.doc) return s;
      if (next.board !== s.doc.board) next = { ...next, board: settle(isQuiet ? next.board : withHistory(s.doc.board, next.board, me())) };
      const past = group && group === s.group ? s.past : [...s.past, s.doc].slice(-LIMIT);
      return { ...s, doc: next, past, future: [], group };
    });
  }, []);

  /** Edits the board at a path of task ids from the main board. */
  const editAt = useCallback((path, fn, group, options) => change((d) => {
    const board = editInside(d.board, path, fn);
    return board === d.board ? d : { ...d, board };
  }, group, options), [change]);

  const undo = useCallback(() => setState((s) => (s.past.length
    ? { ...s, doc: s.past.at(-1), past: s.past.slice(0, -1), future: [s.doc, ...s.future], group: null } : s)), []);
  const redo = useCallback(() => setState((s) => (s.future.length
    ? { ...s, doc: s.future[0], past: [...s.past, s.doc], future: s.future.slice(1), group: null } : s)), []);

  // Moving around is not an edit, so it is left out of the history.
  const dive = useCallback((next) => setState((s) => ({ ...s, doc: { ...s.doc, path: next(pathOf(s.doc)) }, group: null })), []);

  const path = pathOf(doc);
  const graphs = graphsAlong(doc.board, path);

  return {
    doc, change, editAt, undo, redo, dive, saved, path, graphs, unreadable: state.unreadable,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
