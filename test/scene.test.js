import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import { messageFor } from '../src/lib/notify.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { HEAD, buildScene, hasNested } from '../src/lib/scene.js';
import { flags, graph, levelOf, mark, t } from './helpers.js';

const deep = () => graph([
  t('a', [t('x', [t('p'), t('q')], [['start', 'p'], ['p', 'q'], ['q', 'done']]), t('y')], [['x', 'y']]),
  t('b'),
], [['a/x/q', 'b']]);

test('without boards in place there are only cards', () => {
  const s = buildScene(deep());
  assert.deepEqual(s.cards.map((c) => c.key), ['start', 'a', 'b', 'done']);
  assert.equal(s.frames.length, 0);
});

test('with boards in place, every task with sub-tasks is a frame around them', () => {
  const s = buildScene(deep(), { expanded: true });
  assert.deepEqual(s.cards.map((c) => c.key).sort(), ['a/x/p', 'a/x/q', 'a/y', 'b', 'done', 'start']);
  assert.deepEqual(s.frames.map((f) => f.key), ['a', 'a/x']);
  // The ends of a nested board are the sides of its frame.
  const line = (from, to) => s.wires.some((w) => `${w.from.key}|${w.from.side}` === from && `${w.to.key}|${w.to.side}` === to);
  assert.ok(line('a/x|in', 'a/x/p|in') && line('a/x/q|out', 'a/x|out') && line('a/x|out', 'a/y|in') && line('a/x/q|out', 'b|in'));
  const inner = s.wires.find((w) => w.from.key === 'a/x/p');
  assert.deepEqual(g.pathOf(inner.graph), ['a', 'x']);
});

test('nothing overlaps and everything stays in its frame', () => {
  for (const top of [deep(), ...sampleGraphs()]) {
    for (const align of ['top', 'center', 'bottom']) {
      const sizes = Object.fromEntries(buildScene(top, { expanded: true }).cards.map((c, i) => [c.key, { w: 264, h: 90 + (i % 4) * 45 }]));
      const s = buildScene({ ...top, align }, { expanded: true, sizes, step: 20 });
      const boxes = [...s.cards.map((c) => ({ ...c, ...sizes[c.key] })), ...s.frames];
      const holds = (a, b) => b.key.startsWith(`${a.key}/`);
      for (const a of boxes) for (const b of boxes) {
        if (a === b || holds(b, a)) continue;
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        const within = b.x > a.x && b.y >= a.y + HEAD && b.x + b.w < a.x + a.w && b.y + b.h < a.y + a.h;
        assert.ok(holds(a, b) ? within : apart, `${align}: ${a.key} and ${b.key}`);
      }
    }
  }
  assert.equal(hasNested(graph([t('a')])), false);
});

test('wires can lead to work at any depth', () => {
  const top = deep();
  assert.equal(flags(top, 'b'), 'todo');
  assert.deepEqual(g.needs(top, 'b'), ['q']);
  assert.equal(flags(mark(mark(top, 'a/x/p', 'done'), 'a/x/q', 'done'), 'b', 'a/y'), 'ready ready');
  assert.match(g.wireProblem(top, 'b', 'a/x/p'), /loop/);
  assert.equal(g.wireProblem(top, 'b', 'a/y'), null);
  const into = g.addWire(graph([t('b', 'progress'), t('a', [t('x', [t('p')])])]), 'b', 'a/x/p');
  assert.equal(flags(into, 'a/x/p'), 'todo');
  assert.deepEqual(g.sourcesOf(levelOf(into, 'a/x/p'), 'p').map((s) => [s.name, s.path]), [['b', []]]);
  assert.match(messageFor(into, 'b'), /p still needs b\./);
  // Between two tasks that share an outer task, the wire is kept in there.
  const shared = g.addWire(top, 'a/y', 'a/x/p');
  assert.equal(shared, top); // Would be a loop: x comes before y.
  const inside = g.addWire(graph([t('a', [t('x', [t('p')]), t('y')])]), 'a/x/p', 'a/y');
  assert.equal(inside.wires.length, 0);
  assert.deepEqual(g.find(inside, 'a').inside.wires.map((w) => `${w.from}>${w.to}`), ['x/p>y']);
  assert.equal(g.cutReason(mark(top, 'a/x', 'cut'), 'b'), '“x” was cut');
  assert.equal(g.editInside(top, ['a', 'x'], (x) => g.removeTask(x, 'q')).wires.length, 0);
});

test('faint lines know which node they come from, to take its colour', () => {
  const top = graph([t('a', 'progress'), t('b', [t('x')])]);
  const sources = (scene) => scene.loose.map((l) => l.source);
  assert.deepEqual(sources(buildScene(top)), ['start', 'a', 'start', 'b']);
  assert.ok(buildScene(top, { expanded: true }).loose.every((l) => l.graph.nodes.some((n) => n.id === l.source)));
});
