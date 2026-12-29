import test from 'node:test';
import assert from 'node:assert/strict';
import { asFile, asTask, mainWith, emptyMain, importInto, readMain, withBoard } from '../src/lib/board.js';
import * as g from '../src/lib/graph.js';
import { downstreamOf, messageFor } from '../src/lib/notify.js';
import { readGraph } from '../src/lib/read.js';
import { buildScene } from '../src/lib/scene.js';
import { flags, mark, raw, t } from './helpers.js';

const boardFor = (id, tasks, wires) => readGraph({ ...raw(tasks, wires), id, nodes: raw(tasks).nodes.map((n) => (n.kind === 'start' ? { ...n, name: `Task ${id}` } : n)) });
const board = () => mainWith([boardFor('A', [t('x'), t('y')], [['x', 'y']]), boardFor('B', [t('z')]), boardFor('C', [])]);
const wires = (top) => top.wires.map((w) => `${w.from}>${w.to}`);

test('a board waits for the ones wired into it, with all its tasks', () => {
  let top = g.addWire(board(), 'A', 'B');
  assert.equal(flags(top, 'A', 'B', 'B/z', 'C'), 'ready todo todo ready');
  top = mark(mark(top, 'A/x', 'done'), 'A/y', 'done');
  assert.equal(flags(top, 'A', 'B', 'B/z'), 'done ready ready');
  assert.equal(flags(mark(top, 'A', 'cut'), 'B', 'B/z'), 'blocked blocked');
  assert.match(g.wireProblem(top, 'B', 'A'), /loop/);
});

test('tasks in different boards can be wired together', () => {
  const top = g.addWire(board(), 'A/x', 'B/z');
  assert.deepEqual(wires(top), ['A/x>B/z']);
  assert.equal(flags(top, 'B/z'), 'todo');
  assert.equal(flags(mark(top, 'A/x', 'done'), 'B/z'), 'ready');
  assert.match(messageFor(g.boardOf(top, 'A'), 'x'), /^Task A: update from x\n/);
  assert.deepEqual(downstreamOf(g.boardOf(g.addWire(board(), 'A', 'B'), 'A'), 'y').map((d) => d.node.name), ['Task B']);
});

test('messages name the board, or the board only where they must', () => {
  const top = g.addWire(board(), 'A', 'B');
  assert.match(messageFor(top, 'A'), /^Update from Task A\n\nTask B\n- Task A is awaiting\. Task B still needs Task A\./);
  assert.match(messageFor(g.boardOf(top, 'A'), 'start'), /^New: Task A/);
  assert.deepEqual(g.trailOf(g.boardOf(top, 'A')), ['Task A']);
});

test('the main board has a start and a done node, with everything in parallel between them', () => {
  const lines = (scene) => scene.loose.map((l) => `${l.from.key}>${l.to.key}`);
  const scene = buildScene(board());
  assert.deepEqual(scene.cards.map((c) => c.key).sort(), ['A', 'B', 'C', 'done', 'start']);
  assert.deepEqual(lines(scene), ['start>A', 'A>done', 'start>B', 'B>done', 'start>C', 'C>done']);
  const at = new Map(scene.cards.map((c) => [c.key, c]));
  assert.ok(at.get('start').x < at.get('A').x && at.get('A').x === at.get('C').x && at.get('C').x < at.get('done').x);
  // In sequence.
  assert.deepEqual(lines(buildScene(g.addWire(g.addWire(board(), 'A', 'B'), 'B', 'C'))), ['start>A', 'C>done']);
  assert.deepEqual(buildScene(board(), { expanded: true }).frames.map((f) => f.key), ['A', 'B']);
  assert.equal(buildScene(emptyMain()).cards.length, 2);
});

test('the start and done nodes of an older main board are put on either side', () => {
  const old = { ...board(), auto: false };
  const at = (b) => Object.fromEntries(b.nodes.map((n) => [n.id, n.x]));
  const spread = { ...old, nodes: old.nodes.map((n) => (g.isEnd(n) ? n : { ...n, x: { A: -200, B: 400, C: 900 }[n.id], y: 100 })) };
  assert.deepEqual(at(readMain(spread).board), { start: -560, A: -200, B: 400, C: 900, done: 1260 });
  const moved = readMain(spread).board;
  assert.deepEqual(at(readMain(moved).board), at(moved)); // Only once.
});

test('wires to the start and done nodes survive a file, and a task that cannot be read', () => {
  const top = g.addWire(g.addWire(board(), 'start', 'A'), 'C', 'done');
  const old = JSON.parse(JSON.stringify(top).replaceAll('"start"', '"request"').replaceAll('"id":"done"', '"id":"end"').replaceAll('"to":"done"', '"to":"end"'));
  const file = JSON.parse(JSON.stringify({ board: old }));
  assert.deepEqual(wires(importInto(emptyMain(), file).graph), ['start>A', 'C>done']);
  const broken = readMain({ ...old, nodes: [...old.nodes, { id: 'bad', kind: 'work', inside: { nodes: 1 } }] });
  assert.equal(broken.unreadable, 1);
  assert.equal(broken.board.wires.length, 2);
});

test('a board goes into a file and back', () => {
  const top = board();
  const { graph: next, added } = importInto(top, JSON.parse(JSON.stringify(asFile(top, 'A'))));
  assert.equal(added.length, 1);
  assert.notEqual(added[0], 'A');
  assert.equal(g.nodeOf(next, added[0]).name, 'Task A');
  const keys = g.boardsOf(next).flatMap((x) => x.nodes.filter((n) => n.kind === 'work').map((n) => n.key));
  assert.equal(new Set(keys).size, keys.length);
  assert.throws(() => importInto(top, { hello: 1 }));
});

test('a whole board goes into a file and back, with its wires', () => {
  const top = g.addWire(g.addWire(board(), 'A', 'B'), 'A/x', 'C');
  const file = JSON.parse(JSON.stringify({ board: top }));
  assert.deepEqual(wires(importInto(emptyMain(), file).graph), ['A>B', 'A/x>C']);
  const twice = importInto(top, file);
  assert.equal(twice.added.length, 3);
  assert.equal(twice.graph.wires.length, 4);
  assert.equal(readGraph(JSON.parse(JSON.stringify(twice.graph))).wires.length, 4);
});

test('a new task has a board as the settings say, at any level', () => {
  const made = withBoard(g.makeTask('Level'), { auto: false, align: 'top' });
  const top = g.addTask(emptyMain(), made);
  assert.equal(g.titleOf(g.boardOf(top, made.id)), 'Level');
  assert.deepEqual([g.boardOf(top, made.id).auto, g.boardOf(top, made.id).align], [false, 'top']);
  assert.equal(g.hasSubTasks(g.nodeOf(top, made.id)), false);
  const plain = g.makeTask('Plain');
  assert.equal(withBoard(plain), plain);
  const renamed = g.editInside(top, [made.id], (x) => g.updateNode(x, 'start', { name: 'Level 1' }));
  assert.equal(g.nodeOf(renamed, made.id).name, 'Level 1');
});

test('a board shows what comes in from outside and what goes out, at the task it is about', () => {
  let top = g.addWire(g.addWire(g.addWire(board(), 'A/x', 'B/z'), 'A/y', 'B'), 'B/z', 'C');
  const inside = g.boardOf(top, 'B');
  const said = (links) => links.map((l) => [l.name, l.parent, l.flag, l.whole, l.wires.map((w) => w.near)]);
  assert.deepEqual(said(g.linksOf(inside).in), [['x', 'Task A', 'ready', false, ['z']], ['y', 'Task A', 'todo', true, []]]);
  assert.deepEqual(said(g.linksOf(inside).out), [['Task C', null, 'todo', false, ['z']]]);
  const scene = buildScene(inside);
  assert.deepEqual(scene.wires.map((w) => [w.from.key, Boolean(w.from.pin), w.to.key]), [['start', true, 'z'], ['z', false, 'done']]);
  assert.equal(scene.loose.length, 0);
  assert.deepEqual(g.linksOf(top), { in: [], out: [] });
  // The same between tasks inside one board, and further in.
  top = mainWith([readGraph({ ...raw([t('a', [t('p')]), t('b', [t('q', [t('r')])])], [['a/p', 'b/q/r'], ['a', 'done']]), id: 'A' })]);
  const q = g.graphsAlong(top, ['A', 'b', 'q']).at(-1);
  assert.deepEqual(said(g.linksOf(q).in), [['p', 'a', 'ready', false, ['r']]]);
  assert.deepEqual(g.linksOf(g.graphsAlong(top, ['A', 'a'])[2]).out.map((l) => l.name), ['r']); // The end is no news.
});

test('wires pulled from outside links go in the board around it', () => {
  const top = g.addWire(board(), 'A', 'B');
  const inside = g.boardOf(top, 'B');
  const { pin } = g.linksOf(inside).in[0];
  const made = g.wireFor(inside, { key: 'start', pin }, { key: 'z' });
  assert.deepEqual([made.graph.id, made.from, made.to], ['board', 'A', 'B/z']);
  assert.equal(g.wireProblem(made.graph, made.from, made.to), null);
  assert.equal(g.wireFor(inside, { key: 'start', pin }, { key: 'done' }), null);
  assert.deepEqual(g.wireFor(inside, { key: 'start' }, { key: 'z' }).graph, inside);
  const back = g.boardOf(top, 'A');
  const out = g.linksOf(back).out[0].pin;
  assert.deepEqual(['from', 'to'].map((k) => g.wireFor(back, { key: 'x' }, { key: 'done', pin: out })[k]), ['A/x', 'B']);
});

test('a task goes from any board into any other through a file', () => {
  const top = board();
  const file = JSON.parse(JSON.stringify(asFile(g.boardOf(top, 'A'), 'x')));
  const { graph: next, added } = importInto(g.boardOf(top, 'B'), file, top);
  assert.deepEqual(added, ['x']);
  assert.equal(g.nodeOf(next, 'x').name, 'x');
  assert.notEqual(g.nodeOf(next, 'x').key, g.nodeOf(g.boardOf(top, 'A'), 'x').key);
});

test('boards from when they started with a request are read the same', () => {
  const old = JSON.parse(JSON.stringify(asFile(board(), 'A')).replaceAll('"start"', '"request"'));
  assert.deepEqual(readGraph(old).nodes.map((n) => n.kind), ['start', 'work', 'work', 'done']);
  assert.equal(g.find(g.editInside(g.addTask(emptyMain(), asTask(readGraph(old))), ['A'], (x) => x), 'A').inside.nodes[0].kind, 'start');
});
