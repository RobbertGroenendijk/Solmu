import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from '../src/lib/boxes.js';
import * as g from '../src/lib/graph.js';
import { asFile, importInto, mainWith, readMain } from '../src/lib/board.js';
import { arrange, snapAll } from '../src/lib/layout.js';
import { readGraph } from '../src/lib/read.js';
import { buildScene } from '../src/lib/scene.js';
import { carryOver, fromRows, toRows } from '../src/lib/team/rows.js';
import { graph, offMain, onMain, t } from './helpers.js';

const box = (id, nodes, more) => ({ ...b.makeBox('group', 0, 0, nodes), id, ...more });
const note = (id, x, y) => ({ ...b.makeBox('note', x, y), id });
const five = () => graph(['a', 'b', 'c', 'd', 'e'].map((id) => t(id)), [['a', 'b'], ['b', 'c'], ['a', 'd'], ['d', 'e']]);
const size = { w: 264, h: 160 };
const overlaps = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

test('A node is in one group box, and boxes leave everything else alone', () => {
  let x = b.addBox(b.addBox(five(), box('one', ['a', 'b'])), box('two', ['b', 'c']));
  assert.deepEqual(b.boxesOf(x).map((o) => o.nodes), [['a'], ['b', 'c']]);
  x = b.putIn(x, ['c'], 'one');
  assert.equal(b.groupOf(x, 'c').id, 'one');
  assert.equal(b.groupOf(b.putIn(x, ['c'], null), 'c'), undefined);
  assert.deepEqual([...'abcde'].map((id) => g.flagOf(x, id)), [...'abcde'].map((id) => g.flagOf(five(), id)));
  const empty = b.removeBox(b.removeBox(x, 'one'), 'two');
  assert.ok(!('boxes' in empty) && empty.nodes === x.nodes);
});

test('Auto layout keeps a group box together, and everything else out of it', () => {
  // b and e are far apart by themselves, and c comes after one of them.
  for (const nodes of [['b', 'd'], ['b', 'e'], ['a', 'c'], ['start', 'a'], ['c', 'done'], ['a', 'b', 'c', 'd', 'e']]) {
    for (const [align, step] of [['center', 20], ['top', 0], ['bottom', 20], ['center', 50]]) {
      const x = { ...b.addBox(five(), box('one', nodes)), align };
      const scene = buildScene(x, { sizes: { 'box:one': { h: 90 } }, step });
      const [rect] = scene.boxes;
      for (const c of scene.cards) {
        const card = { ...c, ...size };
        if (nodes.includes(c.key)) assert.ok(c.x > rect.x && c.y >= rect.y + 90 && c.x + 264 < rect.x + rect.w && c.y + 160 < rect.y + rect.h, `${nodes}: ${c.key} is in it`);
        else assert.ok(!overlaps(card, rect), `${nodes}: ${c.key} is outside`);
        if (step && align !== 'bottom') assert.ok(c.x % step === 0 && c.y % step === 0, `${c.key} is on the grid`);
      }
      assert.ok(scene.cards.every((p) => scene.cards.every((q) => p === q || !overlaps({ ...p, ...size }, { ...q, ...size }))));
    }
  }
});

test('Two group boxes never overlap', () => {
  const x = b.addBox(b.addBox(five(), box('one', ['a', 'c'])), box('two', ['b', 'e']));
  const [p, q] = buildScene(x).boxes;
  assert.ok(!overlaps(p, q));
});

test('Without auto layout a box is as large as you make it, and always reaches around its nodes', () => {
  const x = { ...five(), auto: false, nodes: five().nodes.map((n, i) => ({ ...n, x: i * 300, y: 0 })) };
  const at = (more) => { const { x: left, y, w, h } = buildScene(b.addBox(x, box('one', ['a'], more)), { sizes: { 'box:one': { h: 40 } } }).boxes[0]; return [left, y, w, h]; };
  assert.deepEqual(at({ w: 0, h: 0 }), [280, -60, 304, 240]);
  assert.deepEqual(at({ x: 200, y: -200, w: 1000, h: 900 }), [200, -200, 1000, 900]);
  assert.deepEqual(at({ x: 400, y: 0, w: 1000, h: 50 }), [280, -60, 1120, 240]);
});

test('Boxes of sub-tasks show around them when all boards show in place, and comments do not', () => {
  const big = graph([t('big', [t('x'), t('y')], [['x', 'y']]), t('z')], [['big', 'z']]);
  const x = g.editInside(big, ['big'], (i) => b.addBox(b.addBox(i, box('in', ['y'])), note('say', 0, 0)));
  const scene = buildScene(b.addBox(x, box('out', ['big'])), { expanded: true });
  assert.deepEqual(scene.boxes.map((o) => o.key).sort(), ['big/in', 'out']);
  const [frame] = scene.frames;
  const inner = scene.boxes.find((o) => o.key === 'big/in');
  assert.ok(inner.x > frame.x && inner.x + inner.w < frame.x + frame.w && inner.y > frame.y && inner.y + inner.h < frame.y + frame.h);
});

test('Reading boxes trusts nothing, and they come back as they were', () => {
  const x = b.addBox(b.addBox(five(), { ...box('one', ['a']), title: 'T', align: 'right', opacity: 40, line: 0, size: 96 }), { ...note('n', 5, -7), text: 'Two\nlines' });
  assert.deepEqual(readGraph(JSON.parse(JSON.stringify(x))), x);
  const raw = [null, { kind: 'other' }, { id: 'a', kind: 'group', title: 5, color: 'url(x)', x: 'NaN', y: 1e9, w: -5, nodes: ['a', 'gone', 'a'] }, { id: 'q', kind: 'group', color: '#ABCDEF', nodes: ['a', 'b'] }, { id: 'r', kind: 'note', nodes: ['c'] }];
  const [one, two, three] = readGraph({ ...five(), boxes: raw }).boxes;
  assert.notEqual(one.id, 'a'); // A node has that id.
  assert.deepEqual([one.title, one.color, one.x, one.y, one.w, one.nodes], ['', b.BOX_COLORS[0][1], 0, 1e5, 0, ['a']]);
  assert.deepEqual([two.color, two.nodes, three.nodes], ['#ABCDEF', ['b'], []]);
  assert.ok(!('boxes' in readGraph({ ...five(), boxes: 'no' })));
  assert.equal(snapAll(b.addBox(five(), note('n', 7, 13))).boxes[0].y, 20);
});

test('How a box looks', () => {
  const look = (raw) => { const { opacity, line, size: letters, align } = readGraph({ ...five(), boxes: [raw] }).boxes[0]; return [opacity, line, letters, align]; };
  assert.deepEqual([b.makeBox('group', 0, 0).opacity, b.makeBox('note', 0, 0).opacity], [0, 100]);
  assert.deepEqual(look({ kind: 'group', opacity: 101, line: -1, size: '30', align: 'up' }), [0, 2, 18, 'left']);
  // From when a box was filled or not, and a group box had a text.
  assert.deepEqual(look({ kind: 'group', isFilled: true }), [0, 2, 18, 'left']);
  assert.deepEqual([look({ kind: 'note', isFilled: true })[0], look({ kind: 'note', isFilled: false })[0]], [100, 0]);
  assert.equal(readGraph({ ...five(), boxes: [{ kind: 'group', text: 'old' }] }).boxes[0].text, '');
});

test('Exporting and importing takes boxes along, around the same nodes', () => {
  const [inside] = onMain([offMain({ ...b.addBox(b.addBox(five(), box('one', ['a', 'b'])), note('n', 40, 40)), id: 'task' })]);
  const main = g.rootOf(inside);
  const file = JSON.parse(JSON.stringify(asFile(main, 'task')));
  assert.equal(readGraph(file).boxes.length, 2);
  const project = b.addBox(main, { ...box('m', ['task']), title: 'All' });
  const { graph: next, added } = importInto(project, { board: JSON.parse(JSON.stringify(project)) }, project);
  const [, copy] = next.boxes;
  assert.deepEqual([copy.title, copy.nodes], ['All', added]);
  assert.notEqual(copy.id, 'm');
  assert.deepEqual(next.boxes[0].nodes, ['task']);
});

test('Two people can change boxes at the same time', () => {
  const base = readMain(b.addBox(b.addBox({ ...five(), id: g.MAIN }, box('one', ['a'])), note('n', 0, 0))).board;
  assert.deepEqual(readMain(fromRows(toRows(base))).board, base);
  const mine = b.updateBox(base, 'one', { title: 'Mine' });
  const theirs = b.addBox(b.updateBox(base, 'one', { color: '#c84a41' }), note('new', 9, 9));
  const both = carryOver(base, mine, theirs);
  assert.deepEqual([b.boxOf(both, 'one').title, b.boxOf(both, 'one').color, both.boxes.length], ['Mine', '#c84a41', 3]);
  assert.equal(carryOver(base, b.removeBox(base, 'n'), theirs).boxes.length, 2);
});

test('Every colour reads well with the text on it', () => {
  const light = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (p, q) => { const [lo, hi] = [light(p), light(q)].sort((m, n) => m - n); return (hi + 0.05) / (lo + 0.05); };
  for (const [name, color] of b.BOX_COLORS) assert.ok(contrast(color, b.inkOn(color)) >= 4.5 && contrast(color, '#2c2c2c') >= 2.9, name);
  assert.deepEqual([b.inkOn('#ffffff'), b.inkOn('#000000')], ['#1b1b1b', '#ffffff']);
  assert.equal(b.inkOn('#ffffff', 0), '#ffffff'); // It is the board that shows.
});
