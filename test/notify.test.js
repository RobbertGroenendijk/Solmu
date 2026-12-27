import test from 'node:test';
import assert from 'node:assert/strict';
import { readGraph, setFlag } from '../src/lib/graph.js';
import { downstreamOf, messageFor } from '../src/lib/notify.js';

const task = (id, name, status = 'todo') => ({ id, name, status });
const model = readGraph({
  nodes: [
    { id: 'request', kind: 'request', name: 'Make a character model' },
    { id: 'concept', name: 'Character concept', department: 'concept', tasks: [task('shape', 'Sketches', 'done'), task('sheet', 'Final sheet', 'progress')] },
    { id: 'model', name: 'Character model', department: 'art3d', tasks: [task('block', 'Blockout', 'done'), task('final', 'Final model'), task('textures', 'Textures')] },
    { id: 'anim', name: 'Animations', department: 'animation', tasks: [task('rig', 'Rig')] },
    { id: 'code', name: 'Add to the game', department: 'code', tasks: [task('import', 'Import')] },
    { id: 'done', kind: 'done', name: 'Done' },
  ],
  wires: [
    ['request', 'concept'], ['concept/shape', 'model/block'], ['concept/sheet', 'model/final'], ['concept/sheet', 'model/textures'],
    ['model/block', 'anim/rig'], ['model', 'code/import'], ['code', 'done'],
  ].map(([from, to]) => ({ from, to })),
});

test('finds the nodes directly after a node, but not the done node', () => {
  assert.deepEqual(downstreamOf(model, 'model').map((d) => d.node.id).sort(), ['anim', 'code']);
  assert.deepEqual(downstreamOf(model, 'code'), []);
});

test('the message says what changed and what it means', () => {
  assert.match(messageFor(model, 'concept'), /Final sheet is in progress\. Final model still needs Final sheet\./);
  const after = setFlag(model, 'concept', 'sheet', 'done');
  assert.equal(messageFor(after, 'concept'), [
    'Make a character model: update from Character concept (Concept art)',
    '',
    'Character model (3D art)',
    '- Final sheet is done. Final model can start now.',
    '- Final sheet is done. Textures can start now.',
  ].join('\n'));
  assert.match(messageFor(setFlag(model, 'concept', 'sheet', 'blocked'), 'concept'), /Final sheet is blocked\. Final model still needs/);
  assert.match(messageFor(model, 'request'), /^New request: Make a character model/);
});
