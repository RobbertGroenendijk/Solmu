import test from 'node:test';
import assert from 'node:assert/strict';
import { downstreamOf, messageFor } from '../src/lib/notify.js';
import { graph, levelOf, mark, t } from './helpers.js';

const named = (task, name, department) => ({ ...task, name, department });
const model = (() => {
  const g = graph([
    named(t('concept', [named(t('shape', 'done'), 'Sketches'), named(t('sheet', [named(t('art', 'progress'), 'Line art'), named(t('review'), 'Review', 'design')], [['art', 'review']]), 'Final sheet')]), 'Character concept', 'concept'),
    named(t('model', [named(t('block', 'done'), 'Blockout'), named(t('final'), 'Final model'), named(t('textures'), 'Textures')]), 'Character model', 'art3d'),
    named(t('anim'), 'Animations', 'animation'),
    named(t('code'), 'Add to the game', 'code'),
  ], [['request', 'concept'], ['concept/shape', 'model/block'], ['concept/sheet', 'model/final'], ['concept/sheet', 'model/textures'], ['model/block', 'anim'], ['model', 'code'], ['code', 'done']]);
  return { ...g, nodes: g.nodes.map((n) => (n.kind === 'request' ? { ...n, name: 'Make a character model' } : n)) };
})();
const targets = (g, id) => downstreamOf(g, id).map((d) => d.node.id).sort();

test('finds the tasks directly after a task, but not the done node', () => {
  assert.deepEqual(targets(model, 'model'), ['anim', 'code']);
  assert.deepEqual(targets(model, 'code'), []);
});

test('the last work inside a task reaches what comes after that task', () => {
  const sheet = levelOf(model, 'concept/sheet/review');
  assert.deepEqual(targets(sheet, 'art'), ['review']);
  assert.deepEqual(targets(sheet, 'review'), ['model']);
  assert.deepEqual(targets(levelOf(model, 'concept/sheet'), 'sheet'), ['model']);
  assert.match(messageFor(sheet, 'review'), /^Make a character model: update from Review \(Game design\)\n\nCharacter model \(3D art\)\n- Final sheet is in progress\. Final model still needs Final sheet\./);
});

test('the message says what changed and what it means', () => {
  const after = mark(mark(model, 'concept/sheet/art', 'done'), 'concept/sheet/review', 'done');
  assert.equal(messageFor(after, 'concept'), [
    'Make a character model: update from Character concept (Concept art)',
    '',
    'Character model (3D art)',
    '- Final sheet is done. Final model can start now.',
    '- Final sheet is done. Textures can start now.',
  ].join('\n'));
  assert.match(messageFor(mark(model, 'concept/sheet', 'cut'), 'concept'), /Final sheet is cut\. Final model is blocked\./);
  assert.match(messageFor(model, 'request'), /^New request: Make a character model/);
});
