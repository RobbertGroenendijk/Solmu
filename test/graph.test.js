import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import * as read from '../src/lib/read.js';
import * as layout from '../src/lib/layout.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { fingerprint } from '../src/lib/storage.js';
import { flags, graph, levelOf, mark, raw, t } from './helpers.js';

test('a task without sub-tasks has its own flag, at any level', () => {
  const top = graph([t('a', 'progress'), t('b', [t('c', [t('d', 'done')])])], [['a', 'b']]);
  assert.equal(flags(top, 'a', 'b/c/d', 'b/c', 'b'), 'progress done done done');
  assert.equal(flags(mark(top, 'a', 'done'), 'a'), 'done');
});

test('a task with sub-tasks follows them', () => {
  const of = (...s) => flags(graph([t('a', s.map((x, i) => t(`s${i}`, x)))]), 'a');
  assert.equal(of('todo', 'todo'), 'ready');
  assert.equal(of('todo', 'done'), 'progress');
  assert.equal(of('progress', 'todo'), 'progress');
  assert.equal(of('done', 'done'), 'done');
  assert.equal(of('done', 'blocked'), 'blocked');
  assert.equal(of('done', 'cut'), 'done');
  assert.equal(of('cut', 'cut'), 'cut');
});

test('awaiting means nothing unfinished in front, on this level or above', () => {
  const top = graph([t('a', 'progress'), t('b', [t('x'), t('y')], [['x', 'y']]), t('c')], [['a', 'b'], ['b', 'c']]);
  assert.equal(flags(top, 'b/x', 'b/y', 'b', 'c'), 'todo todo todo todo');
  assert.deepEqual(g.needs(top, 'b'), ['a']);
  assert.deepEqual(g.needs(levelOf(top, 'b/x'), 'request'), ['a']);
  const after = mark(top, 'a', 'done');
  assert.equal(flags(after, 'b/x', 'b/y', 'b', 'c'), 'ready todo ready todo');
  assert.deepEqual(g.needs(after, 'b/y'), ['x']);
});

test('work wired to the request inside a task waits for what the task needs', () => {
  const top = graph([t('a', 'progress'), t('b', [t('x', [t('z')], [['request', 'z']])], [['request', 'x']])], [['request', 'a'], ['a', 'b']]);
  assert.equal(flags(top, 'b/x/z', 'b/x', 'b', 'done'), 'todo todo todo progress');
  assert.equal(flags(mark(top, 'a', 'done'), 'b/x/z', 'b'), 'ready ready');
  assert.equal(flags(mark(top, 'a', 'cut'), 'b/x/z', 'b'), 'blocked blocked');
});

test('a wire can lead straight to a sub-task', () => {
  const top = graph([t('a', 'progress'), t('b', [t('x'), t('y')])], [['a', 'b/x']]);
  assert.equal(flags(top, 'b/x', 'b/y'), 'todo ready');
  assert.deepEqual(g.needs(levelOf(top, 'b/x'), 'x'), ['a']); // Also known inside, where that wire is not drawn.
  assert.deepEqual(g.sourcesOf(levelOf(top, 'b/x'), 'x').map((s) => [s.name, s.path]), [['a', []]]);
});

test('marking awaiting by hand holds, and can be taken back', () => {
  const top = graph([t('a'), t('b', [t('x')])], [['a', 'b/x']]);
  const early = mark(top, 'b/x', 'ready');
  assert.equal(flags(early, 'b/x', 'b'), 'ready ready');
  assert.equal(flags(mark(early, 'b/x', 'todo'), 'b/x'), 'todo');
  const automatic = mark(mark(top, 'a', 'done'), 'b/x', 'ready');
  assert.equal(flags(mark(automatic, 'a', 'progress'), 'b/x'), 'todo');
});

test('loops are refused, also through several levels', () => {
  const top = graph([t('a', [t('1'), t('2')]), t('b', [t('1')])], [['a/1', 'b/1']]);
  assert.equal(g.wireProblem(top, 'b/1', 'a/2'), null); // Back and forth between tasks is fine.
  assert.match(g.wireProblem(top, 'b', 'a'), /loop/);
  assert.match(g.wireProblem(top, 'b/1', 'a/1'), /loop/);
  assert.match(g.wireProblem(top, 'a', 'a/1'), /loop/);
  assert.match(g.wireProblem(top, 'a', 'a'), /loop/);
  const braided = g.addWire(top, 'b/1', 'a/2');
  const inside = levelOf(braided, 'a/1');
  assert.equal(g.wireProblem(inside, '1', '2'), null);
  assert.match(g.wireProblem(inside, '2', '1'), /loop/); // Only a loop because of b, outside.
  assert.equal(flags(mark(braided, 'a/1', 'done'), 'b/1', 'a/2'), 'ready todo');
  assert.ok(layout.arrange(braided).nodes.length === 4);
});

test('a wire between sub-tasks of one task ends up inside that task', () => {
  const top = g.addWire(graph([t('a', [t('1'), t('2')])]), 'a/1', 'a/2');
  assert.equal(top.wires.length, 0);
  assert.equal(flags(top, 'a/1', 'a/2'), 'ready todo');
  assert.match(g.wireProblem(top, 'a/1', 'a/2'), /already connected/);
});

test('request is first and done is last', () => {
  const top = graph([t('a')]);
  assert.ok(g.wireProblem(top, 'a', 'request'));
  assert.ok(g.wireProblem(top, 'done', 'a'));
});

test('removing a task removes its wires, also those one level up', () => {
  const top = graph([t('a', [t('1'), t('2')]), t('b')], [['a/1', 'b'], ['a', 'b'], ['b', 'done']]);
  assert.equal(g.removeTask(top, 'a').wires.length, 1);
  assert.equal(g.removeTask(top, 'request'), top);
  const less = g.editInside(top, ['a'], (x) => g.removeTask(x, '1'));
  assert.deepEqual(less.wires.map((w) => w.from), ['a', 'b']);
});

test('a task and the request inside it are the same thing', () => {
  const top = g.editInside(graph([t('a', [t('x')])]), ['a'], (x) => g.updateNode(x, 'request', { name: 'New', department: 'code', owner: { name: 'Anna', slack: null } }));
  assert.equal(g.labelOf(top, 'a'), 'New');
  assert.equal(g.titleOf(levelOf(top, 'a/x')), 'New');
  assert.equal(g.ownerOf(top, 'a/x').name, 'Anna');
  assert.equal(g.departmentIdOf(top, 'a/x'), 'code');
  assert.equal(g.find(top, 'a/x').department, null);
});

test('any task can get sub-tasks, and nothing about its place is saved', () => {
  let top = g.addSubTask(graph([t('a', 'done')]), 'a', { ...g.makeTask('x'), id: 'x' });
  assert.equal(flags(top, 'a'), 'ready');
  top = g.editInside(top, ['a'], (i) => g.addSubTask(i, 'x', { ...g.makeTask('deep'), id: 'deep', status: 'progress' }));
  assert.equal(flags(top, 'a/x/deep', 'a'), 'progress progress');
  assert.deepEqual(g.leafTasks(top).map((l) => [...l.path, l.task.id].join('/')), ['a/x/deep']);
  assert.ok(!JSON.stringify(top).includes('context'));
  assert.equal(flags(read.readGraph(JSON.parse(JSON.stringify(top))), 'a/x/deep'), 'progress');
  assert.equal(g.editInside(top, ['a', 'x'], (x) => x), top);
  assert.equal(g.editInside(top, ['gone'], () => assert.fail()), top);
  assert.equal(flags(g.editInside(g.editInside(top, ['a'], (i) => g.removeTask(i, 'x')), [], (x) => x), 'a'), 'done'); // Back to its own status.
});

test('sub-tasks can change places in the list', () => {
  const names = (x) => g.subTasks(g.find(x, 'a')).map((n) => n.id).join('');
  const top = graph([t('a', [t('1'), t('2'), t('3')])]);
  assert.equal(names(g.editInside(top, ['a'], (x) => g.moveTask(x, '3', -1))), '132');
  assert.equal(g.editInside(top, ['a'], (x) => g.moveTask(x, '1', -1)), top);
});

test('sequential tasks go side by side, parallel tasks are stacked', () => {
  const wires = [['request', 'a'], ['a', 'b'], ['a', 'c'], ['b', 'e'], ['c', 'e'], ['e', 'done']];
  const placed = layout.arrange(graph(['a', 'b', 'c', 'e', 'loose'].map((id) => t(id)), wires), { b: { h: 300 }, c: { h: 80 } });
  const at = (id) => placed.nodes.find((n) => n.id === id);
  for (const [from, to] of wires) assert.ok(at(from).x < at(to).x, `${from} before ${to}`);
  assert.equal(at('b').x, at('c').x);
  assert.ok(at('b').y + 300 < at('c').y || at('c').y + 80 < at('b').y);
  assert.equal(at('loose').x, at('a').x);
});

test('the examples are sound', () => {
  for (const s of sampleGraphs()) {
    const count = (x) => x.wires.length + x.nodes.reduce((n, y) => n + (y.inside ? count(y.inside) : 0), 0);
    assert.ok(count(s) >= 13, `${count(s)} wires`);
    const x = (key) => layout.arrange(s).nodes.find((n) => n.id === g.splitKey(key).card).x;
    for (const w of s.wires) assert.ok(x(w.from) < x(w.to));
  }
  assert.equal(flags(sampleGraphs()[0], 'concept/sheet', 'portrait', 'anim'), 'progress todo ready');
});

test('requests from when nodes held tasks are converted', () => {
  const task = (id, status, more) => ({ id, name: id, status, description: `about ${id}`, jira: null, owner: null, ...more });
  const old = {
    id: 'old', auto: false,
    nodes: [
      { id: 'r', kind: 'request', name: 'Old', tasks: [] },
      { id: 'a', kind: 'work', name: 'a', department: 'code', x: 5, y: 6, owner: { name: 'Anna', slack: null }, cut: false, tasks: [task('1', 'done'), task('2', 'todo')] },
      { id: 'b', kind: 'work', name: 'b', cut: true, tasks: [task('1', 'progress')] },
      { id: 'c', kind: 'work', name: 'c', tasks: [task('1', 'todo', {
        network: { id: 'n', auto: true, nodes: [{ id: 'request', kind: 'request', tasks: [] }, { id: 'x', kind: 'work', name: 'x', tasks: [task('deep', 'progress')] }, { id: 'done', kind: 'done', tasks: [] }], wires: [{ from: 'request', to: 'x' }] },
      })] },
      { id: 'd', kind: 'done', name: 'Done', tasks: [] },
    ],
    wires: [{ from: 'r', to: 'a' }, { from: 'a/1', to: 'a/2' }, { from: 'a/2', to: 'c/1' }, { from: 'c', to: 'd' }],
  };
  const top = read.readGraph(old);
  assert.equal(flags(top, 'a/1', 'a/2', 'a'), 'done ready progress');
  assert.equal(flags(top, 'b', 'b/1'), 'cut cut');
  assert.equal(flags(mark(top, 'b', 'todo'), 'b/1'), 'progress');
  assert.equal(flags(top, 'c/1/x/deep', 'c'), 'progress progress');
  assert.deepEqual(top.wires.map((w) => `${w.from}>${w.to}`), ['r>a', 'a/2>c/1', 'c>d']);
  assert.equal(g.subTasks(g.find(top, 'a'))[0].description, 'about 1');
  assert.deepEqual([g.find(top, 'a').x, top.auto, g.ownerOf(top, 'a/1').name], [5, false, 'Anna']);
  assert.equal(fingerprint(read.readGraph(JSON.parse(JSON.stringify(top)))), fingerprint(top));
});

test('files that are not requests are refused', () => {
  assert.throws(() => read.readGraph({}));
  assert.throws(() => read.readGraph({ ...raw([]), nodes: [] }));
});

test('columns line up at the top, center or bottom, also inside', () => {
  const top = graph([t('a', [t('x')]), t('b'), t('c')], [['a', 'b'], ['a', 'c']]);
  const sizes = { request: { h: 50 }, a: { h: 130 }, b: { h: 90 }, c: { h: 210 }, done: { h: 70 } };
  const edges = (align, snap) => {
    const placed = layout.arrange({ ...top, align }, sizes, snap ? layout.GRID : 0).nodes;
    const columns = Map.groupBy(placed, (n) => n.x);
    return [...columns.values()].map((c) => [Math.min(...c.map((n) => n.y)), Math.max(...c.map((n) => n.y + sizes[n.id].h))]);
  };
  assert.ok(edges('top').every(([y]) => y === 0));
  assert.ok(edges('bottom').every(([, y]) => y === 0));
  assert.ok(edges('bottom', true).every(([, y]) => y === 0));
  assert.ok(edges('center').every(([a, b]) => Math.abs(a + b) <= 1));
  assert.ok(edges('top', true).flatMap(([y]) => y).every((y) => y % layout.GRID === 0));
  assert.equal(layout.alignOf(levelOf({ ...top, align: 'top' }, 'a/x')), 'top');
  assert.equal(read.readGraph({ ...top, align: 'bottom' }).align, 'bottom');
  assert.equal(read.readGraph({ ...top, align: 'sideways' }).align, null);
});

test('snapping keeps cards on the grid and apart', () => {
  const heights = Object.fromEntries(['a', 'b', 'c', 'd'].map((id, i) => [id, { h: 101 + i * 37 }]));
  const placed = layout.arrange(graph(['a', 'b', 'c', 'd'].map((id) => t(id))), heights, layout.GRID).nodes;
  assert.ok(placed.every((n) => n.x % layout.GRID === 0 && n.y % layout.GRID === 0));
  const column = placed.filter((n) => n.kind === 'work').sort((a, b) => a.y - b.y);
  for (let i = 1; i < column.length; i += 1) assert.ok(column[i].y - column[i - 1].y - heights[column[i - 1].id].h >= 24);
  assert.deepEqual(layout.snapAll({ nodes: [{ x: 31, y: -9 }] }).nodes[0], { x: 40, y: 0 });
});

test('a sub-task added to a network that is laid out by hand gets a free spot', () => {
  const g1 = graph([t('a')]);
  const manual = { ...g1, auto: false, nodes: g1.nodes.map((n, i) => ({ ...n, x: i * 300, y: i * 50 })) };
  const added = g.addBelow(manual, g.makeTask('New')).nodes.at(-1);
  assert.ok(manual.nodes.every((n) => added.y >= n.y + 160));
});

test('new sub-tasks are in parallel, or in sequence when asked', () => {
  const add = (x, id) => g.addBelow(x, { ...g.makeTask(id), id });
  const parallel = add(add(g.emptyGraph(), 'a'), 'b');
  assert.equal(parallel.wires.length, 0);
  const [a, b] = ['a', 'b'].map((id) => layout.arrange(parallel).nodes.find((n) => n.id === id));
  assert.ok(a.x === b.x && a.y !== b.y);
  const step = (x, id) => g.afterPrevious(add(x, id), id);
  const sequence = step(step(step(g.emptyGraph(), 'a'), 'b'), 'c');
  assert.deepEqual(sequence.wires.map((w) => `${w.from}>${w.to}`), ['a>b', 'b>c']);
});

test('a task lists the departments of everything inside it', () => {
  const of = (id, department, rest = {}) => ({ ...t(id), department, ...rest });
  const top = graph([
    { ...t('a', [of('x', null), of('y', 'code'), of('z', 'vfx', { status: 'cut' }), { ...t('deep', [of('p', 'audio'), of('q', 'code')]) }]), department: 'design' },
    t('b', [of('r', 'ui')]),
    t('c'),
  ]);
  assert.deepEqual(['a', 'a/x', 'a/deep', 'b', 'c'].map((k) => g.departmentIdsOf(top, k)),
    [['design', 'code', 'audio'], ['design'], ['design', 'audio', 'code'], ['ui'], []]);
});
