import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import { fingerprint } from '../src/lib/storage.js';

// a (1, 2) > b/1 > c > done, with b/2 on its own
const build = (extra = []) => g.readGraph({
  nodes: [
    { id: 'r', kind: 'request' },
    ...['a', 'b', 'c'].map((id) => ({ id, name: id, tasks: ['1', '2'].map((t) => ({ id: t, name: `${id}${t}` })) })),
    { id: 'd', kind: 'done' },
  ],
  wires: [['r', 'a'], ['a/1', 'b/1'], ['b', 'c'], ['c', 'd'], ...extra].map(([from, to]) => ({ from, to })),
});
const mark = (graph, key, flag) => g.setFlag(graph, ...key.split('/'), flag);
const flags = (graph, ...keys) => keys.map((k) => g.flagOf(graph, k)).join(' ');

test('everything downstream of a cut task is blocked, the rest is not', () => {
  const graph = mark(mark(build(), 'c/1', 'progress'), 'a/1', 'cut');
  assert.equal(flags(graph, 'a/1', 'a/2', 'a'), 'cut ready ready');
  assert.equal(flags(graph, 'b/1', 'b/2', 'b'), 'blocked ready blocked');
  assert.equal(flags(graph, 'c/1', 'c/2', 'c', 'd'), 'blocked blocked blocked blocked');
  assert.deepEqual(g.blockedByCut(graph, 'c/1'), ['a/1']);
  assert.deepEqual(g.waitingOn(graph, 'b/1'), []);
  assert.equal(g.cutReason(mark(graph, 'b/2', 'cut'), 'c/1'), '“a1” was cut');
  const both = mark(g.addWire(graph, 'a/2', 'b/2'), 'a/2', 'cut');
  assert.equal(g.cutReason(both, 'c/1'), '“a1” and “a2” were cut');
});

test('bringing it back or removing the wire restores what was there', () => {
  const start = mark(build(), 'b/1', 'progress');
  const cut = mark(start, 'a/1', 'cut');
  const all = ['a/1', 'b/1', 'b', 'c/1', 'd'];
  assert.equal(flags(mark(cut, 'a/1', 'ready'), ...all), flags(start, ...all));
  const wire = cut.wires.find((w) => w.from === 'a/1');
  assert.equal(flags(g.removeWire(cut, wire.id), 'b/1', 'c/1'), 'progress todo');
});

test('finished work stays done and does not pass a cut on', () => {
  const graph = mark(mark(mark(build(), 'a/1', 'cut'), 'b/1', 'done'), 'b/2', 'done');
  assert.equal(flags(graph, 'b/1', 'b', 'c/1'), 'done done ready');
});

test('a cut task no longer counts for its node', () => {
  const graph = mark(mark(build(), 'a/1', 'cut'), 'a/2', 'done');
  assert.equal(flags(graph, 'a'), 'done');
  assert.equal(flags(mark(graph, 'a/2', 'cut'), 'a'), 'cut');
});

test('a whole node can be cut and keeps its task statuses', () => {
  const start = mark(build([['a', 'd']]), 'a/2', 'progress');
  const graph = g.updateNode(start, 'a', { cut: true });
  assert.equal(flags(graph, 'a', 'a/1', 'a/2', 'b/1', 'b/2', 'd'), 'cut cut cut blocked ready blocked');
  assert.equal(g.cutReason(graph, 'c/1'), '“a” was cut');
  assert.equal(flags(g.updateNode(graph, 'a', { cut: false }), 'a/2', 'b/1'), 'progress todo');
  const reread = g.readGraph(JSON.parse(JSON.stringify(graph)));
  assert.equal(flags(reread, 'a', 'b/1'), 'cut blocked');
  assert.notEqual(fingerprint(graph), fingerprint(start));
});

test('blocked by hand does not block what comes after', () => {
  const graph = mark(build(), 'a/1', 'blocked');
  assert.equal(flags(graph, 'b/1', 'c/1'), 'todo todo');
  assert.deepEqual(g.blockedByCut(graph, 'a/1'), []);
});

test('a long braided request is worked out quickly', () => {
  const ids = [...Array(60)].map((_, i) => `n${i}`);
  const graph = g.readGraph({
    nodes: [{ id: 'r', kind: 'request' }, ...ids.map((id) => ({ id, tasks: [{ id: '1' }, { id: '2' }] })), { id: 'd', kind: 'done' }],
    wires: ids.slice(1).flatMap((id, i) => ['1', '2'].flatMap((x) => ['1', '2'].map((y) => ({ from: `${ids[i]}/${x}`, to: `${id}/${y}` })))),
  });
  const before = Date.now();
  assert.equal(g.flagOf(g.setFlag(graph, 'n0', '1', 'cut'), 'n59/2'), 'blocked');
  assert.ok(Date.now() - before < 500);
});
