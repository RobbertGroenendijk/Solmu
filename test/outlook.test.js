import test from 'node:test';
import assert from 'node:assert/strict';
import { toDay, workDay, workDaysTo } from '../src/lib/dates.js';
import * as g from '../src/lib/graph.js';
import { outlookOf, withoutEstimate } from '../src/lib/outlook.js';
import { dueOf } from '../src/lib/schedule.js';
import { graph, mark, onMain, t } from './helpers.js';

const MONDAY = toDay('2027-01-04');
const task = (id, days) => ({ ...t(id), estimate: days ? days * 8 : null });
const plan = (due, a = 2, b = 1) => graph([task('a', a), task('b', b), { id: 'm', kind: 'milestone', due }], [['a', 'b'], ['b', 'm']]);
const look = (x, from = MONDAY) => { const o = outlookOf(x, 'm', from); return [o.state, o.spare === undefined ? null : o.spare / 8, o.unknown]; };

test('Working days between dates', () => {
  assert.equal(workDaysTo(MONDAY, MONDAY), 1);
  assert.equal(workDaysTo(MONDAY, MONDAY + 6), 5);
  assert.equal(workDaysTo(MONDAY, MONDAY + 7), 6);
  assert.equal(workDaysTo(MONDAY + 5, MONDAY + 6), 0);
  assert.equal(workDaysTo(MONDAY, MONDAY - 3), 0);
  for (let from = MONDAY; from < MONDAY + 7; from += 1) for (let n = 0; n < 12; n += 1) assert.equal(workDaysTo(from, workDay(from, n)), n + 1);
});

test('On time, tight or short', () => {
  assert.deepEqual(look(plan('2027-01-08')), ['fine', 2, 0]);
  assert.deepEqual(look(plan('2027-01-06')), ['tight', 0, 0]);
  assert.deepEqual(look(plan('2027-01-06', 2, 0.5)), ['tight', 0.5, 0]);
  assert.deepEqual(look(plan('2027-01-05')), ['short', -1, 0]);
  assert.equal(outlookOf(plan('2027-01-05'), 'm', MONDAY + 3).has, 0);
  assert.equal(look(mark(mark(plan('2027-01-05'), 'a', 'done'), 'b', 'done'))[0], 'done');
  assert.equal(outlookOf(graph([{ id: 'm', kind: 'milestone', due: '2027-01-05' }]), 'm', MONDAY), null);
});

test('It says the same as the due date', () => {
  for (let day = 4; day < 20; day += 1) {
    const x = plan(`2027-01-${String(day).padStart(2, '0')}`, 3, 4.5);
    assert.equal(outlookOf(x, 'm', MONDAY).state === 'short', dueOf(x, 'm', MONDAY).isLate, day);
  }
});

test('Without estimates or a date', () => {
  assert.deepEqual(look(plan('2027-01-08', 2, 0)), ['fine', 3, 1]);
  assert.deepEqual(look(plan('2027-01-08', 0, 0)), ['unknown', 5, 2]);
  const some = plan('2027-01-08', 2, 0);
  assert.deepEqual(withoutEstimate(some, 'm').map((x) => x.name), ['b']);
  assert.equal(outlookOf(some, 'm', MONDAY).open, 2);
  assert.deepEqual([outlookOf(mark(some, 'a', 'done'), 'm', MONDAY).open, withoutEstimate(mark(some, 'b', 'cut'), 'm').length], [1, 0]);
  assert.deepEqual(look(plan(null)), ['undated', null, 0]);
  assert.equal(look(plan('2027-01-04', 2, 0))[0], 'short'); // It can only get worse.
});

test('Overtime makes room', () => {
  const [board] = onMain([plan('2027-01-05', 2, 0.25)]);
  assert.equal(look(board)[0], 'short');
  const root = { ...g.rootOf(board), overtime: true };
  assert.deepEqual(look(g.boardOf(root, board.context.id)), ['tight', 0.125, 0]);
});
