import test from 'node:test';
import assert from 'node:assert/strict';

const saved = {};
globalThis.localStorage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; }, removeItem: (k) => { delete saved[k]; } };
const { load, save, forget } = await import('../src/lib/storage.js');
const p = await import('../src/lib/projects.js');
const d = await import('../src/lib/departments.js');
const { projectFile, readProjectFile } = await import('../src/lib/files.js');
const { addTask, makeTask } = await import('../src/lib/graph.js');
const names = (doc) => doc.board.nodes.filter((n) => n.kind === 'work').map((n) => n.name);

test('What was there before projects is the first project', () => {
  assert.deepEqual(p.loadProjects(), { open: 'main', projects: [{ id: 'main', name: 'My project', departments: null }] });
  const mine = { board: addTask(load().board, makeTask('Mine')), path: [] };
  assert.ok(save(mine));
  assert.ok(saved['solmu:v3']);
  assert.ok(names(load()).includes('Mine'));
});

test('Projects have boards of their own, and start empty', () => {
  const made = p.makeProject('Two');
  assert.equal(save({ board: load().board, path: [] }, made.id), false); // Not in the list
  p.changeProjects((a) => ({ ...a, projects: [...a.projects, made] }));
  assert.deepEqual(names(load(made.id)), []);
  assert.ok(save({ board: addTask(load(made.id).board, makeTask('Other')), path: [] }, made.id));
  assert.deepEqual(names(load(made.id)), ['Other']);
  assert.ok(!names(load()).includes('Other'));
  forget(made.id);
  assert.deepEqual(names(load(made.id)), []);
  assert.ok(names(load()).includes('Mine'));
});

test('A damaged list falls back to the first project', () => {
  for (const text of ['{', '{}', '{"projects":[]}', '{"projects":[{"id":"a b"}]}', 'null']) {
    saved['solmu:projects'] = text;
    assert.equal(p.loadProjects().projects[0].id, 'main', text);
  }
  saved['solmu:projects'] = JSON.stringify({ open: 'gone', projects: [{ id: 'x' }, { id: 'x' }] });
  assert.deepEqual(p.loadProjects(), { open: 'x', projects: [{ id: 'x', name: '', departments: null }] });
});

test('A project uses all departments, or some', () => {
  const all = d.currentDepartments().map((x) => x.id);
  const some = p.toggleDepartment(p.makeProject('A'), 'audio', all);
  assert.equal(some.departments.length, all.length - 1);
  assert.equal(p.toggleDepartment(some, 'audio', all).departments, null);
  d.useOnly(some.departments);
  assert.ok(!d.departments().some((x) => x.id === 'audio'));
  assert.equal(d.departmentOf('audio').name, 'Audio'); // Tasks that have it keep it.
  d.useOnly(null);
});

test('Departments are saved, and removed ones still have a name', () => {
  const made = { ...d.makeDepartment(), name: 'Lighting' };
  d.setDepartments([...d.allDepartments(), made].map((x) => (x.id === 'qa' ? { ...x, isRemoved: true } : x)));
  d.reloadDepartments();
  assert.equal(d.departmentOf(made.id).name, 'Lighting');
  assert.equal(d.departmentOf('qa').name, 'QA');
  assert.ok(!d.departments().some((x) => x.id === 'qa'));
  assert.equal(d.departmentOf('nothing').name, 'Other');
});

test('A project file brings its departments along', () => {
  const own = d.currentDepartments().at(-1);
  const board = addTask(load().board, { ...makeTask('Lamp'), department: own.id });
  const file = JSON.parse(JSON.stringify(projectFile({ name: 'Game', departments: [own.id] }, board)));
  d.setDepartments(d.allDepartments().filter((x) => x.id !== own.id));
  assert.equal(d.departmentOf(own.id).name, 'Other');
  const read = readProjectFile(file);
  d.learnDepartments(read.departments);
  assert.equal(d.departmentOf(own.id).name, 'Lighting');
  assert.deepEqual([read.name, read.uses], ['Game', [own.id]]);
  assert.throws(() => readProjectFile({ nodes: [], wires: [] }));
  d.learnDepartments('nonsense');
});

test('Departments with the earlier, softer colours get the new ones', () => {
  saved['solmu:departments'] = JSON.stringify([{ id: 'design', name: 'Design', color: '#b9a7dc' }, { id: 'mine', name: 'Mine', color: '#123456' }]);
  d.reloadDepartments();
  assert.deepEqual(d.allDepartments().map((x) => x.color), [d.COLORS[0], '#123456']);
  assert.equal(new Set(d.COLORS).size, 16);
});
