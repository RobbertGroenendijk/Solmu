import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyGraph } from '../src/lib/graph.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { fingerprint, load } from '../src/lib/storage.js';

const withSaved = (doc, where = 'solmu:v2') => {
  globalThis.localStorage = { getItem: (key) => (doc && key === where ? JSON.stringify(doc) : null) };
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
  assert.equal(doc.graphs.length, 4);
  assert.equal(doc.current, mine.id);
  assert.notEqual(doc.graphs[2].id, 'example-model');
  assert.deepEqual(withSaved(doc).graphs.map((g) => g.id), doc.graphs.map((g) => g.id)); // Only once.
});

test('a new layout does not count as a change', () => {
  const [graph] = sampleGraphs();
  const moved = { ...graph, auto: false, nodes: graph.nodes.map((n) => ({ ...n, x: n.x + 5 })) };
  assert.equal(fingerprint(moved), fingerprint(graph));
});
