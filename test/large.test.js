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

test('A loose merge node before an approval can point at what comes after it', () => {
  const later = 'LATERX';
  const x = main({ ...raw([
    { ...t('first', [{ ...t('in'), forApproval: true }, { id: 'loose', kind: 'merge', sources: [later] }, { id: 'date', kind: 'milestone' }], [['in', 'date']]) },
    { id: 'a', kind: 'approval' }, { ...t('later'), key: later, forApproval: true },
  ], [['first', 'a'], ['a', 'later']]) });
  assert.deepEqual(tasksFor(x, 'a').map((k) => k.id), ['in']);
  assert.deepEqual([g.flagOf(x, 'first'), g.flagOf(x, 'a'), g.flagOf(x, 'later')], ['ready', 'todo', 'todo']);
});

test('A cut sub-task before work that another sub-task of the same task waits for', () => {
  const x = main(raw([t('big', [t('one', 'cut'), t('two')]), t('between')], [['big/one', 'between'], ['between', 'big/two']]));
  assert.deepEqual([g.flagOf(x, 'between'), g.flagOf(x, 'big/two'), g.flagOf(x, 'big')], ['blocked', 'blocked', 'blocked']);
  assert.equal(g.cutReason(x, 'between'), '“one” was cut');
  const all = main(raw([t('big', [t('one', 'cut'), t('two', 'cut')]), t('after')], [['big/one', 'after']]));
  assert.equal(g.cutReason(all, 'after'), '“big” was cut');
});

test('Random projects can always be worked out, whatever is in them', () => {
  let seed = 5;
  const roll = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const keys = [];
  let count = 0;
  const board = (depth) => {
    const nodes = Array.from({ length: 2 + roll(8) }, () => {
      const id = `n${count += 1}`;
      const kind = keys.length ? ['work', 'work', 'work', 'work', 'merge', 'approval', 'milestone', 'split'][roll(8)] : 'work';
      if (kind !== 'work') return { id, kind, name: id, sources: [keys[roll(keys.length)]] };
      const task = { ...t(id), key: Array.from({ length: 6 }, (_, i) => 'ABCDEFGHJK'[Math.floor(count / 10 ** i) % 10]).join(''), status: ['todo', 'todo', 'done', 'cut', 'blocked'][roll(5)], forApproval: !roll(2), estimate: roll(3) * 8 };
      keys.push(task.key);
      return depth && !roll(3) ? { ...task, inside: board(depth - 1) } : task;
    });
    const end = () => { const n = nodes[roll(nodes.length)]; const subs = n.inside?.nodes.filter((s) => s.kind === 'work') || []; return subs.length && roll(2) ? `${n.id}/${subs[roll(subs.length)].id}` : n.id; };
    return raw(nodes, Array.from({ length: nodes.length * 2 }, () => [end(), roll(5) ? end() : 'done']));
  };
  for (let i = 0; i < 400; i += 1) {
    keys.length = 0;
    const x = main(board(2));
    assert.ok(g.leafTasks(x).every((task) => task.flag));
    workloadOf(x);
    g.boardsOf(x).forEach((b) => b.nodes.forEach((n) => { g.needs(b, n.id); g.cutReason(b, n.id); tasksAt(b, n.id); }));
  }
});

test('A wire that comes from a copy of a board gets an id of its own', () => {
  const x = { ...graph([t('a'), t('b'), t('c')], [['a', 'b']]) };
  const next = g.addWire(x, 'b', 'c', { id: x.wires[0].id });
  assert.equal(new Set(next.wires.map((w) => w.id)).size, 2);
});
