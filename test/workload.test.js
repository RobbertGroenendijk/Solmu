import test from 'node:test';
import assert from 'node:assert/strict';
import { toDay } from '../src/lib/dates.js';
import * as g from '../src/lib/graph.js';
import { outlookOf } from '../src/lib/outlook.js';
import { decidedBy, heldUpBy, spanOf, workloadOf } from '../src/lib/schedule.js';
import { comparedIn } from '../src/lib/time.js';
import { graph, levelOf, t } from './helpers.js';

const [ANNA, BEN] = ['Anna', 'Ben'].map((name) => ({ name, slack: null }));
const task = (id, days, owner = null, rest = {}) => ({ ...t(id), estimate: days ? days * 8 : null, owner, ...rest });
const box = (id, tasks, wires, rest = {}) => ({ ...t(id, tasks, wires), ...rest });
const span = (x, path) => { const s = spanOf(levelOf(x, path), path.split('/').at(-1)); return [s.start / 8, s.end / 8]; };
const chain = (x, id) => decidedBy(x, id).map((c) => c.id + (c.isPerson ? '*' : '')).join(' ');

test('One person does one task at a time, others go on', () => {
  const x = graph([task('a', 2, ANNA), task('b', 3, ANNA), task('c', 4, BEN), task('d', 1)]);
  assert.deepEqual([span(x, 'c'), span(x, 'd')], [[0, 4], [0, 1]]);
  assert.deepEqual([span(x, 'b'), span(x, 'a')], [[2, 5], [0, 2]]);
  const off = { ...x, sideBySide: true };
  assert.deepEqual([span(off, 'a'), span(off, 'b')], [[0, 2], [0, 3]]);
});

test('What is started or urgent goes first, and then what holds up the most', () => {
  const both = (one, two) => span(graph([task('a', 1, ANNA, one), task('b', 1, ANNA, two)]), 'b')[0];
  assert.equal(both({}, { priority: 'high' }), 0);
  assert.equal(both({ priority: 'urgent' }, { priority: 'high' }), 1);
  assert.equal(both({ priority: 'urgent' }, { status: 'progress' }), 0);
  const x = graph([task('a', 1, ANNA), task('b', 1, ANNA), task('z', 5, BEN)], [['b', 'z']]);
  assert.deepEqual([span(x, 'b'), span(x, 'a'), span(x, 'z')], [[0, 1], [1, 2], [1, 6]]);
});

test('Nobody waits for something that can only start later', () => {
  const x = graph([task('w', 3), task('late', 1, ANNA, { priority: 'urgent' }), task('now', 2, ANNA)], [['w', 'late']]);
  assert.deepEqual([span(x, 'now'), span(x, 'late')], [[0, 2], [3, 4]]);
  const y = graph([task('w', 1), task('late', 1, ANNA, { priority: 'urgent' }), task('now', 2, ANNA)], [['w', 'late']]);
  assert.deepEqual(span(y, 'late'), [2, 3]); // She finishes what she is on.
  assert.equal(heldUpBy(y, 'late').id, 'now');
  assert.equal(heldUpBy(y, 'now'), null);
});

test('Sub-tasks take over the owner, and the same name is one person', () => {
  const x = graph([box('p', [task('x', 1), task('y', 1)], [], { owner: ANNA }), task('q', 1, { name: 'anna', slack: null })]);
  assert.deepEqual([span(x, 'p/x'), span(x, 'p/y'), span(x, 'q')].map((s) => s[1]).sort(), [1, 2, 3]);
  assert.deepEqual(workloadOf(x).map((w) => [w.owner.name.toLowerCase(), w.count, w.hours / 8, w.end / 8]), [['anna', 3, 3, 3]]);
});

test('The row of tasks that decides a date', () => {
  const x = graph([task('a', 2, ANNA), task('b', 3), task('c', 1), { id: 'm', kind: 'milestone' }], [['a', 'c'], ['b', 'c'], ['c', 'm']]);
  assert.equal(chain(x, 'm'), 'b c');
  const y = graph([task('a', 4, ANNA, { priority: 'high' }), task('b', 3, ANNA), { id: 'm', kind: 'milestone' }], [['b', 'm']]);
  assert.equal(chain(y, 'm'), 'a b*');
  const deep = graph([box('p', [task('x', 1), task('y', 5)], []), box('q', [task('z', 1)], []), { id: 'm', kind: 'milestone' }], [['p', 'q'], ['q', 'm']]);
  assert.equal(chain(deep, 'm'), 'y z');
  assert.equal(chain(graph([t('a', 'done'), { id: 'm', kind: 'milestone' }], [['a', 'm']]), 'm'), '');
});

test('Time that was spent comes off the estimate', () => {
  const MONDAY = toDay('2027-01-04');
  const x = graph([task('a', 3, null, { spent: 8 }), task('b', 1, null, { spent: 10 }), { id: 'm', kind: 'milestone', due: '2027-01-08' }], [['a', 'm'], ['b', 'm']]);
  assert.deepEqual(span(x, 'a'), [0, 2]);
  const o = outlookOf(x, 'm', MONDAY);
  assert.deepEqual([o.takes / 8, o.unknown, o.over], [2, 0, 1]);
});

test('How estimates turned out', () => {
  const x = graph([
    task('a', 2, null, { status: 'done', spent: 24, department: 'audio' }), task('b', 1, null, { status: 'done', spent: 4, department: 'audio' }),
    task('c', 1, null, { spent: 4 }), task('d', 0, null, { status: 'done', spent: 4 }),
    box('p', [task('x', 0, null, { status: 'done', spent: 8 })], [], { estimate: 16, department: 'code' }),
  ]);
  assert.deepEqual(comparedIn(x), [{ department: 'audio', count: 2, estimate: 24, spent: 28 }, { department: 'code', count: 1, estimate: 16, spent: 8 }]);
});

test('Any order gives a complete plan', () => {
  // A cheap generator, so a failure can be repeated.
  let seed = 7;
  const roll = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let round = 0; round < 60; round += 1) {
    const size = 12;
    const tasks = Array.from({ length: size }, (_, i) => task(`t${i}`, roll(4), [null, ANNA, BEN][roll(3)], { priority: ['urgent', null, 'low'][roll(3)] }));
    const wires = Array.from({ length: 10 }, () => { const to = 1 + roll(size - 1); return [`t${roll(to)}`, `t${to}`]; });
    const x = graph(tasks, wires);
    const spans = new Map(tasks.map((k) => [k.id, spanOf(x, k.id)]));
    x.wires.forEach((w) => assert.ok(spans.get(w.from).end <= spans.get(w.to).start + 1e-6));
    for (const who of [ANNA, BEN]) {
      const mine = tasks.filter((k) => k.owner === who && k.estimate).map((k) => spans.get(k.id)).sort((a, b) => a.start - b.start);
      mine.forEach((s, i) => assert.ok(!i || mine[i - 1].end <= s.start + 1e-6));
    }
    const last = [...spans].sort((a, b) => b[1].end - a[1].end)[0];
    const parts = decidedBy(x, last[0]);
    assert.ok(Math.abs(parts.reduce((sum, p) => sum + p.end - p.start, 0) - last[1].end) < 1e-6); // Without gaps
  }
});
