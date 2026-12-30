import test from 'node:test';
import assert from 'node:assert/strict';
import { importInto, emptyMain, asFile } from '../src/lib/board.js';
import { dependsOn, neededBy } from '../src/lib/dependencies.js';
import * as g from '../src/lib/graph.js';
import { moveTo } from '../src/lib/move.js';
import { settle } from '../src/lib/notices.js';
import { downstreamOf } from '../src/lib/notify.js';
import { tasksAt } from '../src/lib/progress.js';
import { readGraph } from '../src/lib/read.js';
import { spanOf } from '../src/lib/schedule.js';
import { flags, graph, levelOf, mark, t } from './helpers.js';

const s = { id: 's', kind: 'split' };
const base = () => graph([t('p', [t('x'), t('y')], [['x', 'y']]), s, t('a'), t('b')], [['p', 's']]);
const keyOf = (top, path) => g.find(top, path).key;
const pin = (top, path, split = 's') => `${split}/${keyOf(top, path)}`;
/** x leads to a, and y to b. */
const wired = () => { const top = base(); return g.addWire(g.addWire(top, pin(top, 'p/x'), 'a'), pin(top, 'p/y'), 'b'); };
const wires = (top) => top.wires.map((w) => `${w.from}>${w.to}`).sort();

test('every sub-task has a wire of its own', () => {
  const top = wired();
  assert.equal(top.wires.length, 3);
  assert.deepEqual(g.partsOf(top, 's').map((x) => x.name), ['x', 'y']);
  assert.equal(flags(top, 's', 'a', 'b'), 'todo todo todo');
  assert.deepEqual(g.needs(top, 'a'), ['x']);
  const one = mark(top, 'p/x', 'done');
  assert.equal(flags(one, 'p', 's', 'a', 'b'), 'progress progress ready todo');
  const cut = mark(top, 'p/x', 'cut');
  assert.equal(flags(cut, 'a'), 'blocked');
  assert.equal(g.cutReason(cut, 'a'), '“x” was cut');
  assert.equal(g.labelOf(top, pin(top, 'p/x')), 'x');
});

test('it is saved and read, in any order of the wires', () => {
  const top = wired();
  assert.deepEqual(readGraph(JSON.parse(JSON.stringify(top))), top);
  // A wire that makes no sense has them all added one by one.
  const mixed = { ...top, wires: [...top.wires].reverse().concat({ id: 'w', from: 'a', to: 'nowhere' }) };
  assert.deepEqual(wires(readGraph(JSON.parse(JSON.stringify(mixed)))), wires(top));
});

test('what goes in and out', () => {
  const top = wired();
  assert.match(g.wireProblem(top, 'a', 's'), /one wire/);
  assert.match(g.wireProblem(top, 's', 'b'), /one of the tasks/);
  assert.match(g.wireProblem(graph([s]), 'start', 's'), /no sub-tasks/);
  assert.match(g.wireProblem(top, `s/${keyOf(top, 'a')}`, 'b'), /not on the split node/);
  assert.match(g.wireProblem(top, 'a', 'p'), /loop/);
  assert.match(g.wireProblem(top, pin(top, 'p/y'), 'p/x'), /loop/);
  assert.match(g.wireProblem(top, pin(top, 'p/x'), 'p/x'), /loop/);
  assert.equal(g.wireProblem(top, 'a', 'p/y'), null); // x, then a, then y.
  assert.equal(g.wireProblem(top, pin(top, 'p/y'), 'a'), null);
  assert.ok(!g.hasLoop(top));
});

test('after a combine node, it is the tasks that were wired into that', () => {
  const top = graph([t('p', [t('x')]), t('q'), { id: 'c', kind: 'combine' }, s, t('a')], [['p', 'c'], ['q', 'c'], ['c', 's']]);
  assert.deepEqual(g.partsOf(top, 's').map((x) => x.name), ['p', 'q']);
  assert.deepEqual(g.needs(g.addWire(top, pin(top, 'q'), 'a'), 'a'), ['q']);
});

test('one after another, down to the smallest sub-task', () => {
  let top = graph([t('p', [t('x', [t('deep')]), t('y')]), s, { id: 'e', kind: 'split' }, t('a')], [['p', 's']]);
  top = g.addWire(top, pin(top, 'p/x'), 'e');
  assert.deepEqual(g.partsOf(top, 'e').map((x) => x.name), ['deep']);
  top = g.addWire(top, pin(top, 'p/x/deep', 'e'), 'a');
  assert.deepEqual(g.needs(top, 'a'), ['deep']);
  // Without the first wire, nothing is left of the rest.
  assert.deepEqual(settle(g.removeWire(top, top.wires[0].id)).wires, []);
});

test('a wire goes when its sub-task goes', () => {
  const top = wired();
  assert.equal(settle(top), top);
  const next = settle(g.editInside(top, ['p'], (x) => g.removeTask(x, 'x')));
  assert.deepEqual(wires(next), ['p>s', `${pin(top, 'p/y')}>b`].sort());
});

test('deleting it wires the sub-tasks directly', () => {
  assert.deepEqual(wires(g.removeTask(wired(), 's')), ['p/x>a', 'p/y>b']);
  const inside = graph([t('o', [t('p', [t('x')]), s, t('a')], [['p', 's']])]);
  const next = g.editInside(inside, ['o'], (x) => g.addWire(x, `s/${keyOf(inside, 'o/p/x')}`, 'a'));
  assert.deepEqual(wires(g.nodeOf(g.editInside(next, ['o'], (x) => g.removeTask(x, 's')), 'o').inside), ['p/x>a']);
});

test('who hears about it, and what the lists in Parameters say', () => {
  const top = wired();
  const inside = levelOf(top, 'p/x');
  const said = (list) => list.map((d) => `${d.name}${d.wire ? '' : '*'}`).join(' ');
  assert.deepEqual(downstreamOf(top, 'p').map((d) => d.node.name).sort(), ['a', 'b']);
  assert.ok(downstreamOf(inside, 'x').some((d) => d.node.name === 'a'));
  assert.ok(!downstreamOf(inside, 'x').some((d) => d.node.name === 'b'));
  assert.equal(said(dependsOn(top, 'a')), 'x');
  assert.equal(dependsOn(top, 'a')[0].about, 'through “Split”');
  assert.equal(dependsOn(top, 'a')[0].id, 's');
  assert.equal(said(neededBy(top, 'p')), 'Split a* b*');
  assert.match(said(neededBy(inside, 'x')), /^y a\*/);
});

test('charts look through it, and the timeline only waits for the one sub-task', () => {
  let top = graph([t('z'), t('p', [t('x'), t('y')], [['x', 'y']]), s, t('a'), { id: 'v', kind: 'chart', scope: 'before' }], [['z', 'p'], ['p', 's'], ['a', 'v']]);
  top = g.addWire(top, pin(top, 'p/x'), 'a');
  assert.deepEqual(tasksAt(top, 'v').map((x) => x.name).sort(), ['a', 'x', 'z']);
  for (const [path, hours] of [[[], 'z'], [['p'], 'x'], [['p'], 'y']].map(([at, id]) => [at, [id, 8]])) top = g.editInside(top, path, (x) => g.updateNode(x, hours[0], { estimate: hours[1] }));
  assert.deepEqual([spanOf(top, 'a').start, spanOf(top, 'p').end], [16, 24]);
});

test('it survives moving and importing', () => {
  const main = importInto(emptyMain(), JSON.parse(JSON.stringify({ ...wired(), id: 'one' }))).graph;
  const twice = importInto(main, asFile(main, 'one')).graph;
  assert.equal(settle(twice), twice);
  const [one, two] = g.boardsOf(twice).filter((x) => x.nodes.some((n) => n.kind === 'split'));
  assert.equal(two.wires.length, 3);
  assert.notEqual(g.partsOf(one, 's')[0].key, g.partsOf(two, 's')[0].key);
  assert.deepEqual(g.needs(two, 'a'), ['x']);
  const { board, lost } = moveTo(main, ['one'], 'p', []);
  assert.equal(lost, 0);
  const there = g.boardsOf(settle(board)).find((x) => x.nodes.some((n) => n.kind === 'split'));
  assert.deepEqual(g.needs(there, 'a'), ['x']);
});
