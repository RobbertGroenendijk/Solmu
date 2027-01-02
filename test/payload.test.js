import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import * as p from '../src/lib/payload.js';
import { asFile, importInto, emptyMain } from '../src/lib/board.js';
import { withHistory } from '../src/lib/history.js';
import { readGraph } from '../src/lib/read.js';
import { findTasks } from '../src/lib/search.js';
import { fromRows, toRows } from '../src/lib/team/rows.js';
import { fromTemplate, makeTemplate } from '../src/lib/templates.js';
import { levelOf, onMain, raw, t } from './helpers.js';

const payload = (name, values) => ({ id: `i-${name}`, name, keys: Object.entries(values).map(([key, value]) => ({ id: `k-${key}`, key, type: 'string', value })) });
/** A task that adds one key with its own id, to a payload called “all”. */
const has = (id, content = 'todo', wires = []) => ({ ...t(id, content, wires), key: { big: 'ABC234', a: 'ABC235', x: 'ABC236' }[id], payload: [payload('all', { [id]: id })] });
const open = (tasks, wires) => onMain([readGraph(raw(tasks, wires))])[0];
const at = (x, path) => p.payloadAt(levelOf(x, path), path.split('/').at(-1));
const keys = (x, path) => at(x, path).flatMap((s) => s.keys.map((k) => k.key));
const plain = (struct) => Object.fromEntries(struct.map((s) => [s.name, Object.fromEntries(s.keys.map((k) => [k.key, k.value]))]));

test('Every task on the way adds its part, under a name', () => {
  const x = open([
    { ...t('a'), payload: [payload('hero', { height: '1.8 m' })] }, { ...t('b'), payload: [payload('hero', { cloak: 'red' }), payload('level', { size: 'large' })] }, t('c'),
  ], [['a', 'b'], ['b', 'c']]);
  assert.deepEqual(plain(at(x, 'a')), {});
  assert.deepEqual(plain(at(x, 'b')), { hero: { height: '1.8 m' } });
  assert.deepEqual(plain(at(x, 'c')), { hero: { height: '1.8 m', cloak: 'red' }, level: { size: 'large' } });
  assert.deepEqual(plain(at(x, 'done')), plain(at(x, 'c')));
});

test('What comes later in the flow counts, also when a wire takes a shortcut', () => {
  const same = (id, v) => ({ ...t(id), payload: [payload('hero', { height: v })] });
  const x = open([same('a', 'old'), same('b', 'new'), t('c'), t('end')], [['a', 'b'], ['b', 'c'], ['c', 'end'], ['a', 'end']]);
  assert.equal(at(x, 'end')[0].keys[0].value, 'new');
  const inside = open([{ ...t('big', [same('y', 'new'), same('x', 'old')], [['x', 'y']]) }, t('end')], [['big', 'end']]);
  for (const path of ['end', 'done', 'big/done']) assert.equal(at(inside, path)[0].keys[0].value, 'new', path);
});

test('The last value of a key counts, and the others stay', () => {
  const x = open(['1', '2', '3'].map((v) => ({ ...t(`n${v}`), payload: [payload('hero', { height: v })] })).concat(t('end')), [['n1', 'n2'], ['n2', 'n3'], ['n3', 'end']]);
  const [key] = at(x, 'end')[0].keys;
  assert.deepEqual([key.value, key.source.name, key.others.map((o) => o.value)], ['3', 'n3', ['2', '1']]);
});

test('A task gets a payload by its name, also when that is gone', () => {
  const x = open([has('a'), { ...t('b'), gets: ['all', 'gone'] }], [['a', 'b']]);
  assert.deepEqual(p.gotten(x, 'b').map((s) => [s.name, s.keys?.map((k) => k.value)]), [['all', ['a']], ['gone', undefined]]);
});

const nested = () => open([
  has('a'), has('big', [has('x'), has('y')], [['x', 'y']]), { id: 'combine', kind: 'combine' }, { id: 'ok', kind: 'approval', approvers: [] },
  t('next', [t('in'), t('last')], [['in', 'last']]), { id: 'merge', kind: 'merge', sources: ['ABC234', 'ABC235'] }, t('after'), { id: 'split', kind: 'split' }, t('part'), has('later'), t('apart'),
], [['a', 'combine'], ['big', 'combine'], ['combine', 'ok'], ['ok', 'next'], ['merge/ABC234', 'after'], ['big', 'split'], ['split/ABC236', 'part'], ['next', 'later']]);

test('It comes through other nodes, and out of boards and into them', () => {
  const x = nested();
  for (const path of ['ok', 'next/last', 'next/start', 'next/done', 'merge']) assert.deepEqual(keys(x, path).sort(), ['a', 'big', 'x', 'y'], path);
  assert.deepEqual(keys(x, 'after').sort(), ['big', 'x', 'y']);
  assert.deepEqual(keys(x, 'part'), ['x']);
  assert.deepEqual(keys(x, 'big/y'), ['x']); // Not what the task around it adds, because that comes out of this.
  assert.deepEqual(keys(x, 'big/done'), ['x', 'y']);
  assert.deepEqual(keys(x, 'done').sort(), ['a', 'big', 'later', 'x', 'y']);
  assert.deepEqual(keys(x, 'start'), []);
});

test('The wires that carry it are the ones where it comes out', () => {
  const x = nested();
  const out = (path) => p.carries(levelOf(x, path), path.split('/').at(-1), 'out');
  const into = (path) => p.carries(levelOf(x, path), path.split('/').at(-1), 'in');
  for (const path of ['a', 'big', 'big/x', 'combine', 'ok', 'next', 'next/in', 'next/start', 'merge', 'after', 'part']) assert.ok(out(path), path);
  for (const path of ['apart', 'start']) assert.ok(!out(path), path);
  for (const path of ['ok', 'next/in', 'big/y', 'done', 'part']) assert.ok(into(path), path);
  for (const path of ['a', 'big/x', 'apart']) assert.ok(!into(path), path);
  assert.ok(p.carries(x, 'split/ABC236', 'out') && p.carries(x, 'merge/ABC235', 'out'));
});

test('A long chain does not run out of room', () => {
  const ids = Array.from({ length: 4000 }, (_, i) => `n${i}`);
  const x = open(ids.map((id) => ({ ...has(id), key: undefined })), ids.slice(1).map((id, i) => [ids[i], id]));
  assert.equal(keys(x, 'n3999').length, 3999);
  assert.ok(p.carries(x, 'n3999', 'in'));
});

test('It is kept in files and with a team, and only what is safe is read', () => {
  const x = open([{ ...has('a'), gets: ['hero'] }], []);
  const alone = importInto(emptyMain(), JSON.parse(JSON.stringify(asFile(x, 'a')))).graph.nodes.find((n) => n.kind === 'work');
  assert.deepEqual([alone.payload, alone.gets], [[payload('all', { a: 'a' })], ['hero']]);
  assert.deepEqual(g.nodeOf(fromRows(toRows(x.context.root)).nodes.find((n) => n.kind === 'work').inside, 'a').payload, alone.payload);
  const template = fromTemplate(makeTemplate(g.nodeOf(x, 'a')));
  assert.deepEqual([template.payload[0].keys[0].key, template.payload[0].keys[0].value, template.gets], ['a', '', ['hero']]);
  const bad = [{ id: '1', name: 5, keys: [] }, { id: '2', name: 'ok', keys: [null, { key: 'n', type: 'number', value: 7 }, { key: 'f', type: 'file', value: { id: '../x' } }, { id: '!', key: 'later', type: 'color', value: '#fff' }] }, 'x'];
  const read = p.readPayload({ payload: bad, gets: ['a', 'a', 4, ' '] });
  assert.deepEqual([read.payload.length, read.payload[0].keys.map(({ id, ...k }) => k), read.gets], [1, [{ key: 'later', type: 'string', value: '#fff' }], ['a']]);
  assert.deepEqual(p.readPayload({ payload: 'x', gets: 'x' }), {});
});

test('What was made on the first day of payloads is still there', () => {
  const list = [{ id: '1', kind: 'text', name: 'Story', value: 'Once' }, { id: '2', kind: 'link', name: 'Board', value: 'https://x.fi' }, { id: '3', kind: 'file', name: 'A.png', value: 'abc', type: 'image/png', size: 9 }, { id: '4', kind: 'file', name: 'Camp', value: 'example-camp' }];
  const { payload: [made] } = p.readPayload({ name: 'Idea', payload: list });
  assert.deepEqual([made.name, made.keys.map((k) => [k.key, k.type, k.value])], ['Idea', [['Story', 'string', 'Once'], ['Board', 'string', 'https://x.fi'], ['A.png', 'file', { id: 'abc', type: 'image/png', size: 9 }]]]);
  assert.deepEqual(p.filesIn([{ payload: [made] }]), ['abc']);
});

test('Giving a key a value again changes it, and a new key goes next to it', () => {
  const made = p.putIn([payload('hero', { height: '1' })], [{ payload: 'hero', key: 'height', value: '2' }, { payload: 'hero', key: 'age', value: '30' }, { payload: 'level', key: 'size', value: 'L' }]);
  assert.deepEqual(plain(p.structOf([{ payload: made }])), { hero: { height: '2', age: '30' }, level: { size: 'L' } });
});

test('It is in the history, and can be searched for', () => {
  const x = open([t('a')], []);
  const next = withHistory(x.context.root, g.editInside(x.context.root, [x.context.id], (v) => g.updateNode(v, 'a', p.withPayload([payload('hero', { height: '1' })]))), { id: 'u-a', name: 'Anna' });
  assert.deepEqual(findTasks(next, 'payload:hero').map((e) => [e.id, e.node.history.at(-1).to]), [['a', 'hero { height }']]);
  assert.equal(findTasks(next, 'payload:height has:payload').length, 1);
});
