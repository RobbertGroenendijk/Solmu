import test from 'node:test';
import assert from 'node:assert/strict';
import { setFlag } from '../src/lib/graph.js';
import { downstreamOf, messageFor } from '../src/lib/notify.js';
import { sampleGraphs } from '../src/lib/sample.js';

const [model] = sampleGraphs();

test('finds the nodes directly after a node, but not the done node', () => {
  assert.deepEqual(downstreamOf(model, 'model').map((d) => d.node.id).sort(), ['anim', 'code']);
  assert.deepEqual(downstreamOf(model, 'code'), []);
});

test('the message says what changed and what it means', () => {
  assert.match(messageFor(model, 'concept'), /Final sheet is in progress\. Final model is waiting on Final sheet\./);
  const after = setFlag(model, 'concept', 'sheet', 'done');
  assert.equal(messageFor(after, 'concept'), [
    'Make a character model: update from Character concept (Concept art)',
    '',
    'Character model (3D art)',
    '- Final sheet is done. Final model is ready to start.',
    '- Final sheet is done. Textures is ready to start.',
  ].join('\n'));
  assert.match(messageFor(setFlag(model, 'concept', 'sheet', 'blocked'), 'concept'), /Final sheet is blocked\. Final model is waiting/);
  assert.match(messageFor(model, 'request'), /^New request: Make a character model/);
});
