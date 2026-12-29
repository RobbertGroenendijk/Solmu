import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyGraph } from '../src/lib/graph.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { fingerprint, isSameWork, load } from '../src/lib/storage.js';

const withSaved = (doc, where = 'solmu:v2', had = null) => {
  globalThis.localStorage = { getItem: (key) => (doc && key === where ? JSON.stringify(doc) : key === 'solmu:examples' ? had : null) };
  return load();
};

test('starts with the examples', () => {
  assert.deepEqual(withSaved(null).graphs.map((g) => g.id), sampleGraphs().map((g) => g.id));
});

test('changed old examples and own requests survive an update of the examples', () => {
  const mine = emptyGraph('Mine');
  const changed = { ...emptyGraph('Changed'), id: 'example-model' };
  const doc = withSaved({ graphs: [changed, mine], current: mine.id }, 'solmu:v1');
  const names = doc.graphs.map((g) => g.nodes[0].name);
  assert.deepEqual(names.slice(-2), ['Changed', 'Mine']);
  assert.equal(doc.graphs.length, 5);
  assert.equal(doc.current, mine.id);
  assert.notEqual(doc.graphs[3].id, 'example-model');
  assert.deepEqual(withSaved(doc).graphs.map((g) => g.id), doc.graphs.map((g) => g.id)); // Only once.
});

test('a new layout does not count as a change', () => {
  const [graph] = sampleGraphs();
  const moved = { ...graph, auto: false, nodes: graph.nodes.map((n) => ({ ...n, x: n.x + 5 })) };
  assert.equal(fingerprint(moved), fingerprint(graph));
});

test('the example of every node is added once', () => {
  const [character, attack] = sampleGraphs();
  const ids = (doc) => doc.graphs.map((g) => g.id);
  const before = { graphs: [character, attack], current: attack.id };
  assert.deepEqual(ids(withSaved(before)), [character.id, attack.id, 'example-3-nodes']);
  assert.equal(withSaved(before).current, attack.id);
  assert.deepEqual(ids(withSaved(before, 'solmu:v2', 'nodes')), [character.id, attack.id]); // Deleted since.
  // Without the other example, its merge node follows a request that is there.
  const mine = emptyGraph('Mine');
  const alone = withSaved({ graphs: [mine], current: mine.id });
  const source = alone.graphs[1].nodes.find((n) => n.kind === 'merge').sources[0];
  assert.equal(source, alone.graphs[0].nodes[0].key);
});

test('one request that cannot be read leaves the others alone, and a copy is kept', () => {
  const mine = emptyGraph('Mine');
  const saved = {};
  const text = JSON.stringify({ graphs: [mine, { nodes: [null], wires: [] }], current: mine.id });
  globalThis.localStorage = { getItem: (key) => (key === 'solmu:v2' ? text : null), setItem: (key, value) => { saved[key] = value; } };
  const doc = load();
  assert.ok(doc.graphs.some((g) => g.id === mine.id));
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
  const graphs = sampleGraphs();
  assert.ok(isSameWork(graphs, JSON.parse(JSON.stringify(graphs))));
  assert.ok(!isSameWork(graphs, graphs.slice(1)));
});

test('an untouched example of every node makes way for the new one', () => {
  const [character] = sampleGraphs();
  const old = JSON.parse(readFileSync(new URL('./example-2-nodes.json', import.meta.url)));
  assert.deepEqual(withSaved({ graphs: [character, old], current: old.id }, 'solmu:v2', 'nodes').graphs.map((g) => g.id), [character.id, 'example-3-nodes']);
  const mine = { ...old, nodes: old.nodes.map((n) => ({ ...n, name: `${n.name}!` })) };
  assert.deepEqual(withSaved({ graphs: [character, mine], current: mine.id }, 'solmu:v2', 'nodes').graphs.map((g) => g.id), [character.id, old.id]);
});
