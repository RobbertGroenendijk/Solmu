import test from 'node:test';
import assert from 'node:assert/strict';
import { asFile, mainWith } from '../src/lib/board.js';
import * as g from '../src/lib/graph.js';
import * as read from '../src/lib/read.js';
import * as layout from '../src/lib/layout.js';
import { noticeOf, settle } from '../src/lib/notices.js';
import { downstreamOf, messageFor } from '../src/lib/notify.js';
import { chartsOf, progressOf, scopeOf, tasksAt, withCharts } from '../src/lib/progress.js';
import { buildScene } from '../src/lib/scene.js';
import { keyFor } from '../src/lib/keys.js';
import { flags, graph, levelOf, mark, raw, t, offMain, onMain } from './helpers.js';

const c = (id = 'c', scope = 'before') => ({ id, kind: 'chart', view: 'bar', scope });
const names = (top, id = 'c', scope = undefined) => tasksAt(top, id, scope).map((x) => x.name).sort();
const line = (scope) => graph([t('a', 'done'), t('b'), c('c', scope), t('d'), t('z')], [['a', 'b'], ['b', 'c'], ['c', 'd']]);

test('counts everything before it, or only what is wired in', () => {
  assert.deepEqual(names(line()), ['a', 'b']);
  assert.deepEqual(names(line('wired')), ['b']);
  assert.deepEqual(names(graph([c(), t('a')])), []);
  const deep = graph([t('p'), t('q'), t('r'), t('a', [t('x'), t('y')]), c()], [['p', 'a'], ['q', 'a/y'], ['a/y', 'c']]);
  assert.deepEqual(names(deep), ['p', 'q', 'y']); // Not x, which y does not depend on.
  const whole = graph([t('p'), t('q'), t('a', [t('x'), t('y')]), c()], [['p', 'a'], ['q', 'a/y'], ['a', 'c']]);
  assert.deepEqual(names(whole), ['p', 'q', 'x', 'y']);
  // One visualiser after another, and one inside a task that looks at its own board.
  assert.deepEqual(names(graph([t('a'), c('b', 'wired'), c('c', 'wired')], [['a', 'b'], ['b', 'c']])), ['a']);
  const inner = graph([t('p'), t('a', [t('x'), t('y'), c()], [['x', 'y'], ['y', 'c']])], [['p', 'a']]);
  assert.deepEqual(names(levelOf(inner, 'a/x')), ['x', 'y']);
});

test('counts the source of a merge node', () => {
  const [top] = onMain([
    read.readGraph({ ...raw([{ id: 'm', kind: 'merge', source: keyFor('B') }, c()], [['m', 'c']]), id: 'A' }),
    read.readGraph({ ...raw([t('s', [t('x'), t('y')]), t('z')]), id: 'B' }),
  ]);
  assert.deepEqual(names(top), ['x', 'y', 'z']);
});

test('the numbers leave out what was cut', () => {
  const top = graph([{ ...t('a', 'done'), department: 'code' }, { ...t('b', 'progress'), department: 'design' }, t('d', 'done'), t('x', 'cut'), c('c', 'wired')], ['a', 'b', 'd', 'x'].map((id) => [id, 'c']));
  const p = progressOf(tasksAt(top, 'c'));
  assert.deepEqual([p.done, p.total, p.percent], [2, 3, 66]);
  assert.deepEqual(p.flags.filter((f) => f.count).map((f) => `${f.id} ${f.count}`), ['done 2', 'progress 1', 'cut 1']);
  assert.deepEqual(p.departments.map((d) => `${d.name} ${d.done}/${d.tasks}`), ['Game design 0/1', 'Code 1/1', 'No department 1/2']);
});

test('dependencies pass through it', () => {
  const top = line();
  assert.equal(flags(top, 'c', 'd'), 'todo todo');
  assert.deepEqual(g.needs(top, 'd'), ['b']);
  assert.equal(flags(mark(top, 'b', 'done'), 'c', 'd'), 'done ready');
  const cut = mark(top, 'b', 'cut');
  assert.equal(flags(cut, 'c', 'd'), 'blocked blocked');
  assert.equal(g.cutReason(cut, 'd'), '“b” was cut');
  assert.match(g.wireProblem(top, 'd', 'a'), /loop/);
  assert.equal(g.leafTasks(top).length, 4);
  assert.equal(flags(graph([c(), t('d')], [['c', 'd']]), 'd'), 'ready');
  assert.deepEqual(downstreamOf(top, 'b').map((d) => d.node.name), ['d']);
  assert.match(messageFor(top, 'b'), /b is awaiting\. d still needs b\./);
  const end = graph([t('a', 'done'), c()], [['a', 'c'], ['c', 'done']]);
  assert.equal(flags(end, 'done'), 'done');
  assert.equal(flags(mark(end, 'a', 'cut'), 'done'), 'cut');
});

test('it goes into a wire and comes out again', () => {
  const top = graph([t('a'), t('b')], [['a', 'b']]);
  const chart = { ...g.makeChart(), id: 'c' };
  const put = g.insertOnWire(top, top.wires[0].id, chart);
  const wires = (x) => x.wires.map((w) => `${w.from}>${w.to}`);
  assert.deepEqual(wires(put), ['a>c', 'c>b']);
  assert.deepEqual(wires(g.removeTask(put, 'c')), ['a>b']);
  const x = Object.fromEntries(layout.arrange(put).nodes.map((n) => [n.id, n.x]));
  assert.ok(x.a < x.c && x.c < x.b && x.b < x.done);
  const loose = buildScene(graph([t('a'), c()], [['a', 'c']])).loose.map((l) => `${l.from.key}>${l.to.key}`);
  assert.deepEqual(loose, ['start>a', 'c>done']);
  const again = read.readGraph(JSON.parse(JSON.stringify(put)));
  assert.deepEqual([g.nodeOf(again, 'c').view, g.nodeOf(again, 'c').scope, wires(again).length], ['ring', 'before', 2]);
});

test('a notify node can listen to a visualiser', () => {
  const settled = (list) => { const board = settle(mainWith(list)); return list.map((x) => asFile(board, x.id)); };
  const start = settled([graph([t('a'), t('b'), c(), { id: 'n', kind: 'notify', when: ['done'] }], [['a', 'c'], ['b', 'c'], ['c', 'n']])]);
  const step = (list, id) => settled([offMain(mark(onMain(list)[0], id, 'done'))]);
  const one = step(start, 'a');
  assert.equal(noticeOf(onMain(one)[0], 'n'), null);
  assert.equal(noticeOf(onMain(step(one, 'b'))[0], 'n').changes.length, 1);
});

test('the example shows every kind of node, and each has something to show', async () => {
  const { sampleGraphs } = await import('../src/lib/sample.js');
  const top = g.boardOf(settle(mainWith(sampleGraphs())), 'example-3-nodes');
  assert.deepEqual([...new Set(top.nodes.map((n) => n.kind))].sort(), ['approval', 'chart', 'combine', 'done', 'merge', 'milestone', 'notify', 'split', 'start', 'work']);
  assert.ok(top.nodes.every((n) => n.description));
  assert.equal(noticeOf(top, 'tell').changes.length, 1);
  assert.equal(g.labelOf(top, 'hero'), 'Merge of 2 tasks');
  assert.equal(tasksAt(top, 'half').length, 5);
  assert.equal(flags(top, 'build', 'hero', 'place', 'test', 'done'), 'progress progress todo todo progress');
});

test('any node can show progress on its card', () => {
  const on = (node, scope = 'inside') => ({ ...node, chart: { view: 'bar', scope } });
  const top = graph([
    t('p'), on(t('a', [t('x'), t('y')])), on(t('b')), on(t('e', [t('z')]), 'before'),
    { id: 'n', kind: 'notify', when: ['change'], chart: { view: 'nope', scope: 'wired' } },
  ], [['p', 'a'], ['a', 'b'], ['a', 'e'], ['b', 'n']]);
  assert.deepEqual(names(top, 'a'), ['x', 'y']);
  assert.deepEqual(names(top, 'b'), ['p', 'x', 'y']); // Without sub-tasks there is only what comes before.
  const counted = (id) => chartsOf(g.nodeOf(top, id)).map((c) => names(top, id, scopeOf(g.nodeOf(top, id), c)));
  assert.deepEqual(counted('e'), [['p', 'x', 'y']]);
  assert.deepEqual(counted('n'), [['b']]);
  assert.deepEqual(names(top, 'done'), ['b', 'p', 'x', 'y', 'z']);
  assert.deepEqual(names(top, 'start'), names(top, 'done'));
  assert.deepEqual(names(levelOf(top, 'a/x'), 'done'), ['x', 'y']);
  const again = read.readGraph(JSON.parse(JSON.stringify(top)));
  // They were saved as a single chart before.
  assert.deepEqual(g.nodeOf(again, 'e').charts, [{ view: 'bar', scope: 'before' }]);
  assert.deepEqual(g.nodeOf(again, 'n').charts, [{ view: 'ring', scope: 'wired' }]);
  assert.equal('charts' in g.nodeOf(again, 'p'), false);
});

test('a node can have several charts, and a visualiser keeps at least its own', () => {
  const [ring, bar] = [{ view: 'ring', scope: 'inside' }, { view: 'bar', scope: 'before' }];
  let top = graph([t('p'), t('a', [t('x'), t('y')]), { id: 'v', kind: 'chart', view: 'tiles', scope: 'before' }], [['p', 'a'], ['a', 'v']]);
  top = g.updateNode(top, 'a', withCharts(g.nodeOf(top, 'a'), [ring, bar]));
  top = g.updateNode(top, 'v', withCharts(g.nodeOf(top, 'v'), [bar, { ...bar, scope: 'wired' }]));
  assert.deepEqual(read.readGraph(JSON.parse(JSON.stringify(top))), top);
  assert.deepEqual(chartsOf(g.nodeOf(top, 'a')), [ring, bar]);
  assert.deepEqual(chartsOf(g.nodeOf(top, 'v')), [bar, { ...bar, scope: 'wired' }]);
  assert.deepEqual([names(top, 'v'), names(top, 'v', 'wired')], [['p', 'x', 'y'], ['x', 'y']]);
  assert.deepEqual(chartsOf(g.updateNode(top, 'a', withCharts(g.nodeOf(top, 'a'), [])).nodes.find((n) => n.id === 'a')), []);
  assert.deepEqual(chartsOf({ ...g.nodeOf(top, 'v'), ...withCharts(g.nodeOf(top, 'v'), [ring]) }), [ring]);
});
