import { useCallback, useEffect, useRef, useState } from 'react';
import { tidyApprovals } from './approval-tasks.js';
import { editInside, graphsAlong, letGo } from './graph.js';
import { noteChange } from './backups.js';
import { withHistory } from './history.js';
import { me } from './me.js';
import { settle } from './notices.js';
import { canChange, isTeam } from './shared.js';
import { isSameWork, load, onOtherTab, save, storedText } from './storage.js';
import { carryOver } from './team/rows.js';

const LIMIT = 100;

// The history of projects you left, by their id, so undo still works when you come back.
const left = new Map();

/** The path of the open board, without the part that no longer exists. */
const pathOf = ({ board, path }) => path.slice(0, graphsAlong(board, path).length - 1);

/** Does the step from one doc to another, on what the doc is now. Others may have changed it since. */
const step = (from, to, doc) => (doc.board === from.board ? to : { board: canChange() ? settle(tidyApprovals(carryOver(from.board, to.board, doc.board))) : carryOver(from.board, to.board, doc.board), path: to.path });

/**
 * The main board plus undo history. The document is saved after every change, and follows what other tabs and people save.
 * doc = { board, path }, where path leads from the main board to the open board.
 * past and future have steps, { before, after }, so undo only turns around what you did yourself.
 */
export function useDocument(project, onRefused = () => {}) {
  const refused = useRef(onRefused);
  refused.current = onRefused;
  const [state, setState] = useState(() => {
    const { unreadable, ...doc } = load(project);
    const before = left.get(project);
    if (before && isSameWork(before.doc.board, doc.board)) return before;
    return { doc, past: [], future: [], group: null, unreadable };
  });
  const [saved, setSaved] = useState(true);
  const { doc } = state;
  // What was worked out for a large project takes megabytes, and undo keeps up to a hundred versions of it.
  useEffect(() => {
    for (const { before, after } of [...state.past, ...state.future]) for (const { board } of [before, after]) if (board !== doc.board) letGo(board);
  }, [state]);

  // What the browser has now. Without a change there is nothing to save, so a tab that closes leaves the work of
  // another tab alone.
  const stored = useRef(null);
  const base = useRef(null); // What was stored last, as { board, text }. The next save compares with this.
  if (!base.current) base.current = { board: doc.board, text: storedText(project) };
  const edited = useRef(false); // Whether there is a change that no backup has.
  const latest = useRef(doc);
  latest.current = doc;
  useEffect(() => {
    const store = () => {
      if (stored.current === doc) return;
      const kept = save(doc, project, base.current);
      setSaved(Boolean(kept));
      if (!kept) return;
      stored.current = kept.doc;
      base.current = { board: kept.doc.board, text: kept.text };
      if (edited.current) { if (!isTeam()) noteChange(); edited.current = false; }
      // Someone else changed something at the same moment, and both are in there now.
      if (kept.doc !== doc) setState((s) => ({ ...s, doc: s.doc === doc ? kept.doc : { ...s.doc, board: carryOver(doc.board, s.doc.board, kept.doc.board) }, group: null }));
    };
    const timer = setTimeout(store, 200);
    window.addEventListener('pagehide', store);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', store); };
  }, [doc]);

  // Leaving for another project does not wait for the timer.
  const now = useRef(state);
  now.current = state;
  useEffect(() => () => {
    if (stored.current !== latest.current) save(latest.current, project, base.current);
    left.set(project, { ...now.current, unreadable: 0 });
  }, [project]);

  useEffect(() => onOtherTab(() => {
    const mine = latest.current;
    if (stored.current !== mine) return; // A newer change here is about to be saved, and save() puts them together.
    const { board } = load(project);
    base.current = { board, text: storedText(project) };
    if (isSameWork(board, mine.board)) return;
    const next = { board, path: mine.path };
    stored.current = next;
    setState((s) => (s.doc === mine ? { ...s, doc: next, group: null } : { ...s, doc: { ...s.doc, board: carryOver(mine.board, s.doc.board, board) }, group: null }));
  }, project), [project]);

  // Edits in the same group (typing in one field) become a single undo step. What changed goes into the history of each
  // task, unless it is quiet.
  const change = useCallback((fn, group = null, { isQuiet = false, isApproval = false } = {}) => {
    const isFree = canChange();
    if (!isFree && !isApproval) { refused.current(); return; }
    edited.current = true;
    setState((s) => {
      let next = fn(s.doc);
      if (next === s.doc) return s;
      // Someone who can only view, changes nothing but their approval.
      if (next.board !== s.doc.board && isFree) {
        const board = tidyApprovals(next.board);
        next = { ...next, board: settle(isQuiet ? board : withHistory(s.doc.board, board, me())) };
      }
      const isSame = group && group === s.group && s.past.length;
      const past = isSame ? [...s.past.slice(0, -1), { before: s.past.at(-1).before, after: next }] : [...s.past, { before: s.doc, after: next }].slice(-LIMIT);
      return { ...s, doc: next, past, future: [], group };
    });
  }, []);

  /** Edits the board at a path of task ids from the main board. */
  const editAt = useCallback((path, fn, group, options) => change((d) => {
    const board = editInside(d.board, path, fn);
    return board === d.board ? d : { ...d, board };
  }, group, options), [change]);

  const undo = useCallback(() => setState((s) => (s.past.length
    ? { ...s, doc: step(s.past.at(-1).after, s.past.at(-1).before, s.doc), past: s.past.slice(0, -1), future: [s.past.at(-1), ...s.future], group: null } : s)), []);
  const redo = useCallback(() => setState((s) => (s.future.length
    ? { ...s, doc: step(s.future[0].before, s.future[0].after, s.doc), past: [...s.past, s.future[0]], future: s.future.slice(1), group: null } : s)), []);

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
