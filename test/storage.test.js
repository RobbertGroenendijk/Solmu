import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { asFile, mainWith } from '../src/lib/board.js';
import { emptyGraph } from '../src/lib/graph.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { fingerprint, isSameWork, load } from '../src/lib/storage.js';

const withSaved = (doc, where = 'solmu:v2', had = null) => {
  globalThis.localStorage = { getItem: (key) => (doc && key === where ? JSON.stringify(doc) : key === 'solmu:examples' ? had : null) };
  return load();
};

const tasksOf = ({ board }) => board.nodes.filter((n) => n.kind === 'work');
const ids = (doc) => tasksOf(doc).map((n) => n.id);

test('starts with the examples', () => {
  assert.deepEqual(ids(withSaved(null)), sampleGraphs().map((g) => g.id));
});

test('changed old examples and own boards survive an update of the examples', () => {
  const mine = emptyGraph('Mine');
  const changed = { ...emptyGraph('Changed'), id: 'example-model' };
  const doc = withSaved({ graphs: [changed, mine], current: mine.id }, 'solmu:v1');
  const names = tasksOf(doc).map((n) => n.name);
  assert.deepEqual(names.slice(-2), ['Changed', 'Mine']);
  assert.equal(ids(doc).length, 6);
  assert.deepEqual(doc.path, [mine.id]);
  assert.notEqual(ids(doc)[3], 'example-model');
  assert.deepEqual(ids(withSaved(doc, 'solmu:v3')), ids(doc)); // Only once.
});

test('a new layout does not count as a change', () => {
  const [graph] = sampleGraphs();
  const moved = { ...graph, auto: false, nodes: graph.nodes.map((n) => ({ ...n, x: n.x + 5 })) };
  assert.equal(fingerprint(moved), fingerprint(graph));
});

test('the example of every node is added once', () => {
  const [character, attack] = sampleGraphs();
  const before = { graphs: [character, attack], current: attack.id };
  assert.deepEqual(ids(withSaved(before)), [character.id, attack.id, 'example-3-nodes']);
  assert.deepEqual(withSaved(before).path, [attack.id]);
  assert.deepEqual(ids(withSaved(before, 'solmu:v2', 'nodes')), [character.id, attack.id]); // Deleted since.
  // Without the other example, its merge node follows a board that is there.
  const mine = emptyGraph('Mine');
  const alone = withSaved({ graphs: [mine], current: mine.id });
  const source = tasksOf(alone)[1].inside.nodes.find((n) => n.kind === 'merge').sources[0];
  assert.equal(source, tasksOf(alone)[0].key);
});

test('one board that cannot be read leaves the others alone, and a copy is kept', () => {
  const mine = emptyGraph('Mine');
  const saved = {};
  const text = JSON.stringify({ graphs: [mine, { nodes: [null], wires: [] }], current: mine.id });
  globalThis.localStorage = { getItem: (key) => (key === 'solmu:v2' ? text : null), setItem: (key, value) => { saved[key] = value; } };
  const doc = load();
  assert.ok(ids(doc).includes(mine.id));
  assert.equal(doc.unreadable, 1);
  assert.equal(saved['solmu:backup'], text);
  assert.equal(withSaved({ graphs: [mine], current: mine.id }).unreadable, 0);
});

test('every kind of change to an example counts as a change', () => {
  const example = sampleGraphs()[2];
  const changed = (kind, patch) => ({ ...example, nodes: example.nodes.map((n) => (n.kind === kind ? { ...n, ...patch } : n)) });
  for (const other of [changed('notify', { people: [] }), changed('notify', { when: ['done'] }), changed('chart', { view: 'bar' }), changed('merge', { sources: [] })]) {
    assert.notEqual(fingerprint(other), fingerprint(example));
  }
});

test('the same work is recognised after saving and loading', () => {
  const board = mainWith(sampleGraphs());
  assert.ok(isSameWork(board, JSON.parse(JSON.stringify(board))));
  assert.ok(!isSameWork(board, mainWith(sampleGraphs().slice(1))));
});

test('an untouched example of every node makes way for the new one', () => {
  const [character] = sampleGraphs();
  const old = JSON.parse(readFileSync(new URL('./example-2-nodes.json', import.meta.url)));
  assert.deepEqual(ids(withSaved({ graphs: [character, old], current: old.id }, 'solmu:v2', 'nodes')), [character.id, 'example-3-nodes']);
  const mine = { ...old, nodes: old.nodes.map((n) => ({ ...n, name: `${n.name}!` })) };
  assert.deepEqual(ids(withSaved({ graphs: [character, mine], current: mine.id }, 'solmu:v2', 'nodes')), [character.id, old.id]);
});

test('boards from before the main board keep their work, keys and place', () => {
  const graphs = sampleGraphs();
  const doc = withSaved({ graphs, current: graphs[0].id, path: ['concept', 'sheet'] }, 'solmu:v2', 'nodes');
  assert.deepEqual(doc.path, [graphs[0].id, 'concept', 'sheet']);
  graphs.forEach((graph) => assert.deepEqual(asFile(doc.board, graph.id), graph));
  // Saved and loaded in the new form.
  assert.deepEqual(withSaved({ board: doc.board, path: doc.path }, 'solmu:v3'), doc);
});

test('a board on the board that cannot be read leaves the others alone', () => {
  const [a, b] = [emptyGraph('A'), emptyGraph('B')];
  const board = mainWith([a, b]);
  const damaged = { ...board, nodes: board.nodes.map((n) => (n.id === a.id ? { ...n, inside: { nodes: [null], wires: [] } } : n)) };
  const saved = {};
  globalThis.localStorage = { getItem: (key) => (key === 'solmu:v3' ? JSON.stringify({ board: damaged, path: [] }) : null), setItem: (key, value) => { saved[key] = value; } };
  const doc = load();
  assert.deepEqual([ids(doc), doc.unreadable, 'solmu:backup' in saved], [[b.id], 1, true]);
});

test('the example no longer speaks of requests, and what someone wrote stays', () => {
  const old = JSON.stringify(withSaved(null)).replaceAll('Shows every kind of node. Follow the wires to the right to see what each one does.', 'The start of every request. Follow the wires to the right to see what each node does.')
    .replaceAll('"kind":"start"', '"kind":"request"').replaceAll('A basic attack', 'My request, a basic attack');
  assert.match(old, /every request/);
  const text = JSON.stringify(withSaved(JSON.parse(old), 'solmu:v3'));
  assert.doesNotMatch(text, /every request|"kind":"request"/);
  assert.match(text, /My request, a basic attack/);
});
