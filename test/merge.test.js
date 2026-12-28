import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import * as read from '../src/lib/read.js';
import * as layout from '../src/lib/layout.js';
import { keyFor, newKey, readKey } from '../src/lib/keys.js';
import { downstreamOf, messageFor } from '../src/lib/notify.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { buildScene } from '../src/lib/scene.js';
import { flags, levelOf, mark, raw, t } from './helpers.js';

const request = (id, tasks, wires) => read.readGraph({ ...raw(tasks, wires), id });
const m = (id, source) => ({ id, kind: 'merge', source });
/** Request A has a/x and b. Request B has a task c that waits for a merge node. */
const pair = (source = 'A/a/x') => [
  request('A', [t('a', [t('x'), t('y')]), t('b')]),
  request('B', [m('m', keyFor(source)), t('c'), t('d')], [['m', 'c'], ['c', 'd']]),
];
/** The requests after marking something in one of them, linked again. */
const after = (list, i, path, flag) => {
  const top = g.linkGraphs(list)[i];
  return list.map((x, j) => (i === j ? g.unlink(mark(top, path, flag)) : x));
};
const B = (list) => g.linkGraphs(list)[1];

test('every task has a key that stays the same', () => {
  const [a] = pair();
  const keys = g.mergeSources(B(pair())).map((s) => s.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.every((k) => readKey(k) === k));
  assert.equal(read.readGraph(JSON.parse(JSON.stringify(a))).nodes[1].key, a.nodes[1].key);
  const key = newKey();
  assert.equal(readKey(` ${key.toLowerCase()} `), key);
  assert.equal(readKey('ABC'), null);
  // Renamed and moved, the merge node still finds it.
  const [first, second] = pair();
  const renamed = g.unlink(g.editInside(first, ['a'], (x) => g.updateNode(x, 'x', { name: 'New name' })));
  assert.equal(g.labelOf(B([renamed, second]), 'm'), 'New name');
});

test('a merge node has the flag and name of its source, and work waits for it', () => {
  let list = pair();
  assert.equal(flags(B(list), 'm', 'c', 'd'), 'ready todo todo');
  assert.deepEqual(g.needs(B(list), 'c'), ['x']);
  assert.deepEqual(g.sourcesOf(B(list), 'c').map((s) => [s.name, s.parent]), [['x', 'a']]);
  list = after(list, 0, 'a/x', 'progress');
  assert.equal(flags(B(list), 'm', 'c'), 'progress todo');
  list = after(list, 0, 'a/x', 'done');
  assert.equal(flags(B(list), 'm', 'c', 'd'), 'done ready todo');
  // It is not work of its own.
  assert.equal(g.leafTasks(B(list)).length, 2);
});

test('cuts travel through merge nodes', () => {
  const list = after(pair(), 0, 'a', 'cut');
  assert.equal(flags(B(list), 'm', 'c', 'd'), 'cut blocked blocked');
  assert.equal(g.cutReason(B(list), 'd'), '“x” was cut');
});

test('a merge node can wait for a whole request, or for a task with sub-tasks', () => {
  let list = pair('A');
  assert.equal(g.labelOf(B(list), 'm'), 'R');
  list = after(after(after(list, 0, 'a/x', 'done'), 0, 'a/y', 'done'), 0, 'b', 'progress');
  assert.equal(flags(B(list), 'm', 'c'), 'progress todo');
  assert.equal(flags(B(after(list, 0, 'b', 'done')), 'm', 'c'), 'done ready');
  assert.equal(flags(B(after(after(pair('A/a'), 0, 'a/x', 'done'), 0, 'a/y', 'done')), 'm', 'c'), 'done ready');
});

test('a source that is gone holds work up and can be told apart', () => {
  const [, second] = pair();
  assert.equal(g.sourceOf(B([request('A', [t('b')]), second]), 'm'), null);
  assert.equal(flags(B([request('A', [t('b')]), second]), 'm', 'c'), 'todo todo');
  assert.equal(g.labelOf(B([request('A', [t('b')]), second]), 'm'), 'Missing task');
});

test('loops through other requests are refused', () => {
  const [first, second] = pair();
  const back = { ...first, nodes: [...first.nodes, { ...g.makeMerge([keyFor('B/d')]), id: 'back' }] };
  const [a] = g.linkGraphs([back, second]);
  assert.match(g.wireProblem(a, 'back', 'a'), /loop/); // a holds x, which c and d wait for.
  assert.match(g.wireProblem(a, 'back', 'a/x'), /loop/);
  assert.equal(g.wireProblem(a, 'back', 'b'), null);
  assert.match(g.wireProblem(a, 'b', 'back'), /follows its source/);
  const names = (options) => g.mergeSources(g.linkGraphs(pair())[0], options).filter((s) => !s.whole).map((s) => s.name);
  assert.deepEqual(names({ before: 'a' }), []);
  assert.deepEqual(names({ before: 'b' }), ['c', 'd', 'x', 'y']);
  // Waiting for the whole request counts all of its work.
  assert.ok(!g.mergeSources(g.linkGraphs(pair('A'))[0], { before: 'b' }).some((s) => s.name === 'c'));
});

test('a loop that came in with a file does not hang', () => {
  const list = [request('A', [m('m', keyFor('B/c')), t('a')], [['m', 'a']]), request('B', [m('m', keyFor('A/a')), t('c')], [['m', 'c']])];
  for (const top of g.linkGraphs(list)) {
    assert.equal(g.flagOf(top, 'done'), 'todo');
    assert.equal(g.canStart(top, top.nodes[2].id), false);
  }
  const cut = after(list, 0, 'a', 'cut');
  assert.ok(g.linkGraphs(cut).every((top) => g.flagOf(top, 'done')));
});

test('networks do not offer the tasks they are in', () => {
  const inner = levelOf(g.linkGraphs(pair())[0], 'a/x');
  assert.deepEqual(g.mergeSources(inner).map((s) => s.name), ['R', 'c', 'd', 'b']);
});

test('merge nodes inside a task work on every level', () => {
  const list = [pair()[0], request('B', [t('c', [m('m', keyFor('A/b')), t('p'), t('q')], [['m', 'p'], ['p', 'q']]), t('d')], [['c/m', 'd']])];
  assert.equal(flags(B(list), 'c/m', 'c/p', 'd'), 'ready todo todo');
  assert.equal(flags(B(after(list, 0, 'b', 'done')), 'c/p', 'd'), 'ready ready');
  assert.ok(buildScene(B(list), { expanded: true }).cards.some((c) => c.key === 'c/m'));
  assert.equal(g.editInside(B(list), ['c'], (x) => g.removeTask(x, 'm')).wires.length, 0);
});

test('work wired to the end counts for the whole request', () => {
  const list = [pair()[0], request('B', [m('m', keyFor('A/b')), t('c', 'done')], [['m', 'done']])];
  assert.equal(flags(B(list), 'done'), 'progress');
  assert.equal(flags(B(after(list, 0, 'b', 'done')), 'done'), 'done');
});

test('people in other requests are told', () => {
  const [a] = g.linkGraphs(pair());
  const inside = levelOf(a, 'a/x');
  assert.deepEqual(downstreamOf(inside, 'x').map((d) => d.node.name), ['c']);
  assert.match(messageFor(inside, 'x'), /c, in R\n- x is awaiting\. c still needs x\./);
  assert.deepEqual(downstreamOf(a, 'a').map((d) => d.node.name), ['c']);
  assert.deepEqual(downstreamOf(g.linkGraphs(pair('A'))[0], 'b').map((d) => d.node.name), ['c']);
  assert.equal(g.mergesOf(a, 'a').length, 1);
  assert.equal(g.mergesOf(a, 'a', false).length, 0);
});

test('importing a request twice gives the copy its own keys', () => {
  const file = request('A', [t('a', [t('x'), t('y')]), t('b', [m('m', keyFor('A/a/x')), t('p')], [['m', 'p']])]);
  const copy = { ...read.withOwnKeys(file, [file]), id: 'copy' };
  const [, top] = g.linkGraphs([file, copy]);
  const source = g.sourceOf(levelOf(top, 'b/m'), 'm');
  assert.equal(source.name, 'x');
  assert.equal(source.graph.context.root.id, 'copy');
  assert.equal(read.withOwnKeys(file, []), file);
});

test('a merge node is laid out right before the work that needs it', () => {
  const top = g.linkGraphs(sampleGraphs())[1];
  assert.equal(g.labelOf(top, 'character'), 'Character model');
  const x = Object.fromEntries(layout.arrange(top).nodes.map((n) => [n.id, n.x]));
  assert.ok(x.character < x.qa && x.character >= x.code);
  // It takes no column of its own when there already is one.
  const early = layout.arrange(B([pair()[0], request('B', [m('m', keyFor('A/b')), t('c')], [['request', 'c'], ['m', 'c']])])).nodes;
  assert.equal(early.find((n) => n.id === 'm').x, early.find((n) => n.id === 'request').x);
});

test('saving leaves out what links the requests', () => {
  const [a] = g.linkGraphs(pair());
  assert.ok(!('world' in g.unlink(a)));
  JSON.stringify(g.unlink(g.editInside(a, ['a'], (x) => g.removeTask(x, 'x'))));
});

const many = (...sources) => [
  request('A', [t('a', [t('x'), t('y')]), t('b')]),
  request('B', [{ id: 'm', kind: 'merge', sources: sources.map(keyFor) }, t('c'), t('d')], [['m', 'c'], ['c', 'd']]),
  request('C', [t('z')]),
];

test('a merge node can bring together tasks from different places', () => {
  let list = many('A/a/x', 'A/b', 'C/z');
  assert.equal(g.labelOf(B(list), 'm'), 'Merge of 3 tasks');
  assert.equal(flags(B(list), 'm', 'c'), 'ready todo');
  assert.deepEqual(g.needs(B(list), 'c'), ['x', 'b', 'z']);
  list = after(after(list, 0, 'a/x', 'done'), 2, 'z', 'done');
  assert.equal(flags(B(list), 'm', 'c'), 'progress todo');
  assert.deepEqual(g.needs(B(list), 'c'), ['b']);
  assert.equal(flags(B(after(list, 0, 'b', 'done')), 'm', 'c'), 'done ready');
  const cut = B(after(list, 0, 'b', 'cut'));
  assert.equal(flags(cut, 'm', 'c'), 'blocked blocked');
  assert.equal(g.cutReason(cut, 'd'), '“b” was cut');
  assert.equal(g.labelOf(g.updateNode(B(list), 'm', { name: 'Assets' }), 'm'), 'Assets');
});

test('one missing source among several still holds the rest up', () => {
  const list = after(many('A/b', 'A/gone'), 0, 'b', 'done');
  assert.equal(flags(B(list), 'm', 'c'), 'progress todo');
  assert.deepEqual(g.needs(B(list), 'c'), ['Missing task']);
  assert.deepEqual(g.mergedOf(B(list), 'm').map((s) => Boolean(s.missing)), [false, true]);
});

test('each source of a merge node is told apart in messages and loops', () => {
  const [a] = g.linkGraphs(many('A/a/x', 'A/b'));
  assert.match(messageFor(a, 'b'), /- b is awaiting\. c still needs x and b\./);
  assert.deepEqual(g.mergesOf(a, 'b')[0].via, [keyFor('A/b')]);
  assert.ok(!g.mergeSources(a, { before: 'b' }).some((s) => s.name === 'c'));
  const copy = read.withOwnKeys(many('A/b', 'B/c')[1], [many()[1]]);
  assert.equal(copy.nodes.find((n) => n.kind === 'merge').sources[0], keyFor('A/b'));
  assert.notEqual(copy.nodes.find((n) => n.kind === 'merge').sources[1], keyFor('B/c'));
});

test('a wire can start at one task of a merge node', () => {
  const [x, b] = ['A/a/x', 'A/b'].map(keyFor);
  const start = () => [
    many()[0],
    request('B', [{ id: 'm', kind: 'merge', name: 'Assets', sources: [x, b] }, t('c'), t('d'), t('e')], [[`m/${x}`, 'c'], ['m', 'd'], [`m/${b}`, 'e']]),
  ];
  let list = start();
  assert.equal(B(list).wires.length, 3);
  assert.deepEqual([g.needs(B(list), 'c'), g.needs(B(list), 'd')], [['x'], ['x', 'b']]);
  assert.deepEqual(g.sourcesOf(B(list), 'c').map((s) => [s.name, s.parent]), [['x', 'a']]);
  list = after(list, 0, 'a/x', 'done');
  assert.equal(flags(B(list), 'c', 'd', 'e'), 'ready todo todo');
  assert.equal(flags(B(after(list, 0, 'b', 'cut')), 'c', 'd', 'e'), 'ready blocked blocked');
  const [a] = g.linkGraphs(start());
  assert.deepEqual(downstreamOf(a, 'b').map((d) => d.node.name), ['d', 'e']);
  // Saved and read, and taken out of the merge node again.
  assert.equal(read.readGraph(JSON.parse(JSON.stringify(start()[1]))).wires.length, 3);
  assert.deepEqual(g.setSources(B(start()), 'm', [b]).wires.map((w) => w.to), ['d', 'e']);
  assert.equal(g.removeTask(B(start()), 'm').wires.length, 0);
  // A source that is gone keeps its wire, in case its request comes back.
  const alone = g.linkGraphs([start()[1]])[0];
  assert.equal(g.updateNode(alone, 'c', { name: 'C' }).wires.length, 3);
  assert.deepEqual(g.needs(alone, 'c'), ['Missing task']);
});

test('loops through one task of a merge node are refused, also from inside a task', () => {
  const d = keyFor('B/d');
  const first = request('A', [t('a', [{ id: 'm', kind: 'merge', sources: [d, keyFor('B/e')] }, t('x')]), t('b')]);
  const second = request('B', [{ id: 'm', kind: 'merge', sources: [keyFor('A/a/x')] }, t('d'), t('e')], [['m', 'd']]);
  const [top] = g.linkGraphs([first, second]);
  assert.match(g.wireProblem(top, `a/m/${d}`, 'a/x'), /loop/);
  assert.equal(g.wireProblem(top, `a/m/${keyFor('B/e')}`, 'a/x'), null);
  const wired = g.addWire(top, `a/m/${keyFor('B/e')}`, 'b');
  assert.deepEqual(g.needs(wired, 'b'), ['e']);
  assert.equal(buildScene(wired, { expanded: true }).wires.filter((w) => w.to.key === 'b').length, 1);
});

test('a copy with new keys keeps the wires from single tasks', () => {
  const own = request('A', [t('a', [t('x')]), t('b', [{ id: 'm', kind: 'merge', sources: [keyFor('A/a/x'), keyFor('Z')] }, t('p')], [[`m/${keyFor('A/a/x')}`, 'p']])]);
  const copy = { ...read.withOwnKeys(own, [own]), id: 'copy' };
  const [, top] = g.linkGraphs([own, copy]);
  const inner = levelOf(top, 'b/m');
  assert.equal(inner.wires.length, 1);
  assert.deepEqual(g.needs(inner, 'p'), ['x']);
});
