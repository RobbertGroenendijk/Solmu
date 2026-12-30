import test from 'node:test';
import assert from 'node:assert/strict';
import { asFile, importInto, mainWith, emptyMain } from '../src/lib/board.js';
import * as g from '../src/lib/graph.js';
import { readGraph } from '../src/lib/read.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { formatTime, timeParts, hoursIn, readTime, timeIn, timeOf } from '../src/lib/time.js';
import { graph, mark, t } from './helpers.js';

const e = (id, estimate, more) => ({ ...t(id, more?.inside || more?.status || 'todo'), estimate, department: more?.department });
const total = (top) => hoursIn(timeIn(top).parts);

test('reads what people type', () => {
  const said = { '3d': 24, '4h': 4, '1d 4h': 12, '1d4h': 12, '1w': 40, '1.5': 12, '1,5 days': 12, '30min': 0.5, '1m': 160, '2 months': 320, '2 weeks 1 day': 88, '.5d': 4, '': null, 0: null };
  for (const [text, hours] of Object.entries(said)) assert.equal(readTime(text), hours, text);
  for (const text of ['soon', '3x', '2 years', '-3d', '1d 4', '3d!', '99999999d']) assert.equal(readTime(text), undefined, text);
});

test('writes it back the same way', () => {
  for (const text of ['3d', '4h', '1d 4h', '30min', '2d 1h 15min']) assert.equal(formatTime(readTime(text)), text);
  assert.equal(formatTime(40), '5d');
  assert.equal(formatTime(0), '0h');
});

test('sub-tasks count instead of the task around them, once one has an estimate', () => {
  const rough = graph([e('a', 40, { inside: [t('x'), t('y')] })]);
  assert.deepEqual([total(rough), timeIn(rough).missing], [40, 0]);
  const known = graph([e('a', 40, { inside: [e('x', 8), t('y')] }), t('b')]);
  assert.deepEqual([total(known), timeIn(known).missing], [8, 2]);
  assert.equal(hoursIn(timeOf(known, 'a').parts), 8);
});

test('cut work takes no time, and done work is told apart', () => {
  let top = graph([e('a', 8, { department: 'code' }), e('b', 16, { department: 'audio' }), e('c', 4)]);
  assert.equal(total(top), 28);
  top = mark(mark(top, 'a', 'done'), 'b', 'cut');
  assert.deepEqual(timeIn(top), { parts: [{ hours: 8, department: 'code', isDone: true }, { hours: 4, department: null, isDone: false }], missing: 0 });
});

test('estimates survive saving, files and odd values', () => {
  const top = graph([e('a', 12)]);
  assert.equal(readGraph(JSON.parse(JSON.stringify(top))).nodes.find((n) => n.id === 'a').estimate, 12);
  assert.deepEqual([-4, 'soon', NaN, Infinity, 0].map((v) => graph([e('a', v)]).nodes.find((n) => n.id === 'a').estimate), [null, null, null, null, null]);
  const main = g.addTask(emptyMain(), { ...g.makeTask('A'), id: 'A', estimate: 20 });
  const { graph: next, added } = importInto(emptyMain(), JSON.parse(JSON.stringify(asFile(main, 'A'))));
  assert.equal(g.nodeOf(next, added[0]).estimate, 20);
});

test('every task in the examples has an estimate, but the one that shows what that is like', () => {
  const board = mainWith(sampleGraphs());
  assert.equal(timeIn(board).missing, 1);
  assert.equal(timeIn(board).parts.length, g.leafTasks(board).length - 2); // What was cut doesn’t count either.
});

test('Weeks and months', () => {
  const said = (days) => timeParts(days * 8).join(' ');
  assert.deepEqual([1, 5, 6.75, 20, 28.75, 40].map(said), ['1d', '1w', '1w 1d 6h', '1m', '1m 1w 3d 6h', '2m']);
  assert.equal(timeParts(0.5).join(' '), '30min');
  for (const hours of [1, 47.5, 333.25]) assert.equal(readTime(timeParts(hours).join(' ')), hours);
});
