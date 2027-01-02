import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import * as p from '../src/lib/payload.js';
import { asFile, importInto, emptyMain } from '../src/lib/board.js';
import { withHistory } from '../src/lib/history.js';
import { readGraph } from '../src/lib/read.js';
import { findTasks } from '../src/lib/search.js';
import { fromRows, toRows } from '../src/lib/team/rows.js';
import { levelOf, onMain, raw, t } from './helpers.js';

const by = { id: 'u-a', name: 'Anna' };
const text = (value) => ({ ...p.makeItem('text', `About ${value}`, value, by), id: `i-${value}` });
const has = (id, content = 'todo', wires = []) => ({ ...t(id, content, wires), key: { big: 'ABC234', a: 'ABC235', x: 'ABC236' }[id], payload: [text(id)] });
const open = (tasks, wires) => onMain([readGraph(raw(tasks, wires))])[0];
const into = (x, path) => p.incomingOf(levelOf(x, path), path.split('/').at(-1)).flatMap((s) => s.items.map((i) => i.value));

test('A task gets the payload of everything before it, the nearest first, and none is replaced', () => {
  const x = open([has('a'), has('b'), t('c'), has('d'), has('e'), has('alone')], [['a', 'b'], ['b', 'c'], ['c', 'd'], ['a', 'd'], ['d', 'e']]);
  assert.deepEqual([into(x, 'a'), into(x, 'b'), into(x, 'c')], [[], ['a'], ['b', 'a']]);
  assert.deepEqual(into(x, 'e'), ['d', 'a', 'b']);
  assert.deepEqual(p.incomingOf(x, 'e').map((s) => s.steps), [1, 2, 3]);
});

test('It comes through other nodes, and out of boards and into them', () => {
  const x = open([
    has('a'), has('big', [has('x'), has('y')], [['x', 'y']]), { id: 'combine', kind: 'combine' }, { id: 'ok', kind: 'approval', approvers: [] },
    t('next', [t('in'), t('last')], [['in', 'last']]), { id: 'merge', kind: 'merge', sources: ['ABC234', 'ABC235'] }, t('after'), { id: 'split', kind: 'split' }, t('part'), has('later'),
  ], [['a', 'combine'], ['big', 'combine'], ['combine', 'ok'], ['ok', 'next'], ['merge/ABC234', 'after'], ['big', 'split'], ['split/ABC236', 'part'], ['next', 'later']]);
  assert.deepEqual(into(x, 'ok').sort(), ['a', 'big', 'x', 'y']);
  assert.deepEqual(into(x, 'next/last').sort(), ['a', 'big', 'x', 'y']);
  assert.deepEqual(into(x, 'after').sort(), ['big', 'x', 'y']);
  assert.deepEqual(into(x, 'part'), ['x']);
  assert.deepEqual(into(x, 'merge').sort(), ['a', 'big', 'x', 'y']);
  assert.deepEqual(into(x, 'big/y'), ['x']); // Not what the task around it makes, because that comes out of this.
  assert.deepEqual(p.fromInside(x, 'big').map((s) => s.name), ['x', 'y']);
});

test('A long chain does not run out of room', () => {
  const ids = Array.from({ length: 4000 }, (_, i) => `n${i}`);
  const x = open(ids.map((id) => ({ ...has(id), key: undefined })), ids.slice(1).map((id, i) => [ids[i], id]));
  assert.equal(p.incomingOf(x, 'n3999').length, 3999);
});

test('What is taken over says where it came from, and the source keeps its own', () => {
  const source = { key: 'KEYa', name: 'a' };
  const item = p.takeOver(text('a'), source, { id: 'u-b', name: 'Ben' });
  assert.deepEqual([item.from, item.by.name, item.value, item.id === 'i-a'], [source, 'Ben', 'a', false]);
  assert.deepEqual(p.takeOver(item, { key: 'KEYz', name: 'z' }, by).from, source);
  // Handing in again under the same name is a newer version, but never of someone else's.
  const mine = p.makeItem('text', 'Result', '1', by);
  const theirs = p.makeItem('text', 'Result', '2', { id: 'u-b', name: 'Ben' });
  assert.deepEqual(p.putIn([mine, theirs], [p.makeItem('text', 'Result', '3', by)]).map((i) => i.value), ['2', '3']);
});

test('It is kept in files and with a team, and only what is safe is read', () => {
  const x = open([has('a')], []);
  const file = JSON.parse(JSON.stringify(asFile(x, 'a')));
  assert.equal(importInto(emptyMain(), file).graph.nodes.find((n) => n.kind === 'work').payload[0].value, 'a');
  const main = x.context.root;
  assert.deepEqual(fromRows(toRows(main)).nodes.find((n) => n.kind === 'work').inside.nodes.find((n) => n.id === 'a').payload, [text('a')].map((i) => ({ ...i, at: g.nodeOf(x, 'a').payload[0].at })));
  const at = '2027-01-01T00:00:00.000Z';
  const bad = [{ id: '1', kind: 'link', value: 'javascript:alert(1)', at }, { id: '2', kind: 'file', value: '../x', at }, { id: '3', kind: 'text', value: '', at }, { id: '4', kind: 'x', value: 'x', at }, null, { id: '5', kind: 'file', value: 'f1', type: 'x y', at }, { id: '5', kind: 'text', value: 'twice', at }];
  assert.deepEqual(p.readPayload({ payload: bad }).payload.map((i) => [i.id, i.type, i.by]), [['5', 'application/octet-stream', null]]);
  assert.deepEqual(p.readPayload({ payload: 'x' }), {});
  assert.equal(p.readPayload({ run: { at, by, links: ['https://x.fi/a%20b'] } }).payload[0].name, 'a b'); // From the first day of the queue.
});

test('It is in the history, and can be searched for', () => {
  const x = open([t('a')], []);
  const main = x.context.root;
  const next = withHistory(main, g.editInside(main, [x.context.id], (v) => g.updateNode(v, 'a', p.withPayload([text('a')]))), by);
  assert.deepEqual(findTasks(next, 'has:payload').map((e) => [e.id, e.node.history.at(-1).to]), [['a', 'About a']]);
});
