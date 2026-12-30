import test from 'node:test';
import assert from 'node:assert/strict';
import { asFile, emptyMain, importInto, mainWith } from '../src/lib/board.js';
import * as g from '../src/lib/graph.js';
import { MOST, changesBetween, withComment, withEntry, withHistory, withoutComment } from '../src/lib/history.js';
import { moveTo } from '../src/lib/move.js';
import { readGraph } from '../src/lib/read.js';
import { graph, t } from './helpers.js';

const ANNA = { id: 'u-1', name: 'Anna' };
const at = (minutes) => new Date(Date.parse('2027-01-04T09:00:00Z') + minutes * 60000);
const told = (before, after) => [...changesBetween(before, after)].map(([path, list]) => `${path}: ${list.map((c) => [c.what, c.from, c.to].filter((v) => v !== null).join(' ')).join(', ')}`);
const base = () => mainWith([{ ...graph([t('a'), t('b', [t('c')])], [['a', 'b']]), id: 'one' }, { ...graph([t('d')]), id: 'two' }]);
const edit = (board, path, id, patch) => g.editInside(board, path, (x) => g.updateNode(x, id, patch));

test('What changed on a task, however deep', () => {
  const x = base();
  assert.deepEqual(told(x, x), []);
  assert.deepEqual(told(x, edit(x, ['one', 'b'], 'c', { status: 'done', estimate: 8 })), ['one/b/c: status todo done, estimate 8']);
  assert.deepEqual(told(x, edit(x, ['one'], 'a', { owner: { name: 'Ben', slack: null }, x: 400, description: 'Longer' })), ['one/a: description, owner Ben']);
  assert.deepEqual(told(x, edit(x, ['one'], 'a', { x: 400 })), []);
});

test('Tasks and wires that come and go', () => {
  const x = base();
  assert.deepEqual(told(x, g.editInside(x, ['one'], (v) => g.addWire(g.addTask(v, { ...g.makeTask('New'), id: 'n' }), 'a', 'n'))), ['one/n: created']);
  const wire = g.graphsAlong(x, ['one']).at(-1).wires[0];
  assert.deepEqual(told(x, g.editInside(x, ['one'], (v) => g.removeWire(v, wire.id))), ['one/b: needs a']);
  assert.deepEqual(told(x, g.addWire(x, 'two/d', 'one/b/c')), ['one/b/c: needs d']);
  assert.deepEqual(told(x, g.addWire(x, 'start', 'one')), []);
  assert.deepEqual(told(x, moveTo(x, ['two'], 'd', ['one']).board), ['one/d: moved graph'].map((s) => s.replace('graph', 'R')));
  assert.deepEqual(told(x, g.editInside(x, ['one'], (v) => g.removeTask(v, 'a'))), ['one/b: needs a']);
});

test('It is kept with who and when, and small steps are one change', () => {
  const x = base();
  const one = withHistory(x, edit(x, ['one'], 'a', { name: 'ab' }), ANNA, at(0));
  const two = withHistory(one, edit(one, ['one'], 'a', { name: 'abc' }), ANNA, at(3));
  const three = withHistory(two, edit(two, ['one'], 'a', { name: 'xyz' }), ANNA, at(60));
  const history = (board) => g.graphsAlong(board, ['one']).at(-1).nodes.find((n) => n.id === 'a').history;
  assert.deepEqual(history(two).map((h) => [h.what, h.from, h.to, h.by.name]), [['name', 'a', 'abc', 'Anna']]);
  assert.equal(history(three).length, 2);
  const back = withHistory(two, edit(two, ['one'], 'a', { name: 'a' }), ANNA, at(5));
  assert.deepEqual(history(back), []);
  assert.equal(withHistory(x, x, ANNA), x);
  let many = [];
  for (let i = 0; i < 100; i += 1) many = withEntry(many, { id: `h${i}`, at: at(i * 20).toISOString(), by: ANNA, what: 'estimate', from: i, to: i + 1 });
  assert.equal(many.length, MOST);
});

test('Comments and history are saved, read and exported', () => {
  let x = base();
  x = withHistory(x, edit(x, [], 'one', { priority: 'high' }), ANNA, at(0));
  x = g.updateNode(x, 'one', { ...withComment(g.nodeOf(x, 'one'), ' Looks good ', ANNA, at(1)), spent: 6 });
  assert.deepEqual(readGraph(JSON.parse(JSON.stringify(x))), x);
  const copy = importInto(emptyMain(), JSON.parse(JSON.stringify(asFile(x, 'one')))).graph;
  const task = copy.nodes.find((n) => n.name === 'R');
  assert.deepEqual([task.comments[0].text, task.history[0].what, task.spent], ['Looks good', 'priority', 6]);
  assert.equal(task.inside.nodes.find((n) => n.kind === 'start').comments, undefined);
  assert.equal(withoutComment(task, task.comments[0].id).comments, null);
  const odd = readGraph({ ...x, nodes: x.nodes.map((n) => (n.id === 'one' ? { ...n, comments: [null, { at: 'x' }, { at: at(0), text: 4 }], history: [{ at: at(0), what: 'hack' }] } : n)) });
  assert.deepEqual(['comments', 'history'].map((k) => k in g.nodeOf(odd, 'one')), [false, false]);
});
