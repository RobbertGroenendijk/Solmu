import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import { peopleIn } from '../src/lib/people.js';
import { sampleGraphs } from '../src/lib/sample.js';

const T = (id, status = 'todo') => ({ id, name: id, status });
const wires = (...pairs) => pairs.map(([from, to]) => ({ from, to }));
// Outside: a/1 > b/1 > c/1. Inside b/1: request > x/1 > y/1 > done.
const inside = (x = 'todo', y = 'todo') => ({
  id: 'inside', nodes: [{ id: 'request', kind: 'request' }, { id: 'x', name: 'x', tasks: [T('x1', x)] }, { id: 'y', name: 'y', tasks: [T('y1', y)] }, { id: 'done', kind: 'done' }],
  wires: wires(['request', 'x'], ['x/x1', 'y/y1'], ['y', 'done']),
});
const build = (a = 'done', network = inside()) => g.readGraph({
  nodes: [{ id: 'request', kind: 'request' }, { id: 'a', name: 'a', tasks: [T('a1', a)] },
    { id: 'b', name: 'b', tasks: [{ ...T('b1', 'done'), network }] }, { id: 'c', name: 'c', tasks: [T('c1')] }, { id: 'done', kind: 'done' }],
  wires: wires(['a/a1', 'b/b1'], ['b/b1', 'c/c1'], ['c', 'done']),
});
const B = 'b/b1';
const mark = (graph, path, key, flag) => g.editInside(graph, path, (x) => g.setFlag(x, ...key.split('/'), flag));
const flag = (graph, path, key) => g.flagOf(g.graphsAlong(graph, path).at(-1), key);

test('a task follows the tasks inside it, whatever it was before', () => {
  assert.equal(flag(build(), [], B), 'ready');
  assert.equal(flag(build('done', inside('progress')), [], B), 'progress');
  assert.equal(flag(build('done', inside('done', 'blocked')), [], B), 'blocked');
  const done = build('done', inside('done', 'done'));
  assert.equal(flag(done, [], B), 'done');
  assert.equal(flag(done, [], 'c/c1'), 'ready');
  assert.equal(flag(build(), [], 'c/c1'), 'todo');
});

test('an empty network leaves the task as it was', () => {
  const empty = g.emptyGraph('');
  assert.equal(flag(build('done', empty), [], B), 'done');
  assert.equal(g.hasNetwork(g.find(build('done', empty), B).task), false);
});

test('work inside waits for what the task depends on', () => {
  const graph = build('progress');
  assert.equal(flag(graph, [B], 'x/x1'), 'todo');
  const network = g.networkOf(graph, B);
  assert.deepEqual(g.needs(network, 'request'), ['a1']);
  assert.equal(flag(mark(graph, [], 'a/a1', 'done'), [B], 'x/x1'), 'ready');
});

test('cutting reaches into a network and out of it', () => {
  const start = build('progress', inside('done', 'progress'));
  const before = mark(start, [], 'a/a1', 'cut');
  assert.equal(flag(before, [B], 'x/x1'), 'done');
  assert.equal(flag(before, [B], 'y/y1'), 'blocked');
  assert.equal(g.cutReason(g.networkOf(before, B), 'y/y1'), '“a1” was cut');
  assert.equal(flag(before, [], 'c/c1'), 'blocked');

  const within = mark(build(), [B], 'x/x1', 'cut');
  assert.equal(flag(within, [], B), 'blocked');
  assert.equal(flag(within, [], 'c/c1'), 'blocked');
  assert.equal(g.cutReason(within, 'c/c1'), '“x1” was cut');

  const whole = mark(start, [], B, 'cut');
  assert.equal(flag(whole, [B], 'x/x1'), 'cut');
  assert.equal(flag(mark(whole, [], B, 'todo'), [B], 'y/y1'), 'progress');
});

test('the request inside and the task are the same thing', () => {
  const graph = g.editInside(build(), [B], (x) => g.updateNode(x, 'request', { name: 'Renamed', owner: { name: 'Anna', slack: null } }));
  assert.equal(g.labelOf(graph, B), 'Renamed');
  assert.equal(g.titleOf(g.networkOf(graph, B)), 'Renamed');
  assert.equal(g.ownerOf(g.networkOf(graph, B), 'x/x1').name, 'Anna');
  assert.equal(peopleIn([graph])[0].name, 'Anna');
});

test('networks go several levels deep, and are saved without their surroundings', () => {
  const deep = [B, 'x/x1'];
  let graph = g.editInside(build(), deep, (x) => g.addNode(x, { ...g.makeNode('code', 'deep', 0, 0), id: 'z' }));
  graph = g.editInside(graph, deep, (x) => g.addTask(x, 'z', { ...g.makeTask('z1'), id: 'z1', status: 'progress' }));
  assert.equal(flag(graph, deep, 'z/z1'), 'progress');
  assert.equal(flag(graph, [], B), 'progress');
  assert.deepEqual(g.leafTasks(graph).map((t) => t.task.name), ['a1', 'z1', 'y1', 'c1']);
  assert.deepEqual(g.leafTasks(graph)[1].path, deep);
  assert.ok(!JSON.stringify(graph).includes('context'));
  const again = g.readGraph(JSON.parse(JSON.stringify(graph)));
  assert.equal(flag(again, deep, 'z/z1'), 'progress');
  assert.equal(g.graphsAlong(graph, [B, 'gone/1']).length, 2);
  assert.equal(g.editInside(graph, deep, (x) => x), graph);
});

test('the example has a network inside', () => {
  const [model] = sampleGraphs();
  assert.equal(g.flagOf(model, 'concept/sheet'), 'progress');
  assert.ok(g.leafTasks(model).length > model.nodes.flatMap((n) => n.tasks).length);
});
