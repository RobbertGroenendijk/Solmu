import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/apps/concepts/items.js';
import { cardsOf, connectedTo, titleOf } from '../src/apps/concepts/cards.js';
import { linesOf } from '../src/apps/concepts/pictures.js';
import { curveOf, edgeNear, endOn, pinsOf, wireProblem, wiresOf } from '../src/apps/concepts/wires.js';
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

const circle = (x, y, r, from = 0, to = 2 * Math.PI) => Array.from({ length: 41 }, (_, i) => { const a = from + ((to - from) * i) / 40; return [x + r * Math.cos(a), y + r * Math.sin(a)]; }).flat();
const part = (id, on, points) => ({ ...c.makePart(points, on, '#ff5247', 2), id });

test('A circle closes by itself, and stays on its picture', () => {
  const a = image('a', 0, 0, 400, 300);
  const open = part('p', a, circle(200, 100, 40, 0, 5)); // Not finished.
  assert.deepEqual(open.points.slice(0, 2), open.points.slice(-2));
  assert.match(c.loopOf(open.points), /^M.*Z$/);
  // Going past the beginning leaves no tail.
  const over = part('q', a, [...circle(200, 100, 40), 260, 160, 300, 200]);
  assert.ok(over.x + over.w < 250 && over.y + over.h < 150);
  assert.equal(c.makePart([5, 5, 6, 5, 6, 6], a, '#ff5247', 4), null);
  const edge = part('e', a, circle(390, 290, 40));
  assert.ok(edge.x + edge.w <= 402 && edge.y + edge.h <= 302);
  // By itself it only goes as far as the edge. With its picture it goes anywhere.
  const moved = find(c.moved([a, open], ids('p'), 1000, 0), 'p');
  assert.ok(Math.abs(moved.x + moved.w - 400) < 0.2);
  assert.equal(moved.on, 'a');
  assert.equal(find(c.moved([a, open], ids('a', 'p'), 1000, 0), 'p').x, open.x + 1000);
});

test('Circled parts have a pin at the nearest edge, and wires follow what they connect', () => {
  const [a, b] = [image('a', 0, 0, 400, 300), image('b', 700, 100, 200, 100)];
  const [p, q, r] = [part('p', a, circle(340, 100, 30)), part('q', a, circle(345, 104, 30)), part('r', a, circle(200, 40, 20))];
  const text = { ...c.makeText({ x: 100, y: -300, w: 100, h: 40 }, { size: 20, color: '#ffffff', fill: null }), id: 't', text: 'Hi' };
  const wire = (id, from, to) => ({ ...c.makeWire(from, to), id });
  const items = [a, b, p, q, r, text, wire('1', 'p', 'b'), wire('2', 'r', 't')];
  const pins = pinsOf(items);
  const { cards } = cardsOf(items);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.11, `${a} ${b}`);
  // On the edge of the card, which goes around the picture.
  near(pins.get('p').x, cards.get('a').x + cards.get('a').w); near(pins.get('q').x, pins.get('p').x); near(pins.get('r').y, cards.get('a').y);
  assert.ok(pins.get('p').x > 400 && pins.get('r').y < 0);
  assert.deepEqual([pins.get('p').dir, pins.get('r').dir], [[1, 0], [0, -1]]);
  assert.ok(pins.get('q').y - pins.get('p').y >= 17); // Not on top of each other.
  const lines = wiresOf(items);
  near(lines[0].end.x, cards.get('b').x); near(lines[0].end.y, cards.get('b').y + cards.get('b').h / 2); near(lines[1].end.y, -260);
  near(wiresOf(c.moved(items, ids('b'), 0, 50))[0].end.y, lines[0].end.y + 50);
  assert.deepEqual(endOn(b, { x: 800, y: 900 }), { x: 800, y: 200, dir: [0, 1] });
  assert.match(curveOf(pins.get('p'), { x: 500, y: 0 }), /^M407\.7 /);
  assert.deepEqual(['a', 'q', 'b', 't', 'gone'].map((to) => Boolean(wireProblem(items, 'p', to))), [true, true, true, false, true]);

  // Wires go with what they were connected to, are copied with it, and don't get lost in a file.
  assert.equal(order(c.removed(items, ids('b'))), 'apqrt2');
  assert.equal(order(c.removed(items, ids('a'))), 'bt');
  assert.equal(order(c.removed(items, ids('1'))), 'abpqrt2');
  const twice = c.copied(items, ids('a', 'b')).items.slice(items.length);
  const copy = twice.find((i) => i.kind === 'wire');
  assert.equal(twice.length, 6);
  assert.ok(twice.some((i) => i.id === copy.from) && twice.some((i) => i.id === copy.to));
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(items))), items);
  assert.equal(order(c.readItems([a, wire('1', 'p', 'a'), { ...p, on: 'gone' }, wire('2', 'a', 'a')])), 'a');
  const large = c.resized(items, 'a', 800);
  assert.deepEqual([Math.round(pinsOf(large).get('p').x), find(large, 'p').w], [815, p.w * 2]);
});

test('Many pins on one side all stay on it', () => {
  const a = image('a', 0, 0, 400, 300);
  const pins = [...pinsOf([a, ...Array.from({ length: 40 }, (_, i) => part(`p${i}`, a, circle(380, 250, 10)))]).values()].map((p) => p.y);
  assert.ok(Math.min(...pins) >= 0 && Math.max(...pins) <= 300 && new Set(pins).size === 40);
});

test('Highlights can be shapes, and change afterwards', () => {
  const a = image('a', 100, 100, 400, 300);
  assert.deepEqual(c.rectBetween({ x: 300, y: 300 }, { x: 900, y: 200 }, a), { x: 300, y: 200, w: 200, h: 100 }); // Any corner first, and not off the picture.
  assert.deepEqual(c.rectBetween({ x: 200, y: 200 }, { x: 260, y: 210 }, a, true), { x: 200, y: 200, w: 60, h: 60 });
  const rect = { ...c.makeShape('rect', { x: 200, y: 200, w: 100, h: 50 }, a, '#ff5247', 4), id: 'p' };
  assert.equal(c.pathOf(rect), 'M200 200L300 200L300 250L200 250Z');
  assert.equal(c.makeShape('rect', { x: 200, y: 200, w: 3, h: 2 }, a, '#ff5247', 4), null);
  const round = c.shapedAs(rect, 'ellipse');
  assert.deepEqual([round.x, round.y, round.w, round.h, round.shape], [rect.x, rect.y, rect.w, rect.h, 'ellipse']);
  const thick = c.withWidth(rect, 10);
  assert.deepEqual([thick.width, thick.x, thick.w], [10, 195, 110]);
  const large = find(c.resized([a, rect], 'p', 204, 104), 'p');
  assert.deepEqual(large.points.slice(0, 6), [200, 200, 400, 200, 400, 300]);
  const most = find(c.resized([a, rect], 'p', 5000, 5000), 'p');
  assert.deepEqual(most.points.slice(2, 6), [500, 200, 500, 400]);
});

test('The dot goes where it is put, and the line to it is as thick as the highlight', () => {
  const [a, b] = [image('a', 0, 0, 400, 300), image('b', 700, 0)];
  const plain = { x: 0, y: 0, w: 400, h: 300 };
  const p = { ...c.makeShape('rect', { x: 100, y: 100, w: 100, h: 50 }, a, '#ff5247', 9), id: 'p', fill: 20, pin: edgeNear(a, { x: 390, y: 75 }, plain) };
  assert.deepEqual(p.pin, { side: 'right', at: 0.25 });
  assert.deepEqual(edgeNear(a, { x: 200, y: 900 }, plain), { side: 'bottom', at: 0.5 });
  const items = [a, b, p, { ...c.makeWire('p', 'b'), id: 'w', color: '#4fd16b', width: 3 }];
  const pin = pinsOf(items).get('p');
  assert.deepEqual([pin.x, pin.y, pin.width, pin.lead], [407.7, 75, 9, [200, 100]]);
  assert.deepEqual([wiresOf(items)[0].color, wiresOf(items)[0].width], ['#4fd16b', 3]);
  assert.equal(pinsOf(c.resized(items, 'a', 800)).get('p').y, 150); // It stays at the same place of the picture.
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(items))), items);
  const odd = c.readItems([a, { ...p, shape: 'star', fill: 'x', pin: { side: 'up', at: 2 } }])[1];
  assert.deepEqual([odd.shape, odd.fill, odd.pin], [undefined, undefined, undefined]);
});

test('Cards go around pictures and texts, with a number for each highlight', () => {
  const [a, b] = [image('a', 0, 0, 400, 300), image('b', 900, 0)];
  const [p, q] = [part('p', a, circle(100, 100, 30)), part('q', a, circle(300, 200, 30))];
  const text = (id, more) => ({ ...c.makeText({ x: 500, y: 0, w: 100, h: 40 }, { size: 20, color: '#ffffff', fill: null }), id, text: 'Hi', ...more });
  const items = [a, b, p, q, text('t'), text('u', { on: 'a', x: 10 }), stroke('s', [910, 10, 920, 20], { on: 'b' }), { ...c.makeWire('p', 'b'), id: 'w' }, { ...c.makeWire('q', 't'), id: 'v' }];
  const { cards, numbers } = cardsOf(items);
  assert.deepEqual([...numbers], [['p', 1], ['q', 2]]);
  assert.deepEqual([...cards.keys()], ['a', 'b', 't']); // Not for a text on a picture.
  const card = cards.get('a');
  assert.ok(card.x < 0 && card.y < 0 && card.x + card.w > 400 && card.y + card.h > 300);
  assert.ok(card.side > card.badge && cards.get('b').side < cards.get('b').head / 2); // Only as wide as it has to be.
  const many = cardsOf([a, ...Array.from({ length: 60 }, (_, i) => part(`p${i}`, a, circle(200, 150, 30)))]).cards.get('a');
  assert.ok(many.badge * 1.25 * 60 <= 300.1);
  // A number lights up its highlight and what is wired to it.
  assert.deepEqual([...connectedTo(items, 'p')].sort(), ['a', 'b', 'p', 's', 'w']);
  assert.deepEqual([...connectedTo(items, 'q')].sort(), ['a', 'q', 't', 'v']);
  assert.equal(connectedTo(items, 'gone').size, 0);
  assert.deepEqual([titleOf(image('fog.final.PNG', 0, 0)), titleOf(text('t')), titleOf({ ...p, name: 'Tower' })], ['fog.final', 'Note', 'Tower']);
  // A card that is dragged over a picture stays a card. A text on a picture that is dragged off becomes one.
  assert.ok(!find(c.moved(items, ids('t'), -400, 50), 't').on);
  assert.ok(!find(c.moved(items, ids('u'), 0, 900), 'u').on);
});
