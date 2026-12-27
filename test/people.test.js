import test from 'node:test';
import assert from 'node:assert/strict';
import { find, ownerOf, updateNode, updateTask } from '../src/lib/graph.js';
import { messageFor } from '../src/lib/notify.js';
import { initials, peopleIn, readOwner, readProfile, renamed, reprofiled } from '../src/lib/people.js';
import { sampleGraphs } from '../src/lib/sample.js';

const team = 'https://studio.slack.com/team/U1H63D8SZ';
const org = 'https://studio.enterprise.slack.com/user/@W1H63D8SZ';

test('reads Slack profiles and nothing else', () => {
  assert.equal(readProfile(` ${team}?x=1 `), team);
  assert.equal(readProfile(org), org);
  assert.equal(readProfile('U99999999', team), 'https://studio.slack.com/team/U99999999');
  assert.equal(readProfile('W99999999', org), 'https://studio.enterprise.slack.com/user/@W99999999');
  for (const bad of ['', null, 'U99999999', 'Anna', 'javascript:alert(1)', 'https://studio.slack.com.example/team/U1H63D8SZ', 'https://studio.slack.com/archives/C123']) {
    assert.equal(readProfile(bad), null, String(bad));
  }
  assert.deepEqual(readOwner({ name: ' Anna ', slack: 'javascript:alert(1)' }), { name: 'Anna', slack: null });
  assert.equal(readOwner({ name: ' ' }), null);
});

test('a profile stays with its person', () => {
  const anna = { name: 'Anna Smit', slack: team };
  assert.equal(renamed(anna, 'Anna Smit', [anna]), anna);
  assert.deepEqual(renamed(anna, 'Ben', [anna]), { name: 'Ben', slack: null });
  assert.equal(renamed(null, 'anna smit', [anna]), anna);
  assert.equal(renamed(anna, '', [anna]), null);
  assert.equal(initials('Anna van der Smit'), 'AS');
  assert.equal(initials('ben'), 'B');
});

test('a profile can be filled in before the name', () => {
  const anna = { name: 'Anna', slack: team };
  assert.equal(reprofiled(null, team, [anna]), anna);
  const nameless = reprofiled(null, team, []);
  assert.deepEqual(nameless, { name: '', slack: team });
  assert.deepEqual(readOwner(nameless), nameless);
  assert.deepEqual(renamed(nameless, 'Ben', []), { name: 'Ben', slack: team });
  assert.equal(reprofiled(nameless, null, []), null);
  assert.deepEqual(reprofiled(anna, null, []), { name: 'Anna', slack: null });
  assert.equal(initials(''), '@');
});

test('tasks fall back to the owner of their node, and messages name them', () => {
  const [model] = sampleGraphs();
  const anna = { name: 'Anna', slack: team };
  let graph = updateNode(model, 'model', { owner: anna });
  graph = updateTask(graph, 'model', 'textures', { owner: { name: 'Ben', slack: null } });
  assert.equal(ownerOf(graph, 'model/final').name, 'Anna');
  assert.equal(ownerOf(graph, 'model/textures').name, 'Ben');
  assert.equal(find(graph, 'model/final').task.owner, null);
  assert.deepEqual(peopleIn([graph]).map((p) => p.name), ['Anna', 'Ben']);
  assert.match(messageFor(graph, 'concept'), /Character model \(3D art\)\nFor Anna and Ben\n- /);
});
