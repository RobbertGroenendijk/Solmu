import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/apps/concepts/items.js';
import { linesOf } from '../src/apps/concepts/pictures.js';
import { APPS } from '../src/apps/list.js';

const image = (id, x, y, w = 100, h = 50) => ({ ...c.makeImage('src', id, { x, y, w, h }), id });
const stroke = (id, points, more = {}) => ({ ...c.makeStroke(points, '#ff5247', 4), id, ...more });
const ids = (...list) => new Set(list);
const order = (items) => items.map((i) => i.id).join('');
const find = (items, id) => items.find((i) => i.id === id);

test('Every app has a place in the menu', () => {
  assert.equal(new Set(APPS.map((a) => a.id)).size, APPS.length);
  assert.ok(APPS.every((a) => a.name && a.icon && a.hint));
});

test('What is drawn on an image goes along with it', () => {
  const [a, b] = [image('a', 0, 0), image('b', 200, 0)];
  let items = c.addOn([a, b], stroke('s', [10, 10, 60, 40]), { x: 10, y: 10 });
  assert.equal(find(items, 's').on, 'a');
  assert.equal(order(c.inOrder(items)), 'asb'); // Right above its image, and under the next.
  items = c.moved(items, ids('a'), 5, 7);
  assert.deepEqual(find(items, 's').points, [15, 17, 65, 47]);
  const large = c.resized(items, 'a', 200);
  assert.deepEqual([find(large, 'a').h, find(large, 's').width, find(large, 's').points], [100, 8, [25, 27, 125, 87]]);
  assert.equal(order(c.removed(items, ids('a'))), 'b');
  // Moved by itself, it belongs to where it lands.
  assert.equal(find(c.moved(items, ids('s'), 190, 0), 's').on, 'b');
  assert.ok(!('on' in find(c.moved(items, ids('s'), 0, 500), 's')));
  // Moved together it stays.
  assert.equal(find(c.moved(items, ids('a', 's'), 500, 0), 's').on, 'a');
  const twice = c.copied(items, ids('a'));
  assert.equal(twice.items.length, 5);
  assert.equal(twice.items.at(-1).on, [...twice.ids][0]);
});

test('Lines are thinned without losing their shape, and can be erased', () => {
  const wave = Array.from({ length: 400 }, (_, i) => [i, Math.sin(i / 30) * 40]).flat();
  const s = c.makeStroke(wave, '#ffffff', 4);
  assert.ok(s.points.length < 200 && s.points.length > 20);
  assert.ok(c.isTouched(s, { x: 47, y: -100 }, { x: 47, y: 100 }, 2)); // Right across, between two points.
  assert.ok(!c.isTouched(s, { x: 47, y: -100 }, { x: 47, y: -60 }, 2));
  assert.equal(c.lineOf([5, 5]), 'M5,5l0.01 0'); // A dot.
  assert.deepEqual(c.boundsOf([0, 0, 10, 20], 4), { x: -2, y: -2, w: 14, h: 24 });
});

test('Two tabs, and undo, only change what they changed', () => {
  const base = [image('a', 0, 0), image('b', 200, 0), image('d', 400, 0)];
  const mine = c.moved([...base.slice(0, 2), image('n', 9, 9)], ids('a'), 5, 0); // Moved a, removed d, added n.
  const theirs = c.moved([...base, image('t', 1, 1)], ids('b'), 0, 5);
  const both = c.merged(base, mine, theirs);
  assert.equal(order(both), 'abnt');
  assert.deepEqual([find(both, 'a').x, find(both, 'b').y], [5, 5]);
  // Undo turns my change around, and leaves theirs.
  const undone = c.merged(mine, base, both);
  assert.equal(order(undone), 'abdt');
  assert.deepEqual([find(undone, 'a').x, find(undone, 'b').y], [0, 5]);
  assert.equal(order(c.merged(base, c.toFront(base, ids('a')), theirs)), 'bdat');
  assert.equal(order(c.merged(base, c.toBack(base, ids('d')), base)), 'dab');
});

test('Files are not trusted', () => {
  const good = [image('a', 0, 0), stroke('s', [1, 1, 2, 2], { on: 'a' }), { ...c.makeText({ x: 0, y: 0, w: 9, h: 9 }, { size: 20, color: '#ffffff', fill: null }), text: 'Hi' }];
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(good))), good);
  const bad = [null, 'x', { ...good[0], id: '<b>' }, { ...good[0], id: 'z', src: '../x' }, { ...good[0], id: 'y', w: '1' }, { ...good[1], id: 'p', points: [1, 2, 3] }, { ...good[1], id: 'q', points: [1, null] }, { ...good[0], id: 'k', kind: 'script' }, good[0], good[0]];
  assert.deepEqual(c.readItems(bad).map((i) => i.id), ['a']);
  const odd = c.readItems([{ ...good[1], on: 'gone', color: 'red;x', width: -1 }])[0];
  assert.deepEqual([odd.on, odd.color, odd.width], [undefined, '#ffffff', 7]);
  for (const v of [undefined, null, {}, 'x']) assert.deepEqual(c.readItems(v), []);
});

test('Text breaks into lines as it does on screen', () => {
  const measure = (s) => s.length;
  assert.deepEqual(linesOf('one two three\n\nfour', 8, measure).map((l) => l.trimEnd()), ['one two', 'three', '', 'four']);
  assert.deepEqual(linesOf('abcdefghij kl', 4, measure).map((l) => l.trimEnd()), ['abcd', 'efgh', 'ij', 'kl']);
});
