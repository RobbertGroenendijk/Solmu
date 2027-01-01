import test from 'node:test';
import assert from 'node:assert/strict';
import { connectedTo, cornerOf, insideOf, partsOf, titleOf } from '../src/apps/concepts/cards.js';
import { LAYOUTS, SIZES, arrange, inOrder as ordered, perOf } from '../src/apps/concepts/collage.js';
import * as c from '../src/apps/concepts/items.js';
import { linesOf } from '../src/apps/concepts/pictures.js';
import { bridged, combined, edited, flowOf, inOrder, keepingEnds, looseIn, tidied, turned, wireProblem, withEnds } from '../src/apps/concepts/flow.js';
import { GREY, pinsOf, readPin, wiresOf } from '../src/apps/concepts/wires.js';
import { approvalState, tasksFor } from '../src/lib/approval-tasks.js';
import { withApproval } from '../src/lib/approval.js';
import { cutReason, departmentIdOf, locate, mergeSources, flagOf, needs } from '../src/lib/graph.js';
import { APPS } from '../src/apps/list.js';
import { everyOf, flat, keyIn, listAt, nested, pathTo } from '../src/apps/concepts/nest.js';
import { partsFor, picturesIn } from '../src/apps/concepts/sets.js';
import { checked, matching, messageOf, openIn, openPerDepartment, taskFor } from '../src/apps/concepts/requests.js';
import { addTask, makeTask, removeTask, tasksByKey, updateNode } from '../src/lib/graph.js';
import { emptyMain } from '../src/lib/board.js';

const RED = '#ff5247';
const image = (id, x, y, w = 400, h = 300) => ({ ...c.makeImage('src', id, { x, y, w, h }), id });
const text = (id, x, y, more) => ({ ...c.makeText({ x, y, w: 200, h: 40 }, { size: 16, color: '#ffffff', fill: null }), id, text: 'Hi', ...more });
const circle = (x, y, r, to = 2 * Math.PI) => Array.from({ length: 41 }, (_, i) => { const a = (to * i) / 40; return [x + r * Math.cos(a), y + r * Math.sin(a)]; }).flat();
const part = (id, on) => ({ ...c.makePart(on, RED), id });
const mark = (id, of, on, points = circle(on.x + 100, on.y + 100, 30)) => ({ ...c.makeLoop(points, { id: of }, on, 2), id });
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
  let items = [a, b, part('p', a), mark('m', 'p', a), wire('w', 'p', 'b')];
  const before = find(items, 'm');
  items = c.moved(items, ids('a'), 5, 7);
  assert.deepEqual([find(items, 'm').x, find(items, 'm').y], [before.x + 5, before.y + 7]);
  const large = c.resized(items, 'a', 800);
  assert.deepEqual([find(large, 'a').h, find(large, 'm').width], [600, 4]);
  assert.ok(Math.abs(find(large, 'm').w - before.w * 2) < 0.2);
  // By itself it stays on its picture.
  const moved = find(c.moved(items, ids('m'), 5000, 0), 'm');
  assert.ok(Math.abs(moved.x + moved.w - 405) < 0.2 && moved.on === 'a');
  // An item takes its strokes along, but stays without them.
  assert.equal(order(c.removed(items, ids('p'))), 'ab');
  assert.equal(order(c.removed(items, ids('m'))), 'abpw');
  // Wires go with what they were connected to, and are copied when both ends are.
  assert.equal(order(c.removed(items, ids('a'))), 'b');
  assert.equal(order(c.removed(items, ids('b'))), 'apm');
  const twice = c.copied(items, ids('a', 'b')).items.slice(5);
  const copy = twice.find((i) => i.kind === 'wire');
  assert.ok(twice.length === 5 && twice.find((i) => i.kind === 'mark').of === twice.find((i) => i.kind === 'part').id && twice.some((i) => i.id === copy.from) && twice.some((i) => i.id === copy.to));
  assert.equal(c.copied(items, ids('a')).items.length, 8);
});

test('A line that is drawn by hand closes by itself', () => {
  const a = image('a', 0, 0);
  const open = mark('p', 'i', a, circle(200, 100, 40, 5)); // Not finished.
  assert.deepEqual(open.points.slice(0, 2), open.points.slice(-2));
  assert.match(c.pathOf(open), /^M.*Z$/);
  const over = mark('q', 'i', a, [...circle(200, 100, 40), 260, 160, 300, 200]); // Going past the beginning leaves no tail.
  assert.ok(over.x + over.w < 250 && over.y + over.h < 150);
  assert.equal(c.makeLoop([5, 5, 6, 5, 6, 6], { id: 'i' }, a, 4), null);
  const line = c.makeLine([10, 10, 60, 10, 900, 10], { id: 'i' }, a, 4); // Stays open, and on the picture.
  assert.deepEqual([line.points, c.pathOf(line)], [[10, 10, 400, 10], 'M10,10L400,10']);
  assert.equal(c.makeLine([10, 10, 11, 10], { id: 'i' }, a, 4), null);
  const edge = mark('e', 'i', a, circle(390, 290, 40));
  assert.ok(edge.x + edge.w <= 402 && edge.y + edge.h <= 302);
  const wave = Array.from({ length: 400 }, (_, i) => [i, Math.sin(i / 30) * 40]).flat();
  assert.ok(c.thinned(wave, 0.5).length < 200);
});

test('Marked parts can be shapes, and change afterwards', () => {
  const a = image('a', 100, 100);
  assert.deepEqual(c.rectBetween({ x: 300, y: 300 }, { x: 900, y: 200 }, a), { x: 300, y: 200, w: 200, h: 100 }); // Any corner first, and not off the picture.
  assert.deepEqual(c.rectBetween({ x: 200, y: 200 }, { x: 260, y: 210 }, a, true), { x: 200, y: 200, w: 60, h: 60 });
  const rect = { ...c.makeShape('rect', { x: 200, y: 200, w: 100, h: 50 }, { id: 'i' }, a, 4), id: 'p' };
  assert.equal(c.pathOf(rect), 'M200 200L300 200L300 250L200 250Z');
  assert.equal(c.makeShape('rect', { x: 200, y: 200, w: 3, h: 2 }, { id: 'i' }, a, 4), null);
  const round = c.shapedAs(rect, 'ellipse');
  assert.deepEqual([round.x, round.y, round.w, round.h, round.shape], [rect.x, rect.y, rect.w, rect.h, 'ellipse']);
  const thick = c.withWidth(rect, 10);
  assert.deepEqual([thick.width, thick.x, thick.w], [10, 195, 110]);
  assert.deepEqual(find(c.resized([a, rect], 'p', 204, 104), 'p').points.slice(0, 6), [200, 200, 400, 200, 400, 300]);
  assert.deepEqual(find(c.resized([a, rect], 'p', 5000, 5000), 'p').points.slice(2, 6), [500, 200, 500, 400]);
});

test('A node has a pin on either side, and a marked part has one behind its row', () => {
  const [a, t] = [image('a', 0, 0), text('t', 1000, 44)];
  const p = part('p', a);
  const items = [a, p, t];
  const known = new Map(items.map((i) => [i.id, i]));
  const sizes = { a: { w: 600, h: 400, head: 22, rows: { p: 90 } }, t: { w: 200, h: 80, head: 22, rows: {} } };
  const { x, y } = cornerOf(a);
  assert.deepEqual(insideOf('image', { x, y }), { x: 0, y: 0 });
  assert.deepEqual(pinsOf(a, known, sizes).map((pin) => [pin.side, pin.x - x, pin.y - y]), [['left', 0, 22], ['right', 600, 22]]);
  assert.deepEqual(pinsOf(p, known, sizes).map((pin) => [pin.side, pin.x - x, pin.y - y]), [[undefined, 600, 90]]);
  assert.deepEqual(pinsOf(a, known, {}), []); // Before it was drawn.

  // Without pins of its own a wire takes those that face each other.
  const line = (...more) => wiresOf([...items, wire('w', ...more)], sizes)[0];
  assert.deepEqual([line('a', 't').a.side, line('a', 't').b.side], ['right', 'left']);
  assert.deepEqual([line('p', 't').a.y - y, line('p', 't').b.side], [90, 'left']);
  assert.deepEqual([line('a', 't', { fromSide: 'left', toSide: 'right' }).a.side, line('a', 't', { fromSide: 'left', toSide: 'right' }).b.side], ['left', 'right']);
  const below = wiresOf([a, p, { ...t, x: 200, y: 900 }, wire('w', 'a', 't')], sizes)[0];
  assert.deepEqual([below.a.side, below.b.side], ['right', 'right']);
  assert.deepEqual([line('a', 't').color, line('p', 't').color, line('p', 't', { color: '#4fd16b' }).color], [GREY, RED, '#4fd16b']);
  assert.deepEqual([['a', 't'], ['t', 'a'], ['p', 't'], ['p', 'a'], ['a', 'a'], ['a', 'gone']].map(([from, to]) => Boolean(wireProblem(items, from, to))), [false, false, false, true, true, true]);
});

test('A part lights up with what it is connected to', () => {
  const [a, b] = [image('a', 0, 0), image('b', 900, 0)];
  const items = [a, b, part('p', a), part('q', a), part('r', b), text('t', 0, 900), wire('1', 'p', 'b'), wire('2', 'q', 't'), wire('3', 'r', 'q'), wire('4', 'a', 't')];
  assert.deepEqual([...partsOf(items).numbers], [['p', 1], ['q', 2], ['r', 1]]);
  assert.deepEqual([...connectedTo(items, 'p')].sort(), ['1', 'a', 'b', 'p']);
  assert.deepEqual([...connectedTo(items, 'q')].sort(), ['2', '3', 'a', 'b', 'q', 'r', 't']);
  assert.equal(connectedTo(items, 'gone').size, 0);
  assert.deepEqual([titleOf(image('fog.final.PNG', 0, 0)), titleOf(items[2]), titleOf({ ...items[2], name: 'Tower' })], ['fog.final', 'Untitled item', 'Tower']);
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
  const good = [a, p, mark('m', 'p', a), { ...mark('n', 'p', a), shape: 'line', points: [1, 1, 5, 5] }, { ...part('q', a), name: 'Only text' }, text('t', 0, 900), wire('w', 'p', 't'), wire('v', 'a', 't', { fromSide: 'right', toSide: 'left', color: '#4fd16b', width: 3 })];
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(good))), good);
  // There were pins at the top and bottom. Such a wire stays, and finds a side by itself.
  assert.deepEqual(c.readItems([a, text('t', 0, 900), wire('v', 'a', 't', { fromSide: 'bottom', toSide: 'top' })]).at(-1), wire('v', 'a', 't'));
  // Lines and texts on a picture, and wires, from before there were nodes.
  const old = [a, { id: 's', kind: 'stroke', points: [1, 1, 2, 2], color: RED, width: 3, x: 0, y: 0, w: 3, h: 3, on: 'a' }, { ...text('u', 5, 5), on: 'a' }, { ...mark('p', 'x', a), kind: 'part', of: undefined, color: RED, fill: 20, name: 'Tower', pin: { side: 'left', at: 0.5 } }, wire('w', 'p', 'u')];
  assert.equal(order(c.readItems(old)), 'asupp-1w'); // An item had one stroke in it.
  assert.deepEqual(find(c.readItems(old), 'p'), { id: 'p', kind: 'part', on: 'a', color: RED, fill: 20, name: 'Tower' });
  assert.deepEqual(find(c.readItems(old), 'p-1'), { ...mark('p-1', 'p', a) });
  assert.deepEqual(c.readItems(c.readItems(old)), c.readItems(old));
  assert.ok(!('pin' in find(c.readItems(old), 'p')));
  const bad = [null, 'x', { ...a, id: '<b>' }, { ...a, id: 'z', src: '../x' }, { ...a, id: 'y', w: '1' }, { ...p, id: 'q', points: [1, 2, 3] }, { ...a, id: 'k', kind: 'script' }, a, a, { ...p, id: 'o', on: 'gone' }, mark('m', 'gone', a), wire('w', 'a', 'gone'), wire('x', 'a', 'x')];
  assert.equal(order(c.readItems(bad)), 'a');
  const odd = c.readItems([a, { ...p, fill: 'x', color: 'red;x', about: 5 }, text('t', 0, 0), wire('w', 'a', 't', { fromSide: 'up' })]);
  assert.deepEqual([odd[1].fill, odd[1].color, odd[1].about, odd[3].fromSide], [undefined, RED, undefined, undefined]);
  for (const v of [undefined, null, {}, 'x']) assert.deepEqual(c.readItems(v), []);
});

test('Text breaks into lines as it does on screen', () => {
  const measure = (s) => s.length;
  assert.deepEqual(linesOf('one two three\n\nfour', 8, measure).map((l) => l.trimEnd()), ['one two', 'three', '', 'four']);
  assert.deepEqual(linesOf('abcdefghij kl', 4, measure).map((l) => l.trimEnd()), ['abcd', 'efgh', 'ij', 'kl']);
});

test('Every part of a picture gets a colour of its own', () => {
  const [a, b] = [image('a', 0, 0), image('b', 900, 0)];
  let items = [a, b];
  for (let i = 0; i < 6; i += 1) items = [...items, { ...part(`p${i}`, a), color: c.nextColor(items, 'a') }];
  const colors = items.slice(2).map((i) => i.color);
  assert.equal(new Set(colors).size, 6);
  assert.equal(c.nextColor(items, 'a'), colors[0]); // Around again.
  assert.equal(c.nextColor(items, 'b'), colors[0]); // Another picture starts over.
  assert.equal(c.nextColor(items.filter((i) => i.id !== 'p3'), 'a'), colors[3]); // One that is free again.
});

test('A board runs from a start to a done node, on either side of the rest', () => {
  const kept = [image('a', 0, 0), text('t', 1000, 44)];
  const all = withEnds(kept);
  const [start, done] = ['start', 'done'].map((id) => find(all, id));
  assert.ok(start.x + start.w < 0 && done.x > 1200);
  assert.equal(withEnds([]).length, 2);
  // They keep themselves aside until you move one, and only that one is kept.
  assert.deepEqual(keepingEnds(kept, all, ids('a')), kept);
  const moved = c.moved(keepingEnds(kept, all, ids('done')), ids('done'), 100, 0);
  assert.deepEqual([moved.length, find(moved, 'done').x], [3, done.x + 100]);
  const wired = [...moved, wire('1', 'start', 'a'), wire('2', 't', 'done')];
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(wired))), wired);
  assert.equal(order(c.removed(wired, ids('a'))), 'tdone2');
  assert.deepEqual(c.readItems([{ ...done, id: 'x' }, { ...image('start', 0, 0) }]), []);
  assert.deepEqual(looseIn(flowOf(withEnds(wired))).map((l) => l.id), ['a out', 't in']);
});

test('Concepts have the same statuses as tasks', () => {
  const a = image('a', 0, 0);
  const raw = (items) => { const flow = flowOf(withEnds(items)); return ['a', 'b', 't', 'done'].map((id) => flagOf(flow, id)); };
  const board = (...status) => [...[a, image('b', 900, 0), text('t', 1800, 0)].map((i, k) => (status[k] ? { ...i, status: status[k] } : i)), part('p', a), wire('1', 'p', 'b'), wire('2', 'b', 't')];
  // Its part takes over what the picture had, and the picture follows.
  assert.deepEqual(c.settled(board('done')).filter((i) => i.status).map((i) => i.id), ['p']);
  const flags = (items) => raw(c.settled(items));
  assert.deepEqual(flags(board()), ['ready', 'todo', 'todo', 'todo']);
  assert.deepEqual(flags(board('done')), ['done', 'ready', 'todo', 'progress']);
  assert.deepEqual(flags(board('cut')), ['cut', 'blocked', 'blocked', 'blocked']);
  assert.deepEqual(flags(board('done', 'done', 'done')), ['done', 'done', 'done', 'done']);
  assert.equal(cutReason(flowOf(withEnds(board('cut'))), 't'), '“a” was cut');
  assert.deepEqual(needs(flowOf(withEnds(board())), 'b'), ['Untitled item']);
  assert.deepEqual(c.readItems(board('review', 'cut')), c.settled(board('review', 'cut')));
  assert.equal(c.readItems([{ ...a, status: 'gone' }])[0].status, undefined);
  // A wire has the colour of done work, unless it has one from its part.
  const sizes = Object.fromEntries(['a', 'b', 't'].map((id) => [id, { w: 200, h: 90, head: 22, rows: { p: 60 } }]));
  assert.deepEqual(wiresOf(board(), sizes, { flags: new Map([['a', 'done'], ['b', 'done']]) }).map((w) => w.color), [RED, '#62b86f']);
});

test('A picture follows its parts, and a wire from one only waits for that part', () => {
  const a = image('a', 0, 0);
  const board = (p, q, own) => withEnds([own ? { ...a, status: own } : a, { ...part('p', a), ...(p && { status: p }) }, { ...part('q', a), ...(q && { status: q }) }, text('t', 900, 0), text('u', 900, 900), wire('1', 'p', 't'), wire('2', 'q', 'u')]);
  const flags = (...how) => { const flow = flowOf(board(...how)); return ['a', 'a/p', 'a/q', 't', 'u'].map((key) => flagOf(flow, key)); };
  assert.deepEqual(flags(), ['ready', 'ready', 'ready', 'todo', 'todo']);
  assert.deepEqual(flags('done'), ['progress', 'done', 'ready', 'ready', 'todo']);
  assert.deepEqual(flags('done', 'done'), ['done', 'done', 'done', 'ready', 'ready']);
  assert.deepEqual(flags('cut', 'done'), ['done', 'cut', 'done', 'blocked', 'ready']);
  assert.deepEqual(flags('done', 'done', 'cut'), ['cut', 'cut', 'cut', 'blocked', 'blocked']);
  // From one part, through something else, to the next part is not a circle.
  assert.equal(wireProblem(board(), 't', 'q'), null);
  assert.match(wireProblem(board(), 't', 'p'), /already/);
  // The status stays when the parts go.
  assert.equal(find(c.removed(board('done', 'done'), ids('p', 'q')), 'a').status, 'done');
  assert.equal(find(c.removed(board('done', 'done'), ids('p')), 'a').status, undefined);
});

test('A wire goes from what comes first to what comes after', () => {
  const [a, b] = [image('a', 0, 0), image('b', 900, 0)];
  const items = withEnds([a, b, part('p', a), part('q', b)]);
  const known = new Map(items.map((i) => [i.id, i]));
  const first = (from, fromSide, to, toSide) => inOrder(known, { id: from, side: fromSide }, { id: to, side: toSide })[0].id;
  assert.deepEqual([first('a', 'right', 'b', 'left'), first('b', 'left', 'a', 'right'), first('b', 'left', 'a'), first('a', 'left', 'b', 'left'), first('b', 'right', 'p'), first('p', undefined, 'q'), first('a', 'left', 'start', 'right'), first('done', 'left', 'a', 'right'), first('a', 'left', 'done', 'left')],
    ['a', 'a', 'a', 'a', 'p', 'p', 'start', 'a', 'a']);
  const wired = [...items, wire('1', 'p', 'b')];
  assert.match(wireProblem(wired, 'q', 'a'), /loop/);
  assert.ok(wireProblem(items, 'start', 'done') && wireProblem(items, 'a', 'start') && wireProblem(items, 'done', 'a') && !wireProblem(items, 'start', 'a'));
  // A circle from before there were statuses stays, but doesn't count.
  const flow = flowOf([...wired, wire('2', 'q', 'a')]);
  assert.deepEqual(flow.wires.map((w) => w.id), ['1']);
  assert.deepEqual([flagOf(flow, 'a'), flagOf(flow, 'b')], ['ready', 'todo']);
  assert.deepEqual(turned(wire('1', 'a', 'b', { fromSide: 'left', color: RED })), { id: '1', kind: 'wire', from: 'b', to: 'a', toSide: 'left', color: RED });
});

test('Concepts have departments and approval like tasks', () => {
  const a = { ...image('a', 0, 0), department: 'art' };
  const AT = '2027-01-04T10:00:00.000Z';
  const anna = { id: 'anna', name: 'Anna' };
  const ok = { ...c.makeHub('approval', { x: 900, y: 44 }), id: 'ok', approvers: [anna] };
  const items = [a, { ...part('p', a), forApproval: true, status: 'done' }, { ...part('q', a), department: 'sound', status: 'done', approved: { ...anna, at: AT } }, { ...text('t', 0, 900), forApproval: true, status: 'review' }, ok, wire('1', 'a', 'ok')];
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(items))), items);
  const flow = flowOf(withEnds(items));
  assert.deepEqual(['a', 'a/p', 'a/q', 't'].map((key) => departmentIdOf(flow, key)), ['art', 'art', 'sound', null]);
  assert.deepEqual(tasksFor(flow, 'ok').map((t) => t.id), ['p']);
  const state = (all, key) => { const at = locate(flowOf(withEnds(all)), key); const s = approvalState(at.graph, at.id); return s && [s.isApproved, s.on.length]; };
  assert.deepEqual(['a', 'a/p', 'a/q', 't'].map((key) => state(items, key)), [null, [false, 1], [true, 0], [false, 0]]);
  assert.equal(flagOf(flow, 'ok'), 'ready');
  const passed = items.map((i) => (i.id === 'ok' ? { ...i, ...withApproval(i, 'anna', 'p', new Date(AT)) } : i));
  assert.deepEqual([state(passed, 'a/p'), flagOf(flowOf(withEnds(passed)), 'ok')], [[true, 1], 'done']);
  assert.equal(tidied(passed), passed);
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(passed))), passed);
  // Opened again, or gone.
  const opened = tidied(passed.map((i) => (i.id === 'p' || i.id === 'q' ? { ...i, status: 'progress' } : i)));
  assert.deepEqual([find(opened, 'ok').approvals, find(opened, 'q').approved], [undefined, undefined]);
  assert.equal(find(tidied(c.removed(passed, ids('p'))), 'ok').approvals, undefined);
  assert.ok(c.copied(passed, ids('a', 'ok')).items.slice(passed.length).every((i) => !i.approved && !i.approvals));
});

const hub = (kind, id, x = 0, sources) => ({ ...c.makeHub(kind, { x, y: 44 }, sources), id });
const flagsIn = (items, ...keys) => { const flow = flowOf(withEnds(items)); return keys.map((key) => flagOf(flow, key)); };

test('A split node gives every item in a list a pin of its own', () => {
  const a = image('a', 0, 0);
  const items = [a, { ...part('p', a), status: 'done' }, part('q', a), hub('split', 's', 900), text('t', 1500, 44), text('u', 1500, 400), wire('1', 'a', 's'), wire('2', 's', 't', { fromPin: 'p' }), wire('3', 's', 'u', { fromPin: 'q' })];
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(items))), items);
  assert.deepEqual(flagsIn(items, 's', 't', 'u'), ['progress', 'ready', 'todo']);
  const all = withEnds(items);
  assert.match(wireProblem(all, 's', 't'), /pins in the list/);
  assert.match(wireProblem([...all, text('z', 0, 2000)], 'z', 's'), /takes one wire/);
  assert.match(wireProblem(all, { id: 's', pin: 'p' }, 't'), /already/);
  assert.equal(wireProblem(all, { id: 's', pin: 'q' }, 't'), null);
  // An item that goes takes its wire along, and a split node that goes leaves the wires to what it was about.
  assert.equal(order(tidied(c.removed(items, ids('q')))), 'apstu12');
  assert.equal(order(tidied(c.removed(items, ids('1')))), 'apqstu');
  const left = c.removed(bridged(items, ids('s')), ids('s'));
  assert.deepEqual(left.filter((i) => i.kind === 'wire').map((w) => [w.from, w.to, w.fromPin]), [['p', 't', undefined], ['q', 'u', undefined]]);
  // Copies go by the copied items.
  const copy = c.copied(items, ids('a', 's', 't')).items.slice(items.length);
  const pin = copy.find((i) => i.fromPin);
  assert.ok(copy.some((i) => i.kind === 'part' && i.id === pin.fromPin));
  // The wires have the colour of the item, and start at its row.
  const sizes = Object.fromEntries(all.filter((i) => !['wire', 'part'].includes(i.kind)).map((i) => [i.id, { w: 264, h: 200, head: 22, rows: i.id === 's' ? { p: 80, more: 120 } : { p: 60, q: 90 } }]));
  const lines = wiresOf(items, sizes);
  assert.deepEqual(lines.slice(1).map((l) => [l.a.x, l.a.y, l.color]), [[1164, 80, RED], [1164, 120, RED]]); // The second is folded away.
});

test('A combine node turns many wires into one', () => {
  const items = [text('t', 0, 44, { status: 'done' }), text('u', 0, 400), text('v', 900, 44), wire('1', 't', 'v'), wire('2', 'u', 'v')];
  const { id, items: led } = combined(items, 'v');
  assert.deepEqual(led.filter((i) => i.kind === 'wire').map((w) => [w.from, w.to]), [['t', id], ['u', id], [id, 'v']]);
  assert.deepEqual(flagsIn(led, id, 'v'), ['progress', 'todo']);
  assert.deepEqual(flagsIn(led.map((i) => (i.id === 'u' ? { ...i, status: 'done' } : i)), id, 'v'), ['done', 'ready']);
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(led))), led);
  const back = c.removed(bridged(led, ids(id)), ids(id));
  assert.deepEqual(back.filter((i) => i.kind === 'wire').map((w) => [w.from, w.to]), [['t', 'v'], ['u', 'v']]);
  // Every wire has a pin of its own, and there is a free one.
  const all = new Map(led.map((i) => [i.id, i]));
  const sizes = { [id]: { w: 264, h: 200, head: 22, rows: { 'in 1': 70, 'in 2': 100, 'in ': 130 } } };
  assert.deepEqual(pinsOf(all.get(id), all, sizes).slice(2).map((p) => [p.pin, p.isIn, p.y - all.get(id).y + 44]), [['1', true, 70], ['2', true, 100], ['', true, 130]]);
  assert.deepEqual(['c|in|1', 'c|in', 's/p|out', 't|left', 'p|'].map(readPin), [{ id: 'c', isIn: true, pin: '1' }, { id: 'c', isIn: true, pin: '' }, { id: 's', pin: 'p' }, { id: 't', side: 'left' }, { id: 'p', side: undefined }]);
  // Whatever you pull from, a wire ends there.
  const known = new Map(withEnds(led).map((i) => [i.id, i]));
  assert.equal(inOrder(known, { id, isIn: true, pin: '' }, { id: 't', side: 'left' })[0].id, 't');
});

test('A merge node follows others without a wire', () => {
  const a = image('a', 0, 0);
  const items = [a, { ...part('p', a), status: 'done' }, text('u', 0, 900), hub('merge', 'm', 900, ['p', 'u']), text('t', 1500, 44), text('v', 1500, 400), wire('1', 'm', 't'), wire('2', 'm', 'v', { fromPin: 'p' })];
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(items))), items);
  assert.deepEqual(flagsIn(items, 'm', 't', 'v'), ['progress', 'todo', 'ready']);
  const all = withEnds(items);
  assert.match(wireProblem(all, 'u', 'm'), /only follows/);
  assert.match(wireProblem(all, 't', 'u'), /loop/);
  assert.equal(inOrder(new Map(all.map((i) => [i.id, i])), { id: 'u', side: 'right' }, { id: 'm', side: 'left' })[0].id, 'm');
  // It can't follow what comes after it, but it can follow what is on the same board.
  assert.deepEqual(mergeSources(flowOf(all), { nearby: true, id: 'm' }).map((s) => s.id).sort(), ['a', 'p', 'u', 'v']); // v only waits for p.
  // What is deleted, it stops following.
  const less = tidied(c.removed(items, ids('p')));
  assert.deepEqual([find(less, 'm').sources, order(less)], [['u'], 'aumtv1']);
  assert.deepEqual(c.readItems([{ ...hub('merge', 'm'), sources: ['gone', 5, null] }])[0].sources, []);
});

const shot = (id, w, h) => ({ id, src: `s-${id}`, w, h, name: `Shot ${id}` });
const SHOTS = [shot('a', 1600, 900), shot('b', 800, 1200), shot('c', 1000, 1000), shot('d', 1920, 800), shot('e', 600, 900), shot('f', 1500, 1000), shot('g', 1024, 768)].map((p, i) => ({ ...p, n: i + 1 }));
/** As it was kept before it had a board. */
const collage = (more) => { const made = { id: 'k', kind: 'collage', name: '', x: 0, y: 0, w: 560, pictures: SHOTS, layout: 'optimal', size: 'height', shape: 'wide', per: 0, gap: 8, align: 'top', ...more }; return { ...made, h: arrange(made).h }; };

test('Every arrangement shows all pictures whole, without overlap', () => {
  for (const [layout] of LAYOUTS) {
    for (let n = 1; n <= SHOTS.length; n += 1) {
      for (const [w, gap, per, size, shape] of [[560, 8, 0, 'area', 'wide'], [200, 60, 8, 'height', 'tall'], [900, 0, 3, 'scale', 'square'], [700, 20, 0, 'width', 'wide'], [700, 5, 2, 'size', 'wide']]) {
        const pictures = SHOTS.slice(0, n);
        const { rects, h } = arrange({ pictures, layout, per, gap, size, shape, align: 'bottom', w });
        const said = `${layout} ${n} ${w}`;
        assert.deepEqual(rects.map((r) => r.id), pictures.map((p) => p.id), said);
        rects.forEach((r, i) => {
          assert.ok(r.x >= -0.2 && r.y >= -0.2 && r.x + r.w <= w + 0.3 && r.y + r.h <= h + 0.3 && r.w > 2 && r.h > 2, `${said} ${JSON.stringify(r)} ${h}`);
          assert.ok(Math.abs(r.w / r.h / (pictures[i].w / pictures[i].h) - 1) < 0.05, `${said} is cropped`);
          if (layout !== 'pile') rects.slice(i + 1).forEach((o) => assert.ok(r.x + r.w <= o.x + 0.3 || o.x + o.w <= r.x + 0.3 || r.y + r.h <= o.y + 0.3 || o.y + o.h <= r.y + 0.3, `${said} overlaps`));
        });
      }
    }
  }
  assert.equal(perOf({ pictures: SHOTS, per: 0 }), 3);
  const auto = arrange(collage({ layout: 'rows' })); // As wide as a screen, more or less.
  assert.ok(560 / auto.h > 0.9 && 560 / auto.h < 2.2);
  assert.ok(arrange({ ...collage(), pictures: [] }).h > 50);
  const top = arrange(collage({ layout: 'side', size: 'height' })).rects;
  assert.ok(top.every((r) => r.y === 0 && Math.abs(r.h - top[0].h) < 0.2));
});

const own = (o) => JSON.parse(JSON.stringify(o));
const inside = (k, ...pictures) => ({ ...c.makeCollage(pictures.map(([id, w, h]) => image(id, 0, 0, w, h))), id: k });

test('A collage is a board with image nodes, and shows those', () => {
  let items = [inside('k', ['a', 400, 300], ['b', 300, 300]), text('t', 2000, 0)];
  const at = (all = items) => find(all, 'k').inside;
  const shown = (all = items) => picturesIn(all, 'k').map((p) => `${p.id}${p.n}`).join(' ');
  assert.equal(shown(), 'a1 b2');
  // What is added inside gets the next number, and one that was moved keeps it.
  items = edited(items, ['k'], (all) => [...c.withImages(all, [image('c', 0, 0, 500, 100)]), part('p', { id: 'b' })]);
  items = edited(items, [], (all) => c.looked(all, 'k', { order: ['c', 'a', 'b'] }));
  assert.equal(shown(), 'c3 a1 b2');
  assert.deepEqual([...partsOf(at()).numbers], [['p', '2.1']]);
  assert.ok(cornerOf(find(at(), 'c')).y > 300);
  items = edited(items, ['k'], (all) => c.removed(all, ids('a')));
  assert.equal(shown(), 'c3 b2');
  // One that is in there again shows too.
  const both = edited(items, ['k'], (all) => [...all, inside('k2', ['d', 10, 10])]);
  assert.equal(shown(both), 'c3 b2 d4');
  assert.deepEqual([pathTo(both, 'd'), pathTo(both, 't'), pathTo(both, 'x'), keyIn(both, 'p')], [['k', 'k2'], [], null, 'k/b/p']);
  assert.equal(listAt(both, ['k', 'gone']), null);
  assert.deepEqual(c.readItems(own(both)), both);
  assert.deepEqual(nested(flat(both)), both);
  // A copy has copies of everything inside.
  const twice = c.copied(both, ids('k')).items;
  assert.equal(new Set(everyOf(twice).map((i) => i.id)).size, everyOf(twice).length);
  assert.equal(picturesIn(twice, twice.at(-1).id).map((p) => p.n).join(''), '324');
  assert.deepEqual(c.picturesIn(both), ['src']);
  assert.equal(c.withPictures(both, new Map([['src', 'new']]))[0].inside[0].src, 'new');
});

test('A collage stands as what is inside it, and items there have pins', () => {
  const k = edited([inside('k', ['a', 400, 300], ['b', 300, 300])], ['k'], (all) => [...all, part('p', { id: 'b' }), part('q', { id: 'b' }), wire('i', 'a', 'b')])[0];
  const items = [image('z', -900, 0), k, text('t', 2000, 0), text('u', 2000, 200), text('v', 2000, 400), wire('1', 'z', 'k'), wire('2', 'k', 't', { fromPin: 'a' }), wire('3', 'k', 'u', { fromPin: 'p' }), wire('4', 'k', 'v')];
  const stand = (all, ...list) => { const flow = flowOf(withEnds(all)); return list.map((id) => flagOf(flow, keyIn(all, id))); };
  const done = (all, ...list) => list.reduce((now, id) => edited(now, pathTo(now, id), (l) => c.patched(l, ids(id), { status: 'done' })), all);
  assert.deepEqual(stand(items, 'k', 'a', 'p'), ['todo', 'todo', 'todo']); // All of it waits for what comes before the collage.
  assert.deepEqual(stand(done(items, 'z'), 'k', 'a', 'p', 't'), ['ready', 'ready', 'todo', 'todo']);
  assert.deepEqual(stand(done(items, 'z', 'a'), 'k', 'a', 'p', 't', 'u'), ['progress', 'done', 'ready', 'ready', 'todo']);
  assert.deepEqual(stand(done(items, 'z', 'a', 'p'), 'b', 'u', 'v'), ['progress', 'ready', 'todo']);
  assert.deepEqual(stand(done(items, 'z', 'a', 'p', 'q'), 'k', 'v'), ['done', 'ready']);
  // A status that the collage had goes to the images.
  const was = edited([{ ...c.makeCollage([]), id: 'k', status: 'done' }], ['k'], (all) => c.withImages(all, [image('a', 0, 0)]))[0];
  assert.deepEqual([was.status, was.inside[0].status], [undefined, 'done']);
  // Wires go when what they start at does, or the whole collage.
  assert.deepEqual(['2', '3', '4'].map((id) => Boolean(find(edited(items, ['k'], (all) => c.removed(all, ids('b'))), id))), [true, false, true]);
  assert.equal(order(edited(items, [], (all) => c.removed(all, ids('k')))), 'ztuv');
  const all = withEnds(items);
  assert.equal(wireProblem(all, { id: 'k', pin: 'q' }, { id: 't' }), null);
  assert.match(wireProblem(all, { id: 't' }, { id: 'z' }), /loop/);
  assert.match(wireProblem(all, { id: 'k', pin: 'q' }, { id: 'z' }), /loop|already/);
  assert.deepEqual([...connectedTo(items, 'p', 'k')].sort(), ['3', 'k', 'p', 'u']);
});

test('Two tabs can change different things in the same collage', () => {
  const base = [inside('k', ['a', 400, 300], ['b', 300, 300])];
  const mine = edited(base, ['k'], (all) => c.patched(all, ids('a'), { name: 'Mine' }));
  const theirs = edited(base, ['k'], (all) => c.patched(withEnds(all), ids('b'), { name: 'Theirs' }));
  const both = c.merged(base, mine, theirs);
  assert.deepEqual(['a', 'b'].map((id) => find(both[0].inside, id).name), ['Mine', 'Theirs']);
  assert.ok(find(both[0].inside, 'start'));
});

test('Collages from before they had a board are turned into ones that do', () => {
  const k = collage({ x: 100, y: 100, layout: 'grid', status: 'progress' });
  const r = (id) => { const o = arrange(k).rects.find((p) => p.id === id); return { ...o, x: k.x + o.x, y: k.y + o.y }; };
  const stroke = (id, of, pic) => { const o = r(pic); return { ...c.makeShape('rect', { x: o.x + o.w / 4, y: o.y + o.h / 4, w: o.w / 2, h: o.h / 2 }, { id: of }, { id: 'k', ...o }, 2), id, on: 'k', pic }; };
  const old = [k, { ...part('p', k), pic: 'c', status: 'done' }, part('q', k), part('s', k), stroke('m', 'p', 'c'), stroke('n', 'q', 'a'), stroke('o', 'q', 'd'), text('t', 3000, 0), { ...c.makeSet('spread', { x: 0, y: 2000 }), id: 'x' }, wire('1', 'p', 't'), wire('2', 'k', 'x'), wire('3', 'x', 't', { fromPin: 'k-d' })];
  const now = c.readItems(own(old));
  const made = find(now, 'k');
  assert.deepEqual(picturesIn(now, 'k').map((p) => p.src), SHOTS.map((p) => p.src));
  assert.deepEqual([made.layout, made.pictures, made.status], ['grid', undefined, undefined]);
  // Strokes are on the same spot of their picture.
  for (const [id, on] of [['m', 'k-c'], ['n', 'k-a'], ['o', 'k-d']]) {
    const [m, o] = [find(made.inside, id), find(made.inside, on)];
    assert.equal(m.on, on);
    [(m.points[0] - o.x) / o.w, (m.points[1] - o.y) / o.h, (m.points[4] - o.x) / o.w].forEach((v, k) => assert.ok(Math.abs(v - [0.25, 0.25, 0.75][k]) < 0.01));
  }
  // An item for the whole collage stays one, and one that was drawn on two pictures is now one for each.
  assert.equal(find(now, 's').on, 'k');
  assert.deepEqual(['p', 'q', 'q-2'].map((id) => find(made.inside, id).on), ['k-c', 'k-a', 'k-d']);
  assert.equal(find(made.inside, 'o').of, 'q-2');
  assert.deepEqual([find(made.inside, 'k-b').status, find(made.inside, 'p').status], ['progress', 'done']);
  assert.deepEqual([find(now, '1').from, find(now, '1').fromPin, find(now, '3').fromPin], ['k', 'p', 'k-d']);
  assert.deepEqual(tidied(now), now);
  assert.deepEqual(c.readItems(own(now)), now);
  const odd = c.readItems([{ ...k, layout: 'x', per: 99, gap: -5, align: 1, pictures: [null, SHOTS[0], SHOTS[0], { ...SHOTS[1], w: 0 }] }])[0];
  assert.deepEqual([odd.layout, odd.per, odd.gap, odd.align, odd.inside.length], ['rows', 8, 0, 'top', 1]);
});

test('Pictures can be made equal in the ways of PureRef', () => {
  const same = (size, of) => { const { rects } = arrange(collage({ size })); const all = rects.map(of); return Math.max(...all) / Math.min(...all) < 1.02; };
  assert.deepEqual([same('height', (r) => r.h), same('width', (r) => r.w), same('size', (r) => Math.max(r.w, r.h)), same('area', (r) => r.w * r.h), same('scale', (r) => r.w * r.h)], [true, true, true, true, false]);
  // Packed closely, and about as wide as asked for.
  for (const [size] of SIZES) {
    for (const [shape, low, high] of [['wide', 1.1, 2.6], ['square', 0.7, 1.4], ['tall', 0.4, 0.95]]) {
      const k = collage({ size, shape, gap: 0 });
      const { rects, h } = arrange(k);
      const full = rects.reduce((sum, r) => sum + r.w * r.h, 0) / (k.w * h);
      assert.ok(full > 0.72 && k.w / h > low && k.w / h < high, `${size} ${shape}: ${full.toFixed(2)} full, ${(k.w / h).toFixed(2)}`);
    }
  }
});

test('Pictures go by when they were added, by name, or in any order', () => {
  const ids = (list) => list.map((p) => p.id).join('');
  const mixed = [2, 0, 5, 1, 6, 3, 4].map((i) => SHOTS[i]);
  assert.equal(ids(ordered(mixed, 'addition')), 'abcdefg');
  assert.equal(ids(ordered(ordered(mixed, 'addition'), 'addition')), 'gfedcba'); // Again turns it around.
  assert.equal(ids(ordered([shot('x', 1, 1), shot('b', 1, 1)].map((p, i) => ({ ...p, n: i + 1, name: ['Shot 10', 'shot 9'][i] })), 'name')), 'bx');
  assert.deepEqual([...ordered(mixed, 'random')].sort((a, b) => a.n - b.n), SHOTS);
  // One from before there were these choices.
  const { size, shape, ...early } = collage({ layout: 'side' });
  const read = c.readItems([{ ...early, pictures: early.pictures.map(({ n, name, ...p }) => p) }])[0];
  assert.deepEqual([read.size, read.shape, read.inside.map((p) => p.n)], ['height', 'wide', [1, 2, 3, 4, 5, 6, 7]]);
});

const request = (id, more) => ({ ...c.makeRequest({ x: 0, y: 0 }), id, name: id, ...more });
test('A task request is fulfilled by a task, and open again without it', () => {
  const task = { ...makeTask('Model the tower'), id: 't' };
  const board = addTask(emptyMain(), task);
  const items = [image('a', 0, 0), request('r', { task: task.key }), request('s'), wire('w', 'a', 'r')];
  const now = checked(items, tasksByKey(board));
  assert.equal(now, items);
  assert.deepEqual(openIn(now).map((i) => i.id), ['s']);
  assert.deepEqual(['r', 's'].map((id) => flagOf(flowOf(withEnds(now)), id)), ['done', 'ready']);
  // Renamed or moved it is still the same one. Deleted, or taken back with undo, it is not there any more.
  assert.equal(checked(items, tasksByKey(updateNode(board, 't', { name: 'Tower' }))), items);
  const lost = checked(items, tasksByKey(removeTask(board, 't')));
  assert.deepEqual(openIn(lost).map((i) => [i.id, Boolean(i.isLost)]), [['r', true], ['s', false]]);
  assert.equal(flagOf(flowOf(withEnds(lost)), 'r'), 'todo'); // Its concept is not done.
  assert.equal(checked(items, null), items); // Not known yet.
  // A copy asks for a task of its own.
  assert.equal(c.copied(items, ids('r')).items.at(-1).task, undefined);
});

test('Open requests are listed per department, and give a task what it needs', () => {
  const asked = request('r', { name: 'Tower', about: 'Tall', doneWhen: 'It has two floors', askedBy: 'Mika', departments: ['art3d', 'code'], priority: 'high', due: '2027-02-01' });
  const items = [image('a', 0, 0), part('p', { id: 'a' }), asked, request('s', { departments: ['art3d'], priority: 'urgent' }), request('u'), wire('w', 'p', 'r'), wire('x', 'a', 'r')];
  assert.deepEqual(openPerDepartment(items).map(({ department, requests }) => [department, requests.map((r) => r.id).join('')]), [['art3d', 'sr'], ['code', 'r'], [null, 'u']]);
  const made = taskFor(asked, items, 'code');
  assert.deepEqual([made.name, made.department, made.priority, made.due], ['Tower', 'code', 'high', '2027-02-01']);
  assert.match(made.description, /^Tall\nDone when: It has two floors\nConcept: Untitled item \(a\), a\nAsked by Mika$/);
  assert.match(messageOf(asked, items), /^Task request for 3D art, Code: Tower\nTall\n/);
  // What is kept comes back the same, and what makes no sense does not.
  assert.deepEqual(c.readItems(JSON.parse(JSON.stringify(items))).find((i) => i.id === 'r'), asked);
  const [bad] = c.readItems([{ ...asked, departments: [1, 'art3d', '<b>'], priority: 'now', due: 'soon', task: {} }]);
  assert.deepEqual([bad.departments, bad.priority, bad.due, bad.task], [['art3d'], undefined, undefined, undefined]);
  const tasks = tasksByKey(['Sky', 'Paint the tower', 'Tower'].reduce((b, name) => addTask(b, makeTask(name)), emptyMain()));
  assert.equal(matching(tasks, '', 'Tower').at(-1).name, 'Sky');
  assert.deepEqual(matching(tasks, 'pain').map((t) => t.name), ['Paint the tower']);
});

test('A collage can be taken apart and put together again, and every picture keeps its marks', () => {
  const set = (kind, id) => ({ ...c.makeSet(kind, { x: 0, y: 0 }), id });
  const k = edited([inside('k', ['i1', 100, 100], ['i2', 100, 100])], ['k'], (all) => [...all, part('p', { id: 'i2' })])[0];
  const items = [k, image('a', 0, 0), part('q', { id: 'k' }), set('spread', 's'), set('gather', 'g'), text('t', 0, 0), text('u', 0, 0),
    wire('1', 'k', 's'), wire('2', 's', 'g', { fromPin: 'i2' }), wire('3', 'a', 'g'), wire('4', 's', 't', { fromPin: 'i2' }), wire('5', 's', 'u', { fromPin: 'i1' })];
  const shown = (id, all = items) => picturesIn(all, id).map((o) => [o.id, o.n]);
  assert.deepEqual([shown('s'), shown('g')], [[['i1', 1], ['i2', 2]], [['i2', 1], ['a', 2]]]);
  assert.deepEqual(shown('g', items.map((i) => (i.id === 'g' ? { ...i, order: ['a'] } : i))), [['a', 2], ['i2', 1]]);
  assert.deepEqual(picturesIn(items, 'g').map((o) => partsFor(o).map((i) => i.id).join()), ['p', '']);
  // What comes after a picture waits for that one.
  const done = edited(items, ['k'], (all) => c.patched(all, ids('p'), { status: 'done' }));
  const flow = flowOf(withEnds(done));
  assert.deepEqual(['t', 'u', 's'].map((id) => flagOf(flow, id)), ['ready', 'todo', 'progress']);
  assert.deepEqual(tidied(items), items);
  assert.deepEqual(c.readItems(own(items)), items);
  // One image of a collage can go in directly too, but not one of its items.
  const bare = withEnds(items.filter((i) => i.kind !== 'wire'));
  const problem = (from, to, pin, all = bare) => wireProblem(all, { id: from, pin }, { id: to });
  assert.equal(problem('k', 'g', 'i1'), null);
  assert.deepEqual(shown('g', [...bare, wire('9', 'k', 'g', { fromPin: 'i1' })]), [['i1', 1]]);
  assert.deepEqual([problem('t', 'g'), problem('q', 'g'), problem('a', 's'), problem('s', 'g'), problem('k', 'g', 'p'), problem('k', 's', 'i1')].map(Boolean), [true, true, true, true, true, true]);
  assert.deepEqual([problem('k', 'g'), problem('a', 'g'), problem('k', 's'), problem('g', 's'), problem('g', 't')], [null, null, null, null, null]);
  // Without the picture, its item and the wires from its pin go too.
  const less = edited(items, ['k'], (all) => c.removed(all, ids('i2')));
  assert.deepEqual([find(less, 'k').inside.length, find(less, '2'), find(less, '4')], [1, undefined, undefined]);
  assert.ok(find(less, 'q') && find(less, '5'));
  // Copies show the pictures of the copy.
  const twice = c.copied(items, ids('k', 's', 'g')).items;
  const [k2, s2, g2] = ['collage', 'spread', 'gather'].map((kind) => twice.findLast((i) => i.kind === kind));
  assert.deepEqual([shown(s2.id, twice), shown(g2.id, twice)], [k2.inside.filter((i) => i.kind === 'image').map((i) => [i.id, i.n]), [[k2.inside[1].id, 1]]]);
  assert.match(problem('g', 's', undefined, withEnds(items)), /already/);
  assert.match(problem('g2', 'g', undefined, withEnds([...items.filter((i) => i.id !== '1' && i.id !== '2'), set('gather', 'g2'), wire('8', 's', 'g2', { fromPin: 'a' }), wire('9', 'g', 's')])), /loop/);
  // Without the split node, what came after an image comes straight from that one.
  assert.deepEqual(edited(items, [], (all) => c.removed(bridged(all, ids('s')), ids('s'))).filter((i) => i.to === 't').map((i) => [i.from, i.fromPin]), [['k', 'i2']]);
});
