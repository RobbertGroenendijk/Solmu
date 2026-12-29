// Finds tasks by what is written on them, on every board.
import { departmentOf } from '../config.js';
import { boardsOf, departmentIdOf, once, ownerOf, trailOf } from './graph.js';
import { issueKey } from './jira.js';

/** Without capitals and accents, so "cafe" finds "Café". */
const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Every task with the text to search in: { graph, id, name, trail, department, title, own, all }. */
const entries = (board) => once(board, 'search', () => boardsOf(board).flatMap((graph) => {
  const trail = trailOf(graph);
  return graph.nodes.filter((n) => n.kind === 'work').map((node) => {
    const name = node.name || 'Untitled task';
    const departmentId = departmentIdOf(graph, node.id);
    const department = departmentId ? departmentOf(departmentId) : null;
    const own = plain([name, node.key, department?.name, ownerOf(graph, node.id)?.name, node.jira && issueKey(node.jira)].filter(Boolean).join(' '));
    return { graph, id: node.id, name, trail, department, title: plain(name), own, all: plain([own, node.description, ...trail].join(' ')) };
  });
}));

/**
 * The tasks that match every word, best first: { graph, id, name, trail, department }. A word can also be in the
 * description or the names of the boards around a task, but not all of them, or a board's name would find all of it.
 * `here` is the open graph, whose tasks come before equally good ones elsewhere.
 */
export function findTasks(board, text, here = board) {
  const said = plain(text).trim().replace(/\s+/g, ' ');
  if (!said) return [];
  const words = said.split(' ');
  const rank = (e) => {
    if (!words.every((w) => e.all.includes(w))) return null;
    if (e.title.startsWith(said)) return 0;
    if (e.title.includes(` ${said}`)) return 1;
    if (words.every((w) => e.title.includes(w))) return 2;
    if (words.every((w) => e.own.includes(w))) return 3;
    const around = plain(e.trail.join(' '));
    return words.every((w) => around.includes(w)) ? null : 4;
  };
  const isHere = (e) => (e.graph.id === here.id && (e.graph.context?.path || []).join('/') === (here.context?.path || []).join('/') ? 0 : 1);
  return entries(board).map((e) => ({ e, r: rank(e) })).filter(({ r }) => r !== null)
    .sort((a, b) => a.r - b.r || isHere(a.e) - isHere(b.e)).map(({ e }) => e);
}
