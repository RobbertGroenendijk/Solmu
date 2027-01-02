// Finds tasks on every board, by what is written on them and with patterns.
//
// A search is a list of words, and a task has to match all of them:
//
// jump          text that can be anywhere. "two words" keeps them together
// final*        a pattern for the whole name: * is any text and ? is one character
// a/b, a/**     a pattern for the path from the main board: ** is any number of levels
// dept:audio    a filter, see FILTERS. Commas mean or: dept:audio,vfx
// -word         anything but that, also for patterns and filters
//
// The help in the search bar (SearchHelp.jsx) explains the same to users.
import { PRIORITIES, flagName } from '../config.js';
import { departmentOf } from './departments.js';
import { readDate, today, toDay } from './dates.js';
import { boardsOf, departmentIdOf, departmentIdsOf, flagOf, doneByOf, hasSubTasks, once, ownerOf, pathOf, priorityOf, trailOf } from './graph.js';
import { issueKey, readIssue } from './jira.js';
import { dueOf } from './schedule.js';
import { spentOn, timeOf } from './time.js';

/** Without capitals and accents, so "cafe" finds "Café". */
const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const isGlob = (text) => /[*?]/.test(text);
const escaped = (text) => text.replace(/[.+^${}()|[\]\\]/g, '\\$&');

/** Whether text fits a pattern as a whole, or has it anywhere when there is no * or ? in it. */
function fits(pattern, text) {
  if (!isGlob(pattern)) return text.includes(pattern);
  return new RegExp(`^${escaped(pattern).replace(/\*+/g, '.*').replace(/\?/g, '.')}$`, 'su').test(text);
}

/** Whether the names from the main board to a task fit the parts of a path, where ** is any number of levels. */
function pathFits([part, ...parts], [name, ...names]) {
  if (part === undefined) return name === undefined;
  if (part === '**' && !parts.length) return name !== undefined; // a/** is what is inside a, not a itself.
  if (part === '**') return pathFits(parts, name === undefined ? [] : [name, ...names]) || (name !== undefined && pathFits(['**', ...parts], names));
  return name !== undefined && fits(part, name) && pathFits(parts, names);
}

/** Reads 2, 2-3, 2+, >1, >=2, <3 and <=3 as [lowest, highest], or null. */
function readRange(text) {
  const [, sign, from, rest, to] = text.match(/^(>=|<=|>|<)?(\d+)(?:(\+|-|\.\.)(\d*))?$/) || [];
  if (!from || (sign && rest) || (rest === '+' && to)) return null;
  const n = Number(from);
  if (sign) return { '>': [n + 1, Infinity], '>=': [n, Infinity], '<': [0, n - 1], '<=': [0, n] }[sign];
  if (!rest) return [n, n];
  return [n, to ? Number(to) : Infinity];
}

/** Also without spaces, so status:todo finds To do. */
const anyFits = (value, texts) => texts.some((t) => fits(value, t) || fits(value, t.replaceAll(' ', '')));
const orNone = (texts) => (value) => (value === 'none' ? !texts.length : anyFits(value, texts));

const HAS = {
  subtasks: (e) => hasSubTasks(e.node), items: (e) => hasSubTasks(e.node), owner: (e) => Boolean(e.owner), jira: (e) => Boolean(e.node.jira),
  payload: (e) => Boolean(e.node.payload),
  description: (e) => Boolean(e.node.description), estimate: (e) => timeOf(e.graph, e.id).parts.length > 0, department: (e) => departmentIdsOf(e.graph, e.id).length > 0,
  due: (e) => Boolean(e.node.due), comments: (e) => Boolean(e.node.comments?.length), spent: (e) => spentOn(e.node) > 0,
};
const hasOf = (value) => Object.keys(HAS).find((k) => k.startsWith(value.replace(/[ -]/g, ''))) || null;

/** A due date to search for: a word such as late or week, or a date with < or > in front of it. Gives a test, or null. */
function readDue(value) {
  const words = {
    none: (d) => !d, late: (d) => Boolean(d?.isLate), overdue: (d) => Boolean(d?.isOverdue),
    today: (d) => d?.day === today(), week: (d) => Boolean(d?.isOpen) && d.day < today() + 7, month: (d) => Boolean(d?.isOpen) && d.day < today() + 31,
  };
  if (Object.hasOwn(words, value)) return words[value];
  const [, sign = '=', date] = value.match(/^(>=|<=|>|<)?(.*)$/);
  if (!readDate(date)) return null;
  const day = toDay(date);
  return (d) => Boolean(d) && { '=': d.day === day, '<': d.day < day, '<=': d.day <= day, '>': d.day > day, '>=': d.day >= day }[sign];
}

/** Each gives a test for one value: does this task match it? `bad` says what is wrong with a value. */
const FILTERS = {
  name: { test: (e, v) => fits(v, e.title) },
  dept: { test: (e, v) => (v === 'none' ? !HAS.department(e) : Boolean(e.department) && anyFits(v, [plain(e.department.name), e.department.id])) },
  status: { test: (e, v) => { const flag = flagOf(e.graph, e.id); return anyFits(v, [plain(flagName(flag)), flag]); } },
  owner: { test: (e, v) => orNone(e.owner ? [plain(e.owner)] : [])(v) },
  priority: {
    test: (e, v) => anyFits(v, [priorityOf(e.graph, e.id)]),
    bad: (v) => (PRIORITIES.some((p) => fits(v, p.id)) ? null : `“${v}” is not a priority. Try priority:urgent, priority:high, priority:normal or priority:low.`),
  },
  due: {
    test: (e, v) => readDue(v)(dueOf(e.graph, e.id)),
    bad: (v) => (readDue(v) ? null : `“${v}” is not a due date. Try due:late, due:week, due:none or due:<2027-03-01.`),
  },
  payload: { test: (e, v) => (e.node.payload || []).some((p) => anyFits(v, [plain(p.name), ...p.keys.map((k) => plain(k.key))])) || (e.node.gets || []).some((n) => fits(v, plain(n))) },
  by: {
    test: (e, v) => anyFits(v, [...(doneByOf(e.graph, e.id) === 'agent' ? ['ai', 'agent'] : ['person']), ...(e.node.run ? [plain(e.node.run.by.name)] : [])]),
  },
  jira: { test: (e, v) => orNone(e.node.jira ? [plain(issueKey(e.node.jira))] : [])(v) },
  key: { test: (e, v) => fits(v, plain(e.node.key)) },
  desc: { test: (e, v) => orNone(e.node.description ? [plain(e.node.description)] : [])(v) },
  in: { test: (e, v) => e.around.some((name) => fits(v, name)) },
  depth: {
    test: (e, v) => { const [low, high] = readRange(v); return e.around.length + 1 >= low && e.around.length + 1 <= high; },
    bad: (v) => (readRange(v) ? null : `“${v}” is not a depth. Try depth:2, depth:2-3 or depth:3+.`),
  },
  has: { test: (e, v) => HAS[hasOf(v)](e), bad: (v) => (hasOf(v) ? null : `“${v}” can't be used with has. Try has:owner, has:jira, has:subtasks or has:description.`) },
};
const SAME = { department: 'dept', dep: 'dept', is: 'status', description: 'desc', level: 'depth', prio: 'priority' };

/** The words of a search, where quotes keep words together: [{ text, colon }], with where the first : outside quotes is. */
function wordsOf(text) {
  const words = [];
  let word = null;
  let quoted = false;
  for (const c of plain(text).replace(/[\u201c\u201d\u201e]/g, '"')) {
    if (/\s/.test(c) && !quoted) { word = null; continue; }
    if (!word) words.push(word = { text: '', colon: -1 });
    if (c === '"') { quoted = !quoted; continue; }
    if (c === ':' && !quoted && word.colon < 0) word.colon = word.text.length;
    word.text += c;
  }
  return words.filter((w) => w.text);
}

/**
 * Reads a search: { words, tests, problem }. `words` is the plain text to look for, `tests` are for everything else,
 * and `problem` says why part of it was left out.
 */
export function readSearch(input) {
  const words = [];
  const tests = [];
  let problem = null;
  for (const { text: whole, colon: at } of wordsOf(input)) {
    const not = whole.length > 1 && whole.startsWith('-');
    const text = not ? whole.slice(1) : whole;
    const add = (test) => tests.push(not ? (e) => !test(e) : test);
    const colon = at - (not ? 1 : 0);
    const said = colon > 0 ? text.slice(0, colon) : '';
    const filter = Object.hasOwn(SAME, said) ? SAME[said] : said;
    if (Object.hasOwn(FILTERS, filter)) {
      const { test, bad } = FILTERS[filter];
      const values = text.slice(colon + 1).split(',').map((v) => v.trim()).filter(Boolean);
      const wrong = bad && values.map(bad).find(Boolean);
      if (wrong) problem = wrong;
      else if (values.length) add((e) => values.some((v) => test(e, v)));
    } else if (/^https?:/.test(text)) {
      const issue = readIssue(text);
      add((e) => Boolean(e.node.jira) && (issue ? plain(e.node.jira) === plain(issue) : plain(e.node.jira).includes(text)));
    } else if (text.includes('/')) {
      // While you are still typing "attack/", it already lists what is in there.
      const parts = text.replace(/^\//, '').replace(/\/$/, '/*').split('/').filter(Boolean);
      add((e) => pathFits(parts, [...e.around, e.title]) || (!isGlob(text) && e.all.includes(text)));
    } else if (isGlob(text)) add((e) => fits(text, e.title));
    else if (not) add((e) => e.all.includes(text));
    else {
      words.push(text);
      if (/^[a-z]+$/.test(said)) problem = `There is no filter called “${said}”.`;
    }
  }
  return { words, tests, problem };
}

/**
 * Every task with the text to search in: { graph, id, node, name, trail, around, department, owner, title, own, all }.
 * around has the names of the tasks it is inside of, from the main board down.
 */
const entries = (board) => once(board, 'search', () => boardsOf(board).flatMap((graph) => {
  const trail = trailOf(graph);
  const around = pathOf(graph).length ? trail.map(plain) : [];
  return graph.nodes.filter((n) => n.kind === 'work').map((node) => {
    const name = node.name || 'Untitled task';
    const departmentId = departmentIdOf(graph, node.id);
    const department = departmentId ? departmentOf(departmentId) : null;
    const owner = ownerOf(graph, node.id)?.name || null;
    const own = plain([name, node.key !== node.id && node.key, department?.name, owner, node.jira && issueKey(node.jira)].filter(Boolean).join(' '));
    return { graph, id: node.id, node, name, trail, around, department, owner, title: plain(name), own, all: plain([own, node.description, ...trail].join(' ')) };
  });
}));

/**
 * The tasks that match a search, best first: { graph, id, name, trail, department }. A plain word can also be in the
 * description or the names of the boards around a task, but not all of them, or a board's name would find all of it.
 * `here` is the open graph, whose tasks come before equally good ones elsewhere.
 */
export function findTasks(board, text, here = board) {
  const { words, tests } = readSearch(text);
  if (!words.length && !tests.length) return [];
  const said = words.join(' ');
  const rank = (e) => {
    if (!words.every((w) => e.all.includes(w)) || !tests.every((test) => test(e))) return null;
    if (e.title.startsWith(said)) return 0;
    if (e.title.includes(` ${said}`)) return 1;
    if (words.every((w) => e.title.includes(w))) return 2;
    if (words.every((w) => e.own.includes(w))) return 3;
    const around = plain(e.trail.join(' '));
    return words.every((w) => around.includes(w)) ? null : 4;
  };
  const path = pathOf(here).join('/');
  const isElsewhere = (e) => (pathOf(e.graph).join('/') === path ? 0 : 1);
  return entries(board).map((e) => ({ e, r: rank(e) })).filter(({ r }) => r !== null)
    .sort((a, b) => a.r - b.r || isElsewhere(a.e) - isElsewhere(b.e)).map(({ e }) => e);
}

/**
 * What a search lights up on the open board: { own, inside }, or null when it says nothing yet or finds nothing at all.
 * own has the keys of the tasks that match, and inside has how many match within a task, by its key.
 */
export function litBy(board, text, graph) {
  const found = findTasks(board, text, graph);
  return found.length ? litWith(found, graph) : null;
}
/** The same for a list of tasks: [{ graph, id }]. */
export function litWith(found, graph) {
  const here = pathOf(graph);
  const own = new Set();
  const inside = new Map();
  for (const task of found) {
    const path = [...pathOf(task.graph), task.id];
    if (path.length <= here.length || !here.every((id, i) => path[i] === id)) continue;
    const key = path.slice(here.length);
    own.add(key.join('/'));
    for (let i = 1; i < key.length; i += 1) {
      const around = key.slice(0, i).join('/');
      inside.set(around, (inside.get(around) || 0) + 1);
    }
  }
  return { own, inside };
}
export const isLit = (lit, key) => lit.own.has(key) || lit.inside.has(key);
