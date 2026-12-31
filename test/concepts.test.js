import test from 'node:test';
import assert from 'node:assert/strict';
import { connectedTo, cornerOf, insideOf, partsOf, titleOf } from '../src/apps/concepts/cards.js';
import * as c from '../src/apps/concepts/items.js';
import { linesOf } from '../src/apps/concepts/pictures.js';
import { GREY, pinsOf, wireProblem, wiresOf } from '../src/apps/concepts/wires.js';
import { APPS } from '../src/apps/list.js';

const RED = '#ff5247';
const image = (id, x, y, w = 400, h = 300) => ({ ...c.makeImage('src', id, { x, y, w, h }), id });
const text = (id, x, y, more) => ({ ...c.makeText({ x, y, w: 200, h: 40 }, { size: 16, color: '#ffffff', fill: null }), id, text: 'Hi', ...more });
const circle = (x, y, r, to = 2 * Math.PI) => Array.from({ length: 41 }, (_, i) => { const a = (to * i) / 40; return [x + r * Math.cos(a), y + r * Math.sin(a)]; }).flat();
const part = (id, on, points = circle(on.x + 100, on.y + 100, 30)) => ({ ...c.makePart(points, on, RED, 2), id });
const wire = (id, from, to, more) => ({ ...c.makeWire({ id: from }, { id: to }), id, ...more });
const ids = (...list) => new Set(list);
const order = (items) => items.map((i) => i.id).join('');
const find = (items, id) => items.find((i) => i.id === id);

test('Every app has a place in the menu', () => {
  assert.equal(new Set(APPS.map((a) => a.id)).size, APPS.length);
  assert.ok(APPS.every((a) => a.name && a.icon && a.hint));
});

test('What is marked on a picture goes along with it', () => {
  const [a, b] = [image('a', 0, 0), image('b', 600, 0)];
  let items = [a, b, part('p', a), wire('w', 'p', 'b')];
  const before = find(items, 'p');
  items = c.moved(items, ids('a'), 5, 7);
  assert.deepEqual([find(items, 'p').x, find(items, 'p').y], [before.x + 5, before.y + 7]);
  const large = c.resized(items, 'a', 800);
  assert.deepEqual([find(large, 'a').h, find(large, 'p').width], [600, 4]);
  assert.ok(Math.abs(find(large, 'p').w - before.w * 2) < 0.2);
  // By itself it stays on its picture.
  const moved = find(c.moved(items, ids('p'), 5000, 0), 'p');
  assert.ok(Math.abs(moved.x + moved.w - 405) < 0.2 && moved.on === 'a');
  // Wires go with what they were connected to, and are copied when both ends are.
  assert.equal(order(c.removed(items, ids('a'))), 'b');
  assert.equal(order(c.removed(items, ids('b'))), 'ap');
  const twice = c.copied(items, ids('a', 'b')).items.slice(4);
  const copy = twice.find((i) => i.kind === 'wire');
  assert.ok(twice.length === 4 && twice.some((i) => i.id === copy.from) && twice.some((i) => i.id === copy.to));
  assert.equal(c.copied(items, ids('a')).items.length, 6);
});

test('A line that is drawn by hand closes by itself', () => {
  const a = image('a', 0, 0);
  const open = part('p', a, circle(200, 100, 40, 5)); // Not finished.
  assert.deepEqual(open.points.slice(0, 2), open.points.slice(-2));
  assert.match(c.pathOf(open), /^M.*Z$/);
  const over = part('q', a, [...circle(200, 100, 40), 260, 160, 300, 200]); // Going past the beginning leaves no tail.
  assert.ok(over.x + over.w < 250 && over.y + over.h < 150);
  assert.equal(c.makePart([5, 5, 6, 5, 6, 6], a, RED, 4), null);
  const edge = part('e', a, circle(390, 290, 40));
  assert.ok(edge.x + edge.w <= 402 && edge.y + edge.h <= 302);
  const wave = Array.from({ length: 400 }, (_, i) => [i, Math.sin(i / 30) * 40]).flat();
  assert.ok(c.thinned(wave, 0.5).length < 200);
});

test('Marked parts can be shapes, and change afterwards', () => {
  const a = image('a', 100, 100);
  assert.deepEqual(c.rectBetween({ x: 300, y: 300 }, { x: 900, y: 200 }, a), { x: 300, y: 200, w: 200, h: 100 }); // Any corner first, and not off the picture.
  assert.deepEqual(c.rectBetween({ x: 200, y: 200 }, { x: 260, y: 210 }, a, true), { x: 200, y: 200, w: 60, h: 60 });
  const rect = { ...c.makeShape('rect', { x: 200, y: 200, w: 100, h: 50 }, a, RED, 4), id: 'p' };
  assert.equal(c.pathOf(rect), 'M200 200L300 200L300 250L200 250Z');
  assert.equal(c.makeShape('rect', { x: 200, y: 200, w: 3, h: 2 }, a, RED, 4), null);
  const round = c.shapedAs(rect, 'ellipse');
  assert.deepEqual([round.x, round.y, round.w, round.h, round.shape], [rect.x, rect.y, rect.w, rect.h, 'ellipse']);
  const thick = c.withWidth(rect, 10);
  assert.deepEqual([thick.width, thick.x, thick.w], [10, 195, 110]);
  assert.deepEqual(find(c.resized([a, rect], 'p', 204, 104), 'p').points.slice(0, 6), [200, 200, 400, 200, 400, 300]);
  assert.deepEqual(find(c.resized([a, rect], 'p', 5000, 5000), 'p').points.slice(2, 6), [500, 200, 500, 400]);
});

test('A node has four pins, and a marked part has one behind its row', () => {
  const [a, t] = [image('a', 0, 0), text('t', 1000, 44)];
  const p = part('p', a);
  const items = [a, p, t];
  const known = new Map(items.map((i) => [i.id, i]));
  const sizes = { a: { w: 600, h: 400, head: 22, rows: { p: 90 } }, t: { w: 200, h: 80, head: 22, rows: {} } };
  const { x, y } = cornerOf(a);
  assert.deepEqual(insideOf('image', { x, y }), { x: 0, y: 0 });
  assert.deepEqual(pinsOf(a, known, sizes).map((pin) => [pin.side, pin.x - x, pin.y - y]), [['top', 300, 0], ['right', 600, 22], ['bottom', 300, 400], ['left', 0, 22]]);
  assert.deepEqual(pinsOf(p, known, sizes).map((pin) => [pin.side, pin.x - x, pin.y - y]), [[undefined, 600, 90]]);
  assert.deepEqual(pinsOf(a, known, {}), []); // Before it was drawn.

  // Without pins of its own a wire takes those that face each other.
  const line = (...more) => wiresOf([...items, wire('w', ...more)], sizes)[0];
  assert.deepEqual([line('a', 't').a.side, line('a', 't').b.side], ['right', 'left']);
  assert.deepEqual([line('p', 't').a.y - y, line('p', 't').b.side], [90, 'left']);
  assert.deepEqual([line('a', 't', { fromSide: 'top', toSide: 'bottom' }).a.side, line('a', 't', { fromSide: 'top', toSide: 'bottom' }).b.side], ['top', 'bottom']);
  const below = wiresOf([a, p, { ...t, x: 200, y: 900 }, wire('w', 'a', 't')], sizes)[0];
  assert.deepEqual([below.a.side, below.b.side], ['bottom', 'top']);
  assert.deepEqual([line('a', 't').color, line('p', 't').color, line('p', 't', { color: '#4fd16b' }).color], [GREY, RED, '#4fd16b']);
  assert.deepEqual([['a', 't'], ['t', 'a'], ['p', 't'], ['p', 'a'], ['a', 'a'], ['a', 'gone']].map(([from, to]) => Boolean(wireProblem(items, from, to))), [false, false, false, true, true, true]);
  assert.ok(wireProblem([...items, wire('w', 'a', 't')], 't', 'a')); // The other way around is the same.
});

test('A part lights up with what it is connected to', () => {
  const [a, b] = [image('a', 0, 0), image('b', 900, 0)];
  const items = [a, b, part('p', a), part('q', a), part('r', b), text('t', 0, 900), wire('1', 'p', 'b'), wire('2', 'q', 't'), wire('3', 'r', 'q'), wire('4', 'a', 't')];
  assert.deepEqual([...partsOf(items).numbers], [['p', 1], ['q', 2], ['r', 1]]);
  assert.deepEqual([...connectedTo(items, 'p')].sort(), ['1', 'a', 'b', 'p']);
  assert.deepEqual([...connectedTo(items, 'q')].sort(), ['2', '3', 'a', 'b', 'q', 'r', 't']);
  assert.equal(connectedTo(items, 'gone').size, 0);
  assert.deepEqual([titleOf(image('fog.final.PNG', 0, 0)), titleOf(items[2]), titleOf({ ...items[2], name: 'Tower' })], ['fog.final', 'Untitled part', 'Tower']);
});

test('Two tabs, and undo, only change what they changed', () => {
  const base = [image('a', 0, 0), image('b', 200, 0), image('d', 400, 0)];
  const mine = c.moved([...base.slice(0, 2), image('n', 9, 9)], ids('a'), 5, 0); // Moved a, removed d, added n.
  const theirs = c.moved([...base, image('t', 1, 1)], ids('b'), 0, 5);
  const both = c.merged(base, mine, theirs);
  assert.equal(order(both), 'abnt');
  assert.deepEqual([find(both, 'a').x, find(both, 'b').y], [5, 5]);
  const undone = c.merged(mine, base, both); // Turns my change around, and leaves theirs.
  assert.equal(order(undone), 'abdt');
  assert.deepEqual([find(undone, 'a').x, find(undone, 'b').y], [0, 5]);
  assert.equal(order(c.merged(base, c.toFront(base, ids('a')), theirs)), 'bdat');
  assert.equal(order(c.merged(base, c.toBack(base, ids('d')), base)), 'dab');
});

test('Files are not trusted, and older ones can be read', () => {
  const a = { ...image('a', 0, 0), about: 'Early' };
  const p = { ...part('p', a), name: 'Tower', about: 'Taller', fill: 20 };
  const good = [a, p, text('t', 0, 900), wire('w', 'p', 't'), wire('v', 'a', 't', { fromSide: 'bottom', toSide: 'top', color: '#4fd16b', width: 3 })];
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(good))), good);
  // Lines and texts on a picture, and wires, from before there were nodes.
  const old = [a, { id: 's', kind: 'stroke', points: [1, 1, 2, 2], color: RED, width: 3, x: 0, y: 0, w: 3, h: 3, on: 'a' }, { ...text('u', 5, 5), on: 'a' }, { ...p, name: undefined, about: undefined, pin: { side: 'left', at: 0.5 } }, wire('w', 'p', 'u')];
  assert.equal(order(c.readItems(old)), 'asupw');
  assert.ok(!('pin' in find(c.readItems(old), 'p')));
  const bad = [null, 'x', { ...a, id: '<b>' }, { ...a, id: 'z', src: '../x' }, { ...a, id: 'y', w: '1' }, { ...p, id: 'q', points: [1, 2, 3] }, { ...a, id: 'k', kind: 'script' }, a, a, { ...p, id: 'o', on: 'gone' }, wire('w', 'a', 'gone'), wire('x', 'a', 'x')];
  assert.equal(order(c.readItems(bad)), 'a');
  const odd = c.readItems([a, { ...p, shape: 'star', fill: 'x', color: 'red;x', width: -1, about: 5 }, text('t', 0, 0), wire('w', 'a', 't', { fromSide: 'up' })]);
  assert.deepEqual([odd[1].shape, odd[1].fill, odd[1].color, odd[1].width, odd[1].about, odd[3].fromSide], [undefined, undefined, RED, 2, undefined, undefined]);
  for (const v of [undefined, null, {}, 'x']) assert.deepEqual(c.readItems(v), []);
});

test('Text breaks into lines as it does on screen', () => {
  const measure = (s) => s.length;
  assert.deepEqual(linesOf('one two three\n\nfour', 8, measure).map((l) => l.trimEnd()), ['one two', 'three', '', 'four']);
  assert.deepEqual(linesOf('abcdefghij kl', 4, measure).map((l) => l.trimEnd()), ['abcd', 'efgh', 'ij', 'kl']);
});
