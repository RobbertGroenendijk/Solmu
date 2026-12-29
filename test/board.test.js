import test from 'node:test';
import assert from 'node:assert/strict';
import { asRequest, boardOf, emptyBoard, importInto, newRequest } from '../src/lib/board.js';
import * as g from '../src/lib/graph.js';
import { arrangeBoard } from '../src/lib/layout.js';
import { downstreamOf, messageFor } from '../src/lib/notify.js';
import { readGraph } from '../src/lib/read.js';
import { buildScene } from '../src/lib/scene.js';
import { flags, mark, raw, t } from './helpers.js';

const request = (id, tasks, wires) => readGraph({ ...raw(tasks, wires), id, nodes: raw(tasks).nodes.map((n) => (n.kind === 'request' ? { ...n, name: `Request ${id}` } : n)) });
const board = () => boardOf([request('A', [t('x'), t('y')], [['x', 'y']]), request('B', [t('z')]), request('C', [])]);
const wires = (top) => top.wires.map((w) => `${w.from}>${w.to}`);

test('a request waits for the ones wired into it, with all its tasks', () => {
  let top = g.addWire(board(), 'A', 'B');
  assert.equal(flags(top, 'A', 'B', 'B/z', 'C'), 'ready todo todo ready');
  top = mark(mark(top, 'A/x', 'done'), 'A/y', 'done');
  assert.equal(flags(top, 'A', 'B', 'B/z'), 'done ready ready');
  assert.equal(flags(mark(top, 'A', 'cut'), 'B', 'B/z'), 'blocked blocked');
  assert.match(g.wireProblem(top, 'B', 'A'), /loop/);
});

test('tasks in different requests can be wired together', () => {
  const top = g.addWire(board(), 'A/x', 'B/z');
  assert.deepEqual(wires(top), ['A/x>B/z']);
  assert.equal(flags(top, 'B/z'), 'todo');
  assert.equal(flags(mark(top, 'A/x', 'done'), 'B/z'), 'ready');
  assert.match(messageFor(g.networkOf(top, 'A'), 'x'), /^Request A: update from x\n/);
  assert.deepEqual(downstreamOf(g.networkOf(g.addWire(board(), 'A', 'B'), 'A'), 'y').map((d) => d.node.name), ['Request B']);
});

test('messages name the request, or the board only where they must', () => {
  const top = g.addWire(board(), 'A', 'B');
  assert.match(messageFor(top, 'A'), /^Update from Request A\n\nRequest B\n- Request A is awaiting\. Request B still needs Request A\./);
  assert.match(messageFor(g.networkOf(top, 'A'), 'request'), /^New request: Request A/);
  assert.deepEqual(g.trailOf(g.networkOf(top, 'A')), ['Request A']);
});

test('the board shows requests without a start or an end', () => {
  const scene = buildScene(board());
  assert.deepEqual(scene.cards.map((c) => c.key), ['A', 'B', 'C']);
  assert.equal(scene.loose.length, 0);
  assert.equal(scene.placed.length, 5); // The ends are there, so turning auto layout off keeps them.
  assert.deepEqual(buildScene(board(), { expanded: true }).frames.map((f) => f.key), ['A', 'B']);
  assert.equal(buildScene(emptyBoard()).cards.length, 0);
});

test('requests fill rows, below the ones that are wired together', () => {
  const many = boardOf(Array.from({ length: 9 }, (_, i) => request(`r${i}`, [])));
  const nodes = many.nodes.filter((n) => !g.isEnd(n));
  const at = (graph) => new Map(arrangeBoard({ ...graph, nodes }, {}, 20).nodes.map((n) => [n.id, n]));
  const loose = [...at(many).values()];
  assert.equal(new Set(loose.map((n) => `${n.x} ${n.y}`)).size, 9);
  assert.ok(new Set(loose.map((n) => n.y)).size > 1 && new Set(loose.map((n) => n.x)).size > 2);
  const wired = at(g.addWire(many, 'r0', 'r1'));
  assert.ok(wired.get('r0').x < wired.get('r1').x);
  assert.ok([...wired.values()].every((n) => ['r0', 'r1'].includes(n.id) || n.y >= wired.get('r0').y + 160));
});

test('a request goes into a file and back', () => {
  const top = board();
  const { board: next, added } = importInto(top, JSON.parse(JSON.stringify(asRequest(top, 'A'))));
  assert.equal(added.length, 1);
  assert.notEqual(added[0], 'A');
  assert.equal(g.nodeOf(next, added[0]).name, 'Request A');
  const keys = g.networksOf(next).flatMap((x) => x.nodes.filter((n) => n.kind === 'work').map((n) => n.key));
  assert.equal(new Set(keys).size, keys.length);
  assert.throws(() => importInto(top, { hello: 1 }));
});

test('a whole board goes into a file and back, with its wires', () => {
  const top = g.addWire(g.addWire(board(), 'A', 'B'), 'A/x', 'C');
  const file = JSON.parse(JSON.stringify({ board: top }));
  assert.deepEqual(wires(importInto(emptyBoard(), file).board), ['A>B', 'A/x>C']);
  const twice = importInto(top, file);
  assert.equal(twice.added.length, 3);
  assert.equal(twice.board.wires.length, 4);
  assert.equal(readGraph(JSON.parse(JSON.stringify(twice.board))).wires.length, 4);
});

test('a new request has a board of its own', () => {
  const made = newRequest({ auto: false, align: 'top' });
  const top = g.addTask(emptyBoard(), made);
  assert.equal(g.titleOf(g.networkOf(top, made.id)), 'New request');
  assert.deepEqual([g.networkOf(top, made.id).auto, g.networkOf(top, made.id).align], [false, 'top']);
  const renamed = g.editInside(top, [made.id], (x) => g.updateNode(x, 'request', { name: 'Level 1' }));
  assert.equal(g.nodeOf(renamed, made.id).name, 'Level 1');
});
