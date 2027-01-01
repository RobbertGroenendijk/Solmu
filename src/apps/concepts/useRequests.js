import { useCallback, useEffect, useState } from 'react';
import { tasksByKey } from '../../lib/graph.js';
import { load, onOtherTab as onBoard } from '../../lib/storage.js';
import { changeAt, everyOf, pathTo } from './nest.js';
import { loadCanvas, onSaved, saveCanvas } from './store.js';

/** For the concept graph: the main board of the task graph of a project, or null until it is read. isNeeded: whether anything asks for it. */
export function useBoard(project, isNeeded) {
  const [board, setBoard] = useState(null);
  useEffect(() => {
    if (!isNeeded) return undefined;
    const read = () => setBoard(load(project).board);
    const timer = setTimeout(read, 0); // After the task graph, if you come from there, saved its last change.
    const stop = onBoard(read, project);
    return () => { clearTimeout(timer); stop(); };
  }, [project, isNeeded]);
  return board;
}
export const tasksIn = (board) => (board ? tasksByKey(board) : null);

/** For the task graph: what is in the concept graph of a project on all its boards, as { items, link }. link(id, key) says which task fulfils a request, or null for none. */
export function useRequests(project) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let isGone = false;
    const read = () => loadCanvas(project).then((kept) => { if (!isGone) setItems(everyOf(kept.items)); }).catch(() => {});
    read();
    const stop = onSaved(project, read);
    return () => { isGone = true; stop(); };
  }, [project]);
  const link = useCallback(async (id, key) => {
    const now = await loadCanvas(project);
    const path = pathTo(now.items, id);
    if (path) await saveCanvas(project, changeAt(now.items, path, (all) => all.map((i) => { if (i.id !== id) return i; const { task, ...rest } = i; return key ? { ...rest, task: key } : rest; })), now);
  }, [project]);
  return { items, link };
}
