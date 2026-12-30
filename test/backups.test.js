import test from 'node:test';
import assert from 'node:assert/strict';

const saved = {};
globalThis.localStorage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = String(v); }, removeItem: (k) => { delete saved[k]; } };
const b = await import('../src/lib/backups.js');
const g = await import('../src/lib/graph.js');
const { load, save } = await import('../src/lib/storage.js');
const { changeProjects, makeProject } = await import('../src/lib/projects.js');
const { fromTemplate, loadTemplates, makeTemplate, saveTemplates } = await import('../src/lib/templates.js');
const { openShared, readShared } = await import('../src/lib/shared.js');
const { graph, t } = await import('./helpers.js');

const template = () => {
  const inside = graph([{ ...t('a', 'done'), spent: 5, due: '2027-01-04', estimate: 8 }, { ...t('b'), owner: { name: 'Anna', slack: null } }], [['a', 'b']]);
  const key = inside.nodes.find((n) => n.id === 'a').key;
  return makeTemplate({ ...g.makeTask('Hero'), status: 'progress', inside: { ...inside, nodes: [...inside.nodes, { ...g.makeMerge([key]), id: 'm' }] } });
};

test('A template is a task as new, with keys of its own every time', () => {
  assert.ok(saveTemplates([template()]));
  const [read] = loadTemplates();
  assert.equal(read.name, 'Hero');
  const [one, two] = [fromTemplate(read), fromTemplate(read)];
  const a = one.inside.nodes.find((n) => n.id === 'a');
  assert.deepEqual([one.status, a.status, a.due, a.spent, a.estimate], ['todo', 'todo', null, undefined, 8]);
  assert.equal(one.inside.nodes.find((n) => n.id === 'b').owner.name, 'Anna');
  assert.deepEqual(one.inside.nodes.find((n) => n.id === 'm').sources, [a.key]);
  const keys = (x) => [x.key, ...x.inside.nodes.map((n) => n.key)].filter(Boolean);
  assert.equal(new Set([...keys(one), ...keys(two)]).size, keys(one).length * 2);
  assert.notEqual(one.id, two.id);
  saved['solmu:templates'] = '[{"id":"x"},null,7]';
  assert.deepEqual(loadTemplates(), []);
});

test('A backup has every project, department and template', () => {
  saveTemplates([template()]);
  const two = makeProject('Two');
  changeProjects((all) => ({ ...all, projects: [...all.projects, two] }));
  save({ board: g.addTask(load(two.id).board, g.makeTask('Mine')), path: [] }, two.id);
  const file = JSON.parse(JSON.stringify(b.makeBackup()));
  assert.ok(b.isBackup(file) && !b.isBackup({ board: {} }));
  const back = b.readBackup(file);
  assert.deepEqual(back.projects.map((p) => p.name), ['My project', 'Two']);
  assert.ok(back.projects[1].board.nodes.some((n) => n.name === 'Mine'));
  assert.equal(back.templates.length, 1);
  assert.throws(() => b.readBackup({ kind: 'solmu-backup', projects: [] }));
});

test('It asks when there are changes that no backup has for long enough', () => {
  const day = (n) => new Date(Date.UTC(2027, 0, n));
  assert.equal(b.isBackupDue(b.backupState(), 7, day(30)), false);
  b.noteChange(day(1));
  b.noteChange(day(5)); // The first one counts.
  assert.deepEqual([6, 8].map((n) => b.isBackupDue(b.backupState(), 7, day(n))), [false, true]);
  assert.equal(b.isBackupDue(b.backupState(), 0, day(20)), false);
  b.askLater(day(8));
  assert.deepEqual([8, 9].map((n) => b.isBackupDue(b.backupState(), 7, day(n))), [false, true]);
  b.noteBackup(day(10));
  assert.equal(b.isBackupDue(b.backupState(), 7, day(28)), false);
  assert.equal(b.backupState().last, day(10).toISOString());
});

test('Another store can take the place of the browser', async () => {
  const kept = new Map();
  await openShared({ open: async () => { kept.set('solmu:projects', JSON.stringify({ open: 'q', projects: [{ id: 'q', name: 'From elsewhere' }] })); }, read: (k) => kept.get(k) ?? null, write: (k, v) => kept.set(k, v), remove: (k) => kept.delete(k), listen: () => () => {} });
  assert.ok(save({ board: g.addTask(load('q').board, g.makeTask('Shared')), path: [] }, 'q'));
  assert.ok(load('q').board.nodes.some((n) => n.name === 'Shared') && readShared('solmu:v3:q'));
  assert.ok(!Object.values(saved).some((v) => v.includes('Shared')));
  await openShared();
});
