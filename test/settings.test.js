import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, snapAll } from '../src/lib/layout.js';
import { SETTINGS, defaults, loadSettings } from '../src/lib/settings.js';
import { graph, t } from './helpers.js';

const withStored = (stored) => {
  globalThis.localStorage = { getItem: (key) => stored[key] ?? null };
  return loadSettings();
};

test('every setting has an id of its own and a default that exists', () => {
  const usual = defaults();
  assert.equal(new Set(SETTINGS.map((s) => s.id)).size, SETTINGS.length);
  assert.ok(SETTINGS.every((s) => s.options.some((o) => o.id === usual[s.id])));
  // These hold the work itself.
  assert.ok(!SETTINGS.some((s) => ['v1', 'v2', 'v3', 'backup', 'backups', 'examples', 'projects', 'departments', 'templates', 'me', 'folds', 'example-times'].includes(s.id)));
});

test('stored settings are used, and unknown ones ignored', () => {
  assert.deepEqual(withStored({}), defaults());
  assert.deepEqual(withStored({ 'solmu:snap': 'off', 'solmu:grid-size': '40', 'solmu:wires': 'wavy' }), { ...defaults(), snap: 'off', 'grid-size': '40' });
});

test('auto layout follows the grid size and the space between cards', () => {
  const top = graph([t('a'), t('b'), t('c'), t('d')], [['a', 'b'], ['a', 'c'], ['a', 'd']]);
  for (const step of [10, 20, 40]) {
    for (const space of ['compact', 'normal', 'wide']) {
      assert.ok(arrange(top, { b: { w: 264, h: 93 } }, step, space).nodes.every((n) => n.x % step === 0 && n.y % step === 0));
    }
  }
  const width = (space) => arrange(top, {}, 0, space).nodes.find((n) => n.id === 'done').x;
  assert.ok(width('compact') < width('normal') && width('normal') < width('wide'));
  assert.deepEqual(snapAll({ nodes: [{ x: 31, y: -9 }] }, 10).nodes[0], { x: 30, y: -10 });
});
