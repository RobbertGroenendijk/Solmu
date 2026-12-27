import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import { flags, graph, levelOf, mark, t } from './helpers.js';

// a/1 > b/1, b > c > done. a/2 and b/2 are on their own.
const two = () => [t('1'), t('2')];
const build = (extra = []) => graph([t('a', two()), t('b', two()), t('c', two())], [['request', 'a'], ['a/1', 'b/1'], ['b', 'c'], ['c', 'done'], ...extra]);

test('everything downstream of something cut is blocked, the rest is not', () => {
  const top = mark(mark(build(), 'c/1', 'progress'), 'a/1', 'cut');
  assert.equal(flags(top, 'a/1', 'a/2', 'a'), 'cut ready ready');
  assert.equal(flags(top, 'b/1', 'b/2', 'b'), 'blocked ready blocked');
  assert.equal(flags(top, 'c/1', 'c/2', 'c', 'done'), 'blocked blocked blocked blocked');
  assert.equal(g.cutReason(top, 'c/1'), '“1” was cut');
  assert.deepEqual(g.needs(top, 'b/1'), []);
  assert.equal(g.comesAfterCut(top, 'c/1'), true);
});

test('bringing it back or removing the wire restores what was there', () => {
  const start = mark(build(), 'b/1', 'progress');
  const cut = mark(start, 'a/1', 'cut');
  const all = ['a/1', 'b/1', 'b', 'c/1', 'done'];
  assert.equal(flags(mark(cut, 'a/1', 'ready'), ...all), flags(start, ...all));
  assert.equal(flags(g.removeWire(cut, cut.wires.find((w) => w.from === 'a/1').id), 'b/1', 'c/1'), 'progress todo');
});

test('finished work stays done and does not pass a cut on', () => {
  const top = mark(mark(mark(build(), 'a/1', 'cut'), 'b/1', 'done'), 'b/2', 'done');
  assert.equal(flags(top, 'b/1', 'b', 'c/1'), 'done done ready');
});

test('cutting a task cuts what is inside it, and keeps those statuses', () => {
  const start = mark(build([['a', 'done']]), 'a/2', 'progress');
  const top = mark(start, 'a', 'cut');
  assert.equal(flags(top, 'a', 'a/1', 'a/2', 'b/1', 'b/2', 'done'), 'cut cut cut blocked ready blocked');
  assert.equal(g.cutReason(top, 'c/1'), '“a” was cut');
  assert.equal(flags(mark(top, 'a', 'todo'), 'a/2', 'b/1'), 'progress todo');
});

test('a cut inside reaches what comes after the task', () => {
  const top = graph([t('a', [t('x'), t('y')], [['x', 'y']]), t('b')], [['a', 'b']]);
  const cut = mark(top, 'a/x', 'cut');
  assert.equal(flags(cut, 'a/y', 'a', 'b'), 'blocked blocked blocked');
  assert.equal(g.cutReason(cut, 'b'), '“x” was cut');
  // Wired to the end inside, it cannot simply drop out.
  const last = mark(graph([t('a', [t('x'), t('y', 'done')], [['x', 'done']]), t('b')], [['a', 'b']]), 'a/x', 'cut');
  assert.equal(flags(last, 'a', 'b'), 'blocked blocked');
  assert.equal(g.cutReason(last, 'b'), '“x” was cut');
});

test('a cut outside blocks unfinished work inside', () => {
  const top = mark(graph([t('a'), t('b', [t('x', 'done'), t('y', [t('z', 'progress')])])], [['a', 'b']]), 'a', 'cut');
  assert.equal(flags(top, 'b/x', 'b/y/z', 'b/y', 'b'), 'done blocked blocked blocked');
  assert.equal(g.cutReason(levelOf(top, 'b/y/z'), 'z'), '“a” was cut');
});

test('blocked by hand does not block what comes after', () => {
  const top = mark(build(), 'a/1', 'blocked');
  assert.equal(flags(top, 'b/1', 'c/1'), 'todo todo');
  assert.equal(g.cutReason(top, 'a/1'), null);
});

test('a long braided request is worked out quickly', () => {
  const ids = [...Array(60)].map((_, i) => `n${i}`);
  const wires = ids.slice(1).flatMap((id, i) => ['1', '2'].flatMap((x) => ['1', '2'].map((y) => [`${ids[i]}/${x}`, `${id}/${y}`])));
  const top = graph(ids.map((id) => t(id, two())), wires);
  const before = Date.now();
  const cut = mark(top, 'n0/1', 'cut');
  assert.equal(flags(cut, 'n59/2', 'done'), 'blocked blocked');
  assert.equal(g.leafTasks(cut).length, 120);
  assert.ok(Date.now() - before < 800, `${Date.now() - before} ms`);
});
