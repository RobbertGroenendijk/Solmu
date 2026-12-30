import test from 'node:test';
import assert from 'node:assert/strict';
import { crewOf, readAmount, readCrew, weekOf } from '../src/lib/crew.js';
import { allDepartments, departmentsFor, setDepartments } from '../src/lib/departments.js';
import { decidedBy, heldUpBy, spanOf, workloadOf } from '../src/lib/schedule.js';
import { graph, t } from './helpers.js';

const BEFORE = allDepartments();
const art = (crew) => setDepartments([{ id: 'art', name: 'Art', color: '#a76aea', ...crew }, { id: 'code', name: 'Code', color: '#a76aea', hours: 20, people: [{ id: 'c', name: 'Cleo', hours: 10 }] }]);
test.afterEach(() => setDepartments(BEFORE));
const own = (name) => ({ name, slack: null });
const task = (id, days, owner = null, rest = {}) => ({ ...t(id), estimate: days * 8, owner: owner && own(owner), department: 'art', ...rest });
const span = (x, id) => { const s = spanOf(x, id); return [s.start / 8, s.end / 8]; };
const four = () => graph([task('a', 1), task('b', 1), task('c', 1), task('d', 1)]);
const ends = (x) => x.nodes.filter((n) => n.kind === 'work').map((n) => span(x, n.id)[1]).sort((p, q) => p - q);

test('What can be typed', () => {
  assert.deepEqual(['3', ' 12 ', '1.5', '0', '', 'x', '1000'].map((v) => readAmount('size', v)), [3, 12, undefined, undefined, undefined, undefined, undefined]);
  assert.deepEqual(['37,5', '37.5', '0', '101'].map((v) => readAmount('hours', v)), [37.5, 37.5, undefined, undefined]);
  assert.deepEqual(['0', '80', '-1'].map((v) => readAmount('overtime', v)), [0, 80, undefined]);
  assert.deepEqual(readCrew({ size: 'x', hours: 30, overtime: null, people: [null, { id: 'a', name: 'A', hours: 500, overtime: 0 }, { id: 'a', name: 'B' }, { id: 'a b', name: 'C' }] }), { hours: 30, people: [{ id: 'a', name: 'A', overtime: 0 }] });
  assert.deepEqual(readCrew({}), {});
});

test('Without a number of people, work without an owner can all happen at once', () => {
  art({});
  assert.deepEqual(ends(four()), [1, 1, 1, 1]);
});

test('A department does as many tasks at a time as it has people', () => {
  art({ size: 1 });
  const x = four();
  assert.deepEqual(ends(x), [1, 2, 3, 4]); // The same boards follow when the department changes.
  assert.equal(heldUpBy(x, 'b').id, 'a');
  assert.equal(decidedBy(x, 'd').map((c) => c.id + (c.isPerson ? '*' : '')).join(' '), 'a b* c* d*');
  art({ size: 3 });
  assert.deepEqual(ends(x), [1, 1, 1, 2]);
  art({ size: 9 });
  assert.deepEqual(ends(x), [1, 1, 1, 1]);
});

test('Owners are some of the people in a department', () => {
  art({ size: 2 });
  const x = graph([task('mine', 2, 'Anna'), task('a', 2), task('b', 2)]);
  assert.deepEqual(ends(x), [2, 2, 4]);
  assert.deepEqual(span(x, 'mine'), [0, 2]);
  // Cleo works for code, so she is not one of these two.
  assert.deepEqual(crewOf(allDepartments(), 'art', ['cleo', 'anna']).map((p) => p.who), [null, 'anna']);
  assert.deepEqual(crewOf(allDepartments(), 'art', ['anna', 'ben', 'dan']).map((p) => p.who), ['anna', 'ben']);
  assert.equal(crewOf(allDepartments(), 'code', []), null);
  assert.equal(crewOf(allDepartments(), 'gone', []), null);
});

test('Hours a week, of a department and of a person', () => {
  art({ hours: 20, overtime: 20, people: [{ id: 'a', name: 'Anna ', hours: 80 }, { id: 'b', name: 'Ben', overtime: 0 }] });
  const x = graph([task('any', 1), task('anna', 1, 'anna'), task('ben', 1, 'Ben'), task('dan', 1, 'Dan'), task('cleo', 1, 'Cleo'), task('free', 1, null, { department: null })]);
  const all = (board) => ['any', 'anna', 'ben', 'dan', 'cleo', 'free'].map((id) => span(board, id)[1]);
  assert.deepEqual(all(x), [2, 0.5, 2, 2, 4, 1]);
  assert.deepEqual(all({ ...x, overtime: true }).map((v) => Math.round(v * 100) / 100), [1, 0.4, 2, 1, 2.22, 0.83]);
  assert.deepEqual(workloadOf(x).filter((w) => w.owner?.name === 'Ben').map((w) => [w.hours, w.end]), [[8, 16]]); // Work stays the same.
  assert.equal(weekOf([], 'gone', 'x', true), 48);
});

test('People stay out of the files of one project', () => {
  art({ size: 2, people: [{ id: 'a', name: 'Anna' }] });
  assert.deepEqual(departmentsFor(four()), [{ id: 'art', name: 'Art', color: '#a76aea' }]);
});

test('A limited department still gives a complete plan', () => {
  let seed = 11;
  const roll = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  for (let round = 0; round < 60; round += 1) {
    const size = 1 + roll(3);
    art({ size, hours: [40, 30, 50][roll(3)], people: roll(2) ? [{ id: 'a', name: 'Anna', hours: 20 }] : undefined });
    const tasks = Array.from({ length: 12 }, (_, i) => task(`t${i}`, 1 + roll(4), [null, null, 'Anna', 'Ben'][roll(4)], { priority: ['urgent', null, 'low'][roll(3)] }));
    const x = graph(tasks, Array.from({ length: 8 }, () => { const to = 1 + roll(11); return [`t${roll(to)}`, `t${to}`]; }));
    const spans = tasks.map((k) => ({ ...spanOf(x, k.id), owner: k.owner?.name }));
    x.wires.forEach((w) => assert.ok(spanOf(x, w.from).end <= spanOf(x, w.to).start + 1e-6));
    const at = (moment, who) => spans.filter((s) => (who === undefined || s.owner === who) && s.start <= moment + 1e-6 && s.end > moment + 1e-6).length;
    for (const { start } of spans) {
      assert.ok(at(start, 'Anna') <= 1 && at(start, 'Ben') <= 1);
      assert.ok(at(start) <= Math.max(size, 2) && spans.every((s) => s.end > s.start));
    }
    const last = [...tasks].sort((p, q) => spanOf(x, q.id).end - spanOf(x, p.id).end)[0];
    assert.ok(Math.abs(decidedBy(x, last.id).reduce((sum, p) => sum + p.end - p.start, 0) - spanOf(x, last.id).end) < 1e-6); // Without gaps
  }
});
