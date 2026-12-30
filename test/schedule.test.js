import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import { asFile, asTask, readMain } from '../src/lib/board.js';
import { readDate, toDate, toDay, workDay } from '../src/lib/dates.js';
import { dayLength, dueOf, lateIn, linksBetween, onCalendar, readyOf, rowsOf, spanOf } from '../src/lib/schedule.js';
import { findTasks } from '../src/lib/search.js';
import { flags, graph, levelOf, onMain, t } from './helpers.js';

const MONDAY = toDay('2027-01-04');
const task = (id, days, rest = {}) => ({ ...t(id), estimate: days ? days * 8 : null, ...rest });
const box = (id, tasks, wires, rest = {}) => ({ ...t(id, tasks, wires), ...rest });
const span = (x, path) => { const s = spanOf(levelOf(x, path), path.split('/').at(-1)); return [s.start / 8, s.end / 8, s.isGuess]; };

test('Dates', () => {
  assert.equal(readDate('2027-02-28'), '2027-02-28');
  for (const wrong of ['2027-02-29', '0002-01-01', '2027-1-1', '', null, undefined, 5]) assert.equal(readDate(wrong), null);
  const after = (from, n) => toDate(workDay(toDay(from), n));
  assert.equal(after('2027-01-04', 4), '2027-01-08');
  assert.equal(after('2027-01-04', 5), '2027-01-11');
  assert.equal(after('2027-01-09', 0), '2027-01-11'); // A Saturday
  assert.equal(after('2027-01-08', 1), '2027-01-11');
});

test('Work starts when everything before it is ready', () => {
  const x = graph([task('a', 2), task('b', 3), task('c', 1)], [['a', 'c'], ['b', 'c']]);
  assert.deepEqual(span(x, 'a'), [0, 2, false]);
  assert.deepEqual(span(x, 'c'), [3, 4, false]);
});

test('Finished and cut work takes no time, whatever comes before it', () => {
  const x = graph([task('a', 5), task('b', 5, { status: 'done' }), task('c', 1)], [['a', 'b'], ['b', 'c']]);
  assert.deepEqual(span(x, 'c'), [0, 1, false]);
  assert.equal(readyOf(x, 'b', MONDAY), null);
});

test('Sub-tasks decide, across boards and through nodes nobody works on', () => {
  const x = graph([
    box('a', [task('a1', 1), task('a2', 2)], [['a1', 'a2']], { estimate: 80 }),
    { id: 'm', kind: 'milestone' }, box('b', [task('b1', 1), task('b2', 0)], [['b1', 'b2']]), task('c', 1),
  ], [['a', 'm'], ['m', 'b'], ['a/a1', 'c']]);
  assert.deepEqual(span(x, 'a'), [0, 3, false]);
  assert.deepEqual(span(x, 'a/a2'), [1, 3, false]);
  assert.deepEqual(span(x, 'b/b1'), [3, 4, false]);
  assert.deepEqual(span(x, 'b'), [3, 4, true]);
  assert.deepEqual(span(x, 'c'), [1, 2, false]);
});

test('An estimate on the task itself counts as long as its sub-tasks have none', () => {
  const x = graph([box('a', [t('a1'), t('a2')], [], { estimate: 16 }), task('b', 1)], [['a', 'b']]);
  assert.deepEqual(span(x, 'b'), [2, 3, false]);
});

test('Merge nodes carry time from one board to another', () => {
  const a = graph([task('x', 4)]);
  const key = a.nodes.find((n) => n.id === 'x').key;
  const [, b] = onMain([{ ...a, id: 'a' }, { ...graph([{ id: 'm', kind: 'merge', sources: [key] }, task('y', 1)], [['m', 'y']]), id: 'b' }]);
  assert.deepEqual(span(b, 'y'), [4, 5, false]);
  const { rows } = rowsOf(b.context.root, () => true);
  assert.deepEqual(linksBetween(rows).map(([i, j]) => [rows[i].node.id, rows[j].node.id]), [['x', 'y']]);
});

test('Due dates', () => {
  const x = graph([task('a', 5, { due: '2027-01-08' }), task('b', 1, { due: '2027-01-08' }), { id: 'm', kind: 'milestone', due: '2027-01-10' }, { id: 'free', kind: 'milestone', due: '2020-01-01' }],
    [['a', 'b'], ['b', 'm']]);
  assert.equal(dueOf(x, 'a', MONDAY).isLate, false);
  assert.equal(dueOf(x, 'b', MONDAY).late, 3); // Monday the 11th
  assert.equal(dueOf(x, 'm', MONDAY).late, 1);
  assert.equal(dueOf(x, 'free', MONDAY).isLate, false); // Nothing before it
  assert.deepEqual(lateIn(x, MONDAY).map((l) => l.id), ['b', 'm']);
  const over = dueOf(x, 'a', toDay('2027-01-11'));
  assert.ok(over.isOverdue && over.isLate);
  const done = g.setFlag(x, 'a', 'done');
  assert.equal(dueOf(done, 'a', toDay('2027-01-11')).isLate, false);
});

test('Where work is on the calendar', () => {
  assert.deepEqual(onCalendar(4, MONDAY), { start: MONDAY + 0.5, end: MONDAY + 0.5 });
  assert.deepEqual(onCalendar(40, MONDAY), { start: MONDAY + 7, end: MONDAY + 5 }); // Ends on Friday, the next starts on Monday
});

test('The timeline lists what is not finished, in order', () => {
  const x = graph([task('b', 1), task('a', 1), task('c', 1, { status: 'done' }), box('d', [task('d1', 1), task('d2', 1, { status: 'cut' })])], [['a', 'b']]);
  const list = rowsOf(x, () => true);
  assert.deepEqual(list.rows.map((r) => r.key), ['a', 'd', 'd/d1', 'b']);
  assert.deepEqual([list.done, list.cut], [1, 1]);
});

test('In review is not done yet, but nobody has to work on it', () => {
  const x = graph([box('a', [t('a1', 'done'), t('a2', 'review')]), t('b')], [['a', 'b']]);
  assert.equal(flags(x, 'a', 'b'), 'review todo');
  assert.equal(flags(graph([box('a', [t('a1', 'review'), t('a2')])]), 'a'), 'progress');
  assert.equal(flags(graph([t('a', 'cut'), t('b', 'review')], [['a', 'b']]), 'b'), 'blocked');
});

test('Sub-tasks take over a priority, and it can be searched for', () => {
  const x = graph([box('a', [t('a1'), { ...t('a2'), priority: 'low' }], [], { priority: 'urgent' }), { ...t('b'), priority: 'silly', due: 'soon' }]);
  assert.equal(g.priorityOf(g.boardOf(x, 'a'), 'a1'), 'urgent');
  assert.equal(x.nodes.find((n) => n.id === 'b').due, null);
  const found = (text) => findTasks(x, text).map((f) => f.id).sort().join();
  assert.equal(found('priority:urgent'), 'a,a1');
  assert.equal(found('prio:low,normal'), 'a2,b');
  const y = graph([task('p', 1, { due: '2027-01-08' }), task('q', 1)]);
  assert.equal(findTasks(y, 'due:<2027-02-01').map((f) => f.id).join(), 'p');
  assert.equal(findTasks(y, 'due:none').map((f) => f.id).join(), 'q');
});

test('A milestone passes on what comes before it, and a file keeps due dates', () => {
  const x = graph([t('a', 'done'), { id: 'm', kind: 'milestone', due: '2027-01-08' }, t('b')], [['a', 'm'], ['m', 'b']]);
  assert.equal(flags(x, 'm', 'b'), 'done ready');
  const y = graph([{ ...t('a', [t('a1')]), due: '2027-01-08', priority: 'high' }]);
  const back = asTask(asFile(y, 'a'));
  assert.deepEqual([back.due, back.priority], ['2027-01-08', 'high']);
});

test('Overtime makes days longer, on every board, and is saved with the boards', () => {
  const x = graph([box('a', [task('a1', 5, { due: '2027-01-07' })])]);
  const [, inside] = onMain([{ ...x, id: 'x' }, { ...graph([t('z')]), id: 'z' }]);
  const main = { ...inside.context.root, overtime: { isOn: true, hours: 10 } };
  const at = (board) => dueOf(g.boardOf(g.boardOf(board, 'x'), 'a'), 'a1', MONDAY);
  assert.equal(at(inside.context.root).late, 1); // 40 hours, so Friday
  assert.equal(at(main).isLate, false); // 10 hours a day, so Thursday
  assert.equal(at({ ...main, overtime: { isOn: false, hours: 10 } }).late, 1);
  const saved = readMain(JSON.parse(JSON.stringify(main))).board;
  assert.deepEqual(saved.overtime, { isOn: true, hours: 10 });
  assert.equal(dayLength(g.setFlag(saved, 'x/a', 'done')), 10);
  for (const wrong of [{ isOn: true, hours: 'x' }, { isOn: true, hours: -1 }, { isOn: true, hours: 500 }, { isOn: true, hours: null }, 5]) {
    assert.equal(readMain(JSON.parse(JSON.stringify({ ...main, overtime: wrong }))).board.overtime, undefined);
  }
});
