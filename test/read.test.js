import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import { readGraph } from '../src/lib/read.js';
import { raw, t } from './helpers.js';

test('two nodes never share an id', () => {
  const top = readGraph(raw([t('a'), { ...t('a'), name: 'other' }]));
  assert.equal(new Set(top.nodes.map((n) => n.id)).size, 4);
  assert.deepEqual(top.nodes.map((n) => n.name), ['R', 'a', 'other', 'Done']);
});

test('wires keep their ids, and only wires that make sense are read', () => {
  const file = raw([t('a'), t('b', [t('x'), t('y')]), t('c')]);
  file.wires = [{ id: 'one', from: 'a', to: 'b/x' }, { id: 'one', from: 'b/x', to: 'c' }];
  const [first, second] = readGraph(file).wires;
  assert.equal(first.id, 'one');
  assert.notEqual(second.id, 'one');
  const wires = (...list) => readGraph({ ...file, wires: list.map(([from, to]) => ({ from, to })) }).wires.map((w) => `${w.from}>${w.to}`);
  assert.deepEqual(wires(['a', 'gone'], ['a', 'c'], ['a', 'c'], ['done', 'a'], ['c', 'c']), ['a>c']);
  assert.deepEqual(wires(['a', 'b'], ['b', 'c'], ['c', 'a']), ['a>b', 'b>c']); // The last one would make a loop.
  assert.deepEqual(wires(['b/x', 'c'], ['c', 'b/y']), ['b/x>c', 'c>b/y']); // Back into the same task is no loop.
  // A wire between two sub-tasks moves into their task.
  const moved = readGraph({ ...file, wires: [{ from: 'b/x', to: 'b/y' }] });
  assert.equal(moved.wires.length, 0);
  assert.equal(g.find(moved, 'b').inside.wires.length, 1);
});
