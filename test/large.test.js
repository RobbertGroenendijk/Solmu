// What only goes wrong in a large project, or with many things in a row.
import test from 'node:test';
import assert from 'node:assert/strict';
import { importInto, mainWith, readMain } from '../src/lib/board.js';
import * as g from '../src/lib/graph.js';
import { tasksFor } from '../src/lib/approval-tasks.js';
import { arrange } from '../src/lib/layout.js';
import { tasksAt } from '../src/lib/progress.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { decidedBy, spanOf, workloadOf } from '../src/lib/schedule.js';
import { asText } from '../src/lib/storage.js';
import { graph, raw, t } from './helpers.js';

const LONG = 3000;
const main = (x) => readMain({ ...x, id: 'board' }).board;
const names = Array.from({ length: LONG }, (_, i) => `t${i}`);
/** A row of tasks where each waits for the next one in the list, so the first is only known after all others. */
const row = (more = [], wires = []) => raw([...names.map((id) => ({ ...t(id), estimate: 8, forApproval: true })), ...more], [...names.slice(1).map((id, i) => [id, `t${i}`]), ...wires]);

test('Thousands of tasks in a row', () => {
  const x = main(row([{ id: 'm', kind: 'milestone' }, { id: 'a', kind: 'approval' }], [['t0', 'm'], ['m', 'a']]));
  assert.deepEqual([g.flagOf(x, `t${LONG - 1}`), g.flagOf(x, 't0'), g.flagOf(x, 'done')], ['ready', 'todo', 'todo']);
  assert.equal(spanOf(x, 'm').end, LONG * 8);
  assert.equal(decidedBy(x, 'm').length, LONG);
  assert.equal(tasksAt(x, 'm', 'before').length, LONG);
  assert.equal(tasksFor(x, 'a').length, LONG);
  assert.equal(tasksFor(x, 'a')[0].id, `t${LONG - 1}`);
  assert.equal(new Set(arrange(x).nodes.map((n) => n.x)).size, LONG + 4);
  assert.equal(g.flagOf(g.setFlag(x, `t${LONG - 1}`, 'cut'), 't0'), 'blocked');
});

test('Boards in a row, each with tasks in a row', () => {
  const boards = Array.from({ length: 200 }, (_, i) => t(`b${i}`, [t('x'), t('y'), t('z')], [['z', 'y'], ['y', 'x']]));
  const x = main(raw(boards, boards.slice(1).map((b, i) => [b.id, `b${i}`])));
  assert.deepEqual([g.flagOf(x, 'b199'), g.flagOf(x, 'b0'), g.flagOf(x, 'b199/z'), g.flagOf(x, 'b0/x')], ['ready', 'todo', 'ready', 'todo']);
});

test('Many wires at once are held to the same rules as one', () => {
  const x = graph(['a', 'b', 'c'].map((id) => t(id)));
  const pairs = (y) => y.wires.map((w) => `${w.from}>${w.to}`).join(' ');
  const wires = (...list) => list.map((s) => { const [from, to] = s.split('>'); return { from, to }; });
  assert.equal(pairs(g.addWires(x, wires('a>b', 'a>b', 'b>c', 'done>a', 'a>gone', 'c>c'))), 'a>b b>c');
  assert.equal(pairs(g.addWires(x, wires('a>b', 'b>c', 'c>a'))), 'a>b b>c');
  assert.equal(pairs(g.addWires(g.addWires(x, wires('a>b')), wires('b>a', 'a>b', 'b>c'))), 'a>b b>c');
  const file = raw(names.slice(0, 500).map((id) => t(id)), names.slice(1, 500).map((id, i) => [`t${i}`, id]));
  assert.equal(importInto(main(raw([t('there')])), { board: { ...file, id: 'board' } }).graph.wires.length, 499);
});

test('Two tasks never share a key', () => {
  const key = 'ABCDEF';
  const x = raw([{ ...t('a'), key }, { ...t('b', [{ ...t('c'), key }]), key }]);
  const keys = (y) => g.boardsOf(y).flatMap((b) => b.nodes.filter((n) => n.kind === 'work').map((n) => n.key));
  const read = keys(main(x));
  assert.equal(read[0], key);
  assert.equal(new Set(read).size, 3);
  assert.deepEqual(keys(main(x)), read); // Everyone who reads this gets the same ones.
});

test('The plan follows every edit that matters', () => {
  const x = main(raw([{ ...t('a'), estimate: 8 }, { ...t('b'), estimate: 8 }], [['a', 'b']]));
  const end = (y) => spanOf(y, 'b').end;
  assert.equal(end(x), 16);
  assert.equal(end(g.updateNode(x, 'a', { name: 'Other', description: 'Words' })), 16);
  assert.equal(end(g.updateNode(x, 'a', { estimate: 16 })), 24);
  assert.equal(end(g.updateNode(x, 'a', { spent: 4 })), 12);
  assert.equal(end(g.setFlag(x, 'a', 'done')), 8);
  assert.equal(end({ ...x, wires: [] }), 8);
  assert.equal(end({ ...x, overtime: true }), (16 * 40) / 48);
  assert.equal(end(x), 16);
  const owned = ['a', 'b'].reduce((y, id) => g.updateNode(y, id, { owner: { name: 'Anna', slack: null } }), { ...x, wires: [] });
  assert.equal(workloadOf(owned)[0].end, 16);
});

test('Work after something that is done already does not wait for its turn', () => {
  // 'late' only comes free when 'long' is planned, but 'was' is done, so it can start today.
  const anna = { name: 'Anna', slack: null };
  const x = main(raw([{ ...t('long'), estimate: 80, owner: { name: 'Ben', slack: null }, priority: 'low' }, t('was', 'done'), { ...t('late'), estimate: 8, owner: anna }, { ...t('other'), estimate: 8, owner: anna }], [['long', 'was'], ['was', 'late']]));
  assert.equal(spanOf(x, 'other').start, 0);
  assert.equal(spanOf(x, 'late').start, 8);
});

test('Saved without the fields that are empty, a project reads the same', () => {
  const x = readMain(mainWith(sampleGraphs())).board;
  const text = asText({ board: x, path: [] });
  assert.deepEqual(readMain(JSON.parse(text).board).board, x);
  assert.ok(text.length < JSON.stringify({ board: x, path: [] }).length * 0.8);
});
