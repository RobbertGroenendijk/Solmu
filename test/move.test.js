import test from 'node:test';
import assert from 'node:assert/strict';
import { mainWith } from '../src/lib/board.js';
import * as g from '../src/lib/graph.js';
import { boardsFor, moveTo } from '../src/lib/move.js';
import { litBy, isLit } from '../src/lib/search.js';
import { graph, t } from './helpers.js';

// A (x > y), B (p > q) and C on the main board.
const main = (links = []) => {
  const inside = (id, ids) => ({ ...graph(ids.map((i) => t(i)), ids.length > 1 ? [ids] : []), id });
  const boards = mainWith([inside('A', ['x', 'y']), inside('B', ['p', 'q']), inside('C', [])]);
  const top = { ...boards, nodes: boards.nodes.map((n) => (g.isEnd(n) ? n : { ...n, key: n.id.repeat(6) })) };
  return links.reduce((b, [from, to]) => g.addWire(b, from, to), top);
};
const at = (board, path) => g.graphsAlong(board, path).at(-1);
const ids = (board, path) => g.subTasks({ inside: at(board, path) }).map((n) => n.id);
const all = (board) => g.boardsOf(board).flatMap((b) => b.wires.map((w) => `${[...g.pathOf(b), ''].join('/')}${w.from}>${w.to}`)).sort();

test('a task moves with its key and what is inside it', () => {
  const top = main();
  const key = g.nodeOf(top, 'A').key;
  const { board, path, lost } = moveTo(top, [], 'A', ['B']);
  assert.deepEqual([path, lost], [['B', 'A'], 0]);
  assert.deepEqual([ids(board, []), ids(board, ['B']), ids(board, ['B', 'A'])], [['B', 'C'], ['p', 'q', 'A'], ['x', 'y']]);
  assert.equal(g.nodeOf(at(board, ['B']), 'A').key, key);
  // And out again.
  assert.deepEqual(ids(moveTo(board, ['B', 'A'], 'x', []).board, []), ['B', 'C', 'x']);
});

test('wires go along, to the board that holds both ends', () => {
  const { board, lost } = moveTo(main([['A/y', 'B/p']]), ['A'], 'y', ['B']);
  assert.equal(lost, 0);
  assert.deepEqual(all(board), ['/A/x>B/y', 'B/p>q', 'B/y>p'].map((w) => w.replace(/^\//, '')).sort());
  // A wire from outside keeps leading inside.
  const outer = moveTo(main([['C', 'A/x']]), [], 'A', ['B']);
  assert.ok(all(outer.board).includes('C>B/A/x'));
});

test('a wire that makes no sense in the new place is left out and counted', () => {
  const { board, lost } = moveTo(main([['A', 'C']]), [], 'C', ['A']);
  assert.equal(lost, 1);
  assert.deepEqual(all(board), ['A/x>y', 'B/p>q']);
  // Wires to the start and the end of the old board are not worth mentioning.
  const ended = g.editInside(main(), ['A'], (b) => g.addWire(g.addWire(b, 'start', 'x'), 'y', 'done'));
  assert.equal(moveTo(ended, ['A'], 'x', ['B']).lost, 0);
});

test('merge nodes keep following a task that moves, but it can not wait for itself', () => {
  const top = main();
  const merge = g.makeMerge([g.nodeOf(at(top, ['A']), 'x').key]);
  const follows = g.editInside(top, ['B'], (b) => g.addWire(g.addTask(b, merge), merge.id, 'p'));
  const { board } = moveTo(follows, ['A'], 'x', ['C']);
  assert.deepEqual(g.pathOf(g.sourceOf(at(board, ['B']), merge.id).graph), ['C']);
  // Something inside A follows B, so A can't go into B.
  const waits = g.makeMerge([g.nodeOf(top, 'B').key]);
  const loop = g.editInside(top, ['A'], (b) => g.addWire(g.addTask(b, waits), waits.id, 'x'));
  assert.match(moveTo(loop, [], 'A', ['B']).problem, /wait for itself/);
});

test('it keeps the department and owner that it showed', () => {
  const owner = { name: 'Anna', slack: null };
  const top = g.updateNode(g.updateNode(main(), 'A', { department: 'audio', owner }), 'B', { department: 'audio' });
  const moved = (to) => { const { board, path } = moveTo(top, ['A'], 'x', to); return g.nodeOf(at(board, path.slice(0, -1)), path.at(-1)); };
  assert.deepEqual([moved(['C']).department, moved(['C']).owner], ['audio', owner]);
  assert.equal(moved(['B']).department, null); // The same there.
});

test('a task can go to any board but its own, itself, or inside itself', () => {
  const names = (path, id) => boardsFor(main(), path, id).map((b) => b.path.join('/'));
  assert.deepEqual(names([], 'A'), ['B', 'B/p', 'B/q', 'C']);
  assert.deepEqual(names(['A'], 'x'), ['', 'A/y', 'B', 'B/p', 'B/q', 'C']);
  assert.ok(moveTo(main(), [], 'A', ['A', 'x']).problem);
  assert.ok(moveTo(main(), [], 'A', ['gone']).problem);
  // The same id can be on both boards.
  const twin = g.editInside(main(), ['B'], (b) => g.addTask(b, { ...g.makeTask('Other x'), id: 'x' }));
  const { board, path } = moveTo(twin, ['A'], 'x', ['B']);
  assert.notEqual(path[1], 'x');
  assert.equal(ids(board, ['B']).length, 4);
});

test('a search lights up tasks on the open board, and what holds them', () => {
  const top = main();
  const lit = litBy(top, 'name:x', top);
  assert.deepEqual([[...lit.own], [...lit.inside]], [['A/x'], [['A', 1]]]);
  assert.deepEqual([isLit(lit, 'A'), isLit(lit, 'A/x'), isLit(lit, 'A/y'), isLit(lit, 'B')], [true, true, false, false]);
  assert.deepEqual([...litBy(top, 'name:x', at(top, ['A'])).own], ['x']);
  assert.equal(litBy(top, 'name:x', at(top, ['B'])).own.size, 0); // Only elsewhere, so nothing here is lit.
  assert.equal(litBy(top, 'nothing like it', top), null);
  assert.equal(litBy(top, 'dept:', top), null);
});
