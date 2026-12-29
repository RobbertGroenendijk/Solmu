import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import { downstreamOf } from '../src/lib/notify.js';
import { tasksAt } from '../src/lib/progress.js';
import { readGraph } from '../src/lib/read.js';
import { flags, graph, mark, t } from './helpers.js';

const c = { id: 'c', kind: 'combine' };
const three = () => graph([t('a', 'done'), t('b'), t('p', [t('x'), t('y')]), c, t('d')], [['a', 'c'], ['b', 'c'], ['p/x', 'c'], ['c', 'd']]);
const wires = (top) => top.wires.map((w) => `${w.from}>${w.to}`).sort();

test('what comes after it waits for everything wired in', () => {
  const top = three();
  assert.equal(flags(top, 'c', 'd'), 'progress todo');
  assert.deepEqual(g.needs(top, 'd'), ['b', 'x']);
  const done = mark(mark(top, 'b', 'done'), 'p/x', 'done');
  assert.equal(flags(done, 'c', 'd'), 'done ready');
  const cut = mark(top, 'b', 'cut');
  assert.equal(flags(cut, 'c', 'd'), 'blocked blocked');
  assert.equal(g.cutReason(cut, 'd'), '“b” was cut');
  assert.match(g.wireProblem(top, 'd', 'a'), /loop/);
  assert.deepEqual(downstreamOf(top, 'b').map((d) => d.node.name), ['d']);
  assert.equal(g.leafTasks(top).length, 5);
  assert.deepEqual(readGraph(JSON.parse(JSON.stringify(top))), top);
});

test('one after another, before the end, and before a visualiser', () => {
  const top = graph([t('a', 'done'), t('b'), c, { id: 'e', kind: 'combine' }, { id: 'v', kind: 'chart', scope: 'wired' }], [['a', 'c'], ['b', 'c'], ['c', 'e'], ['e', 'v'], ['e', 'done']]);
  assert.equal(flags(top, 'e', 'done'), 'progress progress');
  assert.deepEqual(tasksAt(top, 'v').map((x) => x.name).sort(), ['a', 'b']);
  assert.equal(flags(mark(top, 'b', 'done'), 'e', 'done'), 'done done');
});

test('deleting it connects its neighbours again', () => {
  assert.deepEqual(wires(g.removeTask(three(), 'c')), ['a>d', 'b>d', 'p/x>d']);
});

test('wires into a task become one', () => {
  const top = graph([t('a'), t('b'), t('d'), t('z')], [['a', 'd'], ['b', 'd'], ['a', 'z']]);
  const next = g.combineWires(top, 'd');
  const { id } = next.nodes.find((n) => n.kind === 'combine');
  assert.deepEqual(wires(next), [`a>${id}`, 'a>z', `b>${id}`, `${id}>d`].sort());
  assert.deepEqual(g.needs(next, 'd'), g.needs(top, 'd'));
  assert.deepEqual(wires(g.removeTask(next, id)), wires(top));
});
