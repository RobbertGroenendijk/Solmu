import test from 'node:test';
import assert from 'node:assert/strict';
import { mainWith } from '../src/lib/board.js';
import * as g from '../src/lib/graph.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { findTasks, readSearch } from '../src/lib/search.js';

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

test('patterns match the whole name', () => {
  assert.deepEqual(names('final*').sort(), ['Final animation', 'Final model', 'Final sheet']);
  assert.deepEqual(names('*sheet'), ['Final sheet']);
  assert.deepEqual(names('?ace'), ['Face']);
  assert.deepEqual(names('sheet*'), []);
  assert.deepEqual(names('"final sheet"').slice(0, 1), ['Final sheet']);
});

test('depth takes one level or a range', () => {
  const depths = (text) => [...new Set(findTasks(board, text).map((t) => g.pathOf(t.graph).length + 1))].sort();
  assert.deepEqual(names('depth:1'), ['Make a character model', 'Make an attack', 'How every node works', 'How every task feature works']);
  assert.deepEqual(['depth:2-3', 'depth:4+', 'depth:>3', 'depth:<3', 'depth:<=1', 'depth:2..3', 'level:5'].map(depths), [[2, 3], [4, 5], [4, 5], [1, 2], [1], [2, 3], [5]]);
  assert.match(readSearch('depth:deep').problem, /not a depth/);
});

test('paths go from the main board, and ** is any number of levels', () => {
  assert.deepEqual(names('*attack/*').length, 6);
  assert.deepEqual(names('*attack/'), names('*attack/*'));
  assert.deepEqual(new Set(names('*attack/**')), new Set(names('in:*attack')));
  assert.deepEqual(names('**/final*').sort(), names('final*').sort());
  assert.deepEqual(names('/*/*animation*/jump'), ['Jump']);
});

test('filters can be combined, listed and turned around', () => {
  const all = names('depth:1+').length;
  assert.deepEqual(names('dept:audio depth:2'), ['Character sounds', 'Attack sounds', 'Mix the sound', 'Quest music']);
  assert.equal(names('dept:audio,vfx').length, names('dept:audio').length + names('dept:vfx').length);
  assert.equal(names('-dept:audio').length, all - names('dept:audio').length);
  assert.ok(names('dept:"game design"').includes('Review'));
  assert.deepEqual(names('dept:gamedesign'), names('dept:"game design"'));
  assert.ok(names('status:progress').includes('Props') && !names('status:progress').includes('Lighting'));
  assert.ok(names('is:todo').includes('Lighting') && !names('is:todo').includes('Blockout done'));
  assert.equal(names('owner:none').length + names('owner:anna,ben,cleo').length, all);
  assert.equal(names('has:subtasks').length + names('-has:sub').length, all);
  assert.deepEqual(names('jump dept:code').length, 1);
  assert.equal(names('dept:').length, 0); // Not finished typing.
});

test('unknown filters and odd text do no harm', () => {
  assert.match(readSearch('colour:red').problem, /no filter called “colour”/);
  for (const odd of ['(', '[*', '\\*', '"', '-', ':', 'constructor:x', '//', '***', 'a:b:c', 'depth:-', '-"']) assert.ok(Array.isArray(names(odd)), odd);
});
