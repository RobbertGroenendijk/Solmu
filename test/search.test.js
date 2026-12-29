import test from 'node:test';
import assert from 'node:assert/strict';
import { mainWith } from '../src/lib/board.js';
import * as g from '../src/lib/graph.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { findTasks } from '../src/lib/search.js';

const board = mainWith(sampleGraphs());
const names = (text, here) => findTasks(board, text, here).map((t) => t.name);

test('search finds tasks on every board, with the closest names first', () => {
  assert.deepEqual(names('jump'), ['Jump', 'Jump']);
  assert.equal(names('final')[0].startsWith('Final'), true);
  assert.deepEqual(findTasks(board, 'material notes')[0].trail, ['Make a character model', 'Character concept', 'Final sheet', 'Colours']);
  assert.deepEqual(names('  '), []);
  assert.deepEqual(names('nothing like this'), []);
});

test('search also looks at the department, owner, key and description', () => {
  const [{ graph, id }] = findTasks(board, 'playtest');
  assert.deepEqual(names(g.nodeOf(graph, id).key.toLowerCase()), ['Playtest']);
  assert.ok(names('audio').includes('Footsteps')); // From the task around it.
  assert.ok(names('photos').includes('Material notes'));
  const owned = g.editInside(board, g.pathOf(graph), (x) => g.updateNode(x, id, { owner: { name: 'Zoë', slack: null } }));
  assert.deepEqual(findTasks(owned, 'zoe').map((t) => t.name), ['Playtest']);
});

test('the name of a board alone does not find everything on it, but narrows a search down', () => {
  assert.deepEqual(names('make an attack'), ['Make an attack']);
  assert.equal(names('attack impact').filter((n) => n === 'Impact').length, 2);
  assert.ok(!names('attack impact').includes('Rough poses'));
});

test('tasks on the open board come first', () => {
  const inside = g.graphsAlong(board, ['example-1-character', 'anim']).at(-1);
  assert.equal(findTasks(board, 'jump', inside)[0].graph.context.id, 'anim');
  assert.equal(findTasks(board, 'jump')[0].graph.context.id, 'controls');
});
