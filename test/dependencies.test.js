import test from 'node:test';
import assert from 'node:assert/strict';
import { canLink, dependsOn, keyFrom, neededBy } from '../src/lib/dependencies.js';
import * as g from '../src/lib/graph.js';
import { mainWith } from '../src/lib/board.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { graph, levelOf, onMain, t } from './helpers.js';

const said = (list) => list.map((d) => `${d.id}${d.wire ? '' : '*'}`).join(' ');

test('Direct dependencies, on both sides', () => {
  const x = graph([t('a'), t('b'), t('c')], [['a', 'b'], ['b', 'c'], ['start', 'a'], ['c', 'done']]);
  assert.equal(said(dependsOn(x, 'b')), 'a');
  assert.equal(said(neededBy(x, 'b')), 'c');
  assert.equal(said(dependsOn(x, 'a')), ''); // The start is not work
  assert.equal(said(neededBy(x, 'c')), '');
});

test('What is behind a combine node counts, but a milestone stands for itself', () => {
  const x = graph([t('a'), t('b'), { id: 'both', kind: 'combine' }, t('c'), { id: 'm', kind: 'milestone' }, t('d')],
    [['a', 'both'], ['b', 'both'], ['both', 'c'], ['c', 'm'], ['m', 'd']]);
  assert.equal(said(dependsOn(x, 'c')), 'both a* b*');
  assert.equal(said(neededBy(x, 'a')), 'both c*');
  assert.equal(said(dependsOn(x, 'd')), 'm');
});

test('A sub-task also waits for what the task around it waits for', () => {
  const x = graph([t('a'), t('b', [t('b1'), t('b2')], [['b1', 'b2']]), t('c')], [['a', 'b'], ['b', 'c'], ['a', 'b/b2']]);
  const inside = levelOf(x, 'b/b1');
  assert.equal(said(dependsOn(inside, 'b1')), 'a*');
  assert.equal(said(dependsOn(inside, 'b2')), 'b1 a');
  assert.equal(said(neededBy(inside, 'b1')), 'b2 c*');
  assert.equal(said(neededBy(x, 'a')), 'b b2');
  // The wire it names is the one to remove, on the board it is on.
  const { wire, path } = dependsOn(inside, 'b2')[1];
  assert.equal(said(dependsOn(levelOf(g.editInside(x, path, (v) => g.removeWire(v, wire.id)), 'b/b2'), 'b2')), 'b1 a*');
});

test('Merge nodes lead to other boards', () => {
  const a = graph([t('x')]);
  const { key } = a.nodes.find((n) => n.id === 'x');
  const [one, two] = onMain([{ ...a, id: 'a' }, { ...graph([{ id: 'm', kind: 'merge', sources: [key] }, t('y')], [['m', 'y']]), id: 'b' }]);
  assert.equal(said(neededBy(one, 'x')), 'y*');
  assert.equal(said(dependsOn(two, 'y')), 'm');
});

test('Only what makes sense can be linked, and everything offered works', () => {
  const x = graph([t('a', [t('a1'), t('a2')]), t('b'), t('c')], [['a', 'b'], ['b', 'c']]);
  const names = (id, side, level = x) => canLink(level, id, side).map((o) => o.id).join(' ');
  assert.equal(names('b', 'in'), 'a1 a2'); // a is wired already, and c comes later
  assert.equal(names('c', 'in'), 'a a1 a2');
  assert.equal(names('a', 'in'), '');
  assert.equal(names('a', 'out'), 'c');
  assert.equal(names('a1', 'out', levelOf(x, 'a/a1')), 'a2 b c');

  const main = mainWith(sampleGraphs());
  for (const level of g.boardsOf(main)) {
    for (const node of level.nodes.filter((n) => n.kind === 'work')) {
      for (const side of ['in', 'out']) {
        const mine = keyFrom(level, node.id);
        const offered = new Set(canLink(level, node.id, side).map((o) => o.at));
        for (const other of g.boardsOf(main).flatMap((b) => b.nodes.filter((n) => ['work', 'milestone'].includes(n.kind)).map((n) => keyFrom(b, n.id)))) {
          const [from, to] = side === 'in' ? [other, mine] : [mine, other];
          assert.equal(offered.has(other), !g.wireProblem(main, from, to), `${from} to ${to}`);
        }
      }
    }
  }
});
