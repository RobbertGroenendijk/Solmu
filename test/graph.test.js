import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import { sampleGraphs } from '../src/lib/sample.js';

const t = (id, status = 'awaiting') => ({ id, name: id, status });
const build = (wires = [], a = [t('1'), t('2')], b = [t('1')]) =>
  g.readGraph({
    nodes: [{ id: 'r', kind: 'request' }, { id: 'a', name: 'a', tasks: a }, { id: 'b', name: 'b', tasks: b }, { id: 'd', kind: 'done' }],
    wires: wires.map(([from, to]) => ({ from, to })),
  });

test('a node flag follows its tasks', () => {
  const status = (...s) => g.statusOf(build([], s.map((x, i) => t(`${i}`, x))), 'a');
  assert.equal(status(), 'awaiting');
  assert.equal(status('awaiting', 'awaiting'), 'awaiting');
  assert.equal(status('awaiting', 'done'), 'progress');
  assert.equal(status('progress', 'awaiting'), 'progress');
  assert.equal(status('done', 'done'), 'done');
});

test('the done node follows what is wired into it, ignoring the request', () => {
  assert.equal(g.statusOf(build([['r', 'd']]), 'd'), 'awaiting');
  assert.equal(g.statusOf(build([['a', 'd']], [t('1', 'done')]), 'd'), 'done');
  assert.equal(g.statusOf(build([['a', 'd'], ['b', 'd']], [t('1', 'done')]), 'd'), 'progress');
});

test('nodes and tasks can depend on nodes or tasks', () => {
  for (const pair of [['a', 'b'], ['a', 'b/1'], ['a/1', 'b'], ['a/1', 'b/1'], ['a/1', 'a/2']]) {
    assert.equal(g.wireProblem(build(), ...pair), null, pair.join(' to '));
  }
});

test('loops are refused, but back and forth between tasks is fine', () => {
  assert.match(g.wireProblem(build([['a', 'b']]), 'b', 'a'), /loop/);
  assert.match(g.wireProblem(build([['a', 'b']]), 'b/1', 'a/1'), /loop/);
  assert.match(g.wireProblem(build(), 'a', 'a/1'), /loop/);
  assert.match(g.wireProblem(build(), 'a/1', 'a'), /loop/);
  const zigzag = build([['a/1', 'b/1']]);
  assert.equal(g.wireProblem(zigzag, 'b/1', 'a/2'), null);
  assert.equal(g.arrange(g.addWire(zigzag, 'b/1', 'a/2')).nodes.length, 4);
});

test('request is first and done is last', () => {
  assert.ok(g.wireProblem(build(), 'a', 'r'));
  assert.ok(g.wireProblem(build(), 'd', 'a'));
});

test('waiting and ready', () => {
  const graph = build([['a/1', 'b']]);
  assert.deepEqual(g.waitingOn(graph, 'b'), ['a/1']);
  assert.deepEqual(g.readyTasks(graph).map((x) => x.node.id), ['a', 'a']);
  const after = g.updateTask(graph, 'a', '1', { status: 'done' });
  assert.deepEqual(g.waitingOn(after, 'b'), []);
});

test('removing a node or task removes its wires', () => {
  const graph = build([['a/1', 'b'], ['a', 'd'], ['b', 'd']]);
  assert.equal(g.removeTask(graph, 'a', '1').wires.length, 2);
  assert.equal(g.removeNode(graph, 'a').wires.length, 1);
  assert.equal(g.removeNode(graph, 'r'), graph);
});

test('arrange never moves wires to the left in the examples', () => {
  for (const s of sampleGraphs()) {
    const x = (key) => g.find(s, key).node.x;
    assert.ok(s.wires.length >= 10);
    for (const w of s.wires) assert.ok(x(w.from) <= x(w.to), `${w.from} to ${w.to}`);
  }
});

test('ready means awaiting with every dependency done', () => {
  const graph = build([['a/1', 'b/1'], ['a', 'd']]);
  assert.equal(g.flagOf(graph, 'a/1'), 'ready'); // Nothing in front of it.
  assert.equal(g.flagOf(graph, 'b/1'), 'awaiting');
  assert.equal(g.flagOf(graph, 'b'), 'awaiting');
  assert.equal(g.flagOf(graph, 'd'), 'awaiting');
  const after = g.updateTask(graph, 'a', '1', { status: 'done' });
  assert.equal(g.flagOf(after, 'b/1'), 'ready');
  assert.equal(g.flagOf(after, 'b'), 'ready');
  assert.equal(g.flagOf(g.updateTask(after, 'b', '1', { status: 'progress' }), 'b/1'), 'progress');
  assert.equal(g.flagOf(g.updateTask(after, 'a', '1', { status: 'progress' }), 'b/1'), 'awaiting');
});

test('a task also waits for what its node depends on', () => {
  const graph = build([['a', 'b']]);
  assert.equal(g.flagOf(graph, 'b/1'), 'awaiting');
});

test('marking a task', () => {
  const graph = build([['a/1', 'b/1']]);
  const mark = (x, node, flag) => g.setFlag(x, node, '1', flag);
  // Ready by hand holds although a/1 is not done, and can be taken back.
  const early = mark(graph, 'b', 'ready');
  assert.equal(g.flagOf(early, 'b/1'), 'ready');
  assert.equal(g.flagOf(early, 'b'), 'ready');
  assert.equal(g.flagOf(mark(early, 'b', 'awaiting'), 'b/1'), 'awaiting');
  // Ready with nothing in front stays automatic.
  const done = mark(mark(graph, 'a', 'done'), 'b', 'ready');
  assert.equal(g.flagOf(mark(done, 'a', 'progress'), 'b/1'), 'awaiting');
});

test('blocked shows on the node and holds up what comes after', () => {
  const graph = g.setFlag(build([['a/1', 'b/1'], ['a', 'd']], [t('1'), t('2', 'done')]), 'a', '1', 'blocked');
  assert.equal(g.flagOf(graph, 'a'), 'blocked');
  assert.equal(g.flagOf(graph, 'd'), 'blocked');
  assert.equal(g.flagOf(graph, 'b/1'), 'awaiting');
});

test('to do from earlier versions becomes awaiting', () => {
  assert.equal(build([], [t('1', 'todo')]).nodes[1].tasks[0].status, 'awaiting');
});
