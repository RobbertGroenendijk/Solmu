import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mainWith } from '../src/lib/board.js';
import { toDay, workDay } from '../src/lib/dates.js';
import { addTimes, refreshExamples, resetExamples, taskPrint } from '../src/lib/examples.js';
import { approvalFor, tidyApprovals } from '../src/lib/approval-tasks.js';
import * as g from '../src/lib/graph.js';
import { readGraph } from '../src/lib/read.js';
import { sampleGraphs } from '../src/lib/sample.js';
import { CHARTS, DEPARTMENTS, FLAGS, PRIORITIES } from '../src/config.js';
import { outlookOf } from '../src/lib/outlook.js';
import { chartsOf } from '../src/lib/progress.js';
import { dueOf, fillTimes, lateIn, withoutTime } from '../src/lib/schedule.js';

const before = () => readGraph(JSON.parse(readFileSync(new URL('./examples-before-dates.json', import.meta.url))));
const milestones = (board) => g.boardsOf(board).flatMap((x) => x.nodes).filter((n) => n.kind === 'milestone').length;
const mine = g.makeTask('Mine');

test('Untouched examples are replaced, in place and with their wires', () => {
  let board = g.updateNode(g.addTask(before(), mine), 'example-2-attack', { x: 720, y: 48 });
  board = g.addWire(board, 'example-1-character/model', mine.id);
  const next = refreshExamples(board);
  assert.equal(milestones(next), 3);
  assert.deepEqual([g.nodeOf(next, 'example-2-attack').x, g.nodeOf(next, 'example-2-attack').inside.auto], [720, false]);
  assert.ok(next.wires.some((w) => w.from === 'example-1-character/model' && w.to === mine.id));
  assert.equal(g.nodeOf(next, mine.id), g.nodeOf(board, mine.id));
  assert.equal(refreshExamples(next), next);
});

test('Untouched examples from saves before the main board are replaced too', () => {
  const text = readFileSync(new URL('./examples-before-dates.json', import.meta.url), 'utf8')
    .replace(/"estimate":[\d.]+/g, '"estimate":null').replaceAll('"id":"start"', '"id":"request"').replaceAll('"from":"start"', '"from":"request"');
  assert.equal(milestones(refreshExamples(readGraph(JSON.parse(text)))), 3);
});

test('Changed examples are kept, whatever was changed', () => {
  const changes = [{ status: 'done' }, { name: 'Other' }, { estimate: 99 }, { due: '2027-01-08' }, { priority: 'low' }, { owner: { name: 'Anna', slack: '' } }];
  for (const patch of changes) {
    const board = g.editInside(before(), ['example-1-character', 'concept'], (x) => g.updateNode(x, 'sheet', patch));
    assert.equal(g.nodeOf(refreshExamples(board), 'example-1-character'), g.nodeOf(board, 'example-1-character'), JSON.stringify(patch));
  }
});

test('Resetting replaces changed examples, brings back deleted ones, and leaves the rest alone', () => {
  let board = g.addTask(before(), mine);
  board = g.updateNode(board, 'example-1-character', { name: 'Changed', inside: null });
  board = g.removeTask(board, 'example-3-nodes');
  const next = resetExamples(board);
  assert.equal(milestones(next), 4);
  assert.equal(g.nodeOf(next, 'example-1-character').name, 'Make a character model');
  assert.equal(g.nodeOf(next, mine.id).name, 'Mine');
  assert.ok(!g.hasLoop(next));
  assert.equal(resetExamples(next).nodes.length, next.nodes.length);
});

test('Resetting never leaves a loop', () => {
  // Without its merge node the attack does not wait for the character, so this wire is allowed.
  let board = g.editInside(before(), ['example-2-attack'], (x) => g.removeTask(x, x.nodes.find((n) => n.kind === 'merge').id));
  board = g.addWire(board, 'example-2-attack', 'example-1-character');
  assert.ok(board.wires.some((w) => w.from === 'example-2-attack' && w.to === 'example-1-character'));
  assert.ok(!g.hasLoop(resetExamples(board)));
});

test('The examples show a task and a milestone that are late, on any day of the week', () => {
  const board = mainWith(sampleGraphs());
  assert.deepEqual(lateIn(board).map((l) => l.id), ['demo', 'vfx']);
  assert.ok(dueOf(g.boardOf(board, 'example-2-attack'), 'vfx').late >= 1);
  assert.ok(toDay(g.nodeOf(g.boardOf(board, 'example-3-nodes'), 'date').due) === workDay(Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5), 15));
  assert.equal(taskPrint(g.nodeOf(board, 'example-1-character')), null);
});

test('Changed examples without estimates get them, and what someone filled in stays', () => {
  const text = readFileSync(new URL('./examples-before-dates.json', import.meta.url), 'utf8').replace(/"estimate":[\d.]+/g, '"estimate":null');
  let board = g.addTask(readGraph(JSON.parse(text)), mine);
  board = g.editInside(board, ['example-1-character'], (x) => g.updateNode(x, 'portrait', { status: 'progress', estimate: 99 }));
  const next = addTimes(board);
  assert.deepEqual(withoutTime(next).map((t) => t.id), [mine.id]);
  const portrait = g.nodeOf(g.boardOf(next, 'example-1-character'), 'portrait');
  assert.deepEqual([portrait.estimate, portrait.status], [99, 'progress']);
});

test('Filling in estimates reaches sub-tasks, and only what has none', () => {
  const text = readFileSync(new URL('./examples-before-dates.json', import.meta.url), 'utf8').replace(/"estimate":[\d.]+/g, '"estimate":null');
  const board = readGraph(JSON.parse(text));
  const full = fillTimes(board, 8);
  assert.ok(withoutTime(board).length > 20);
  assert.equal(withoutTime(full).length, 0);
  const inside = g.boardOf(board, 'example-1-character');
  assert.equal(withoutTime(fillTimes(inside, 8)).length, 0);
  assert.equal(fillTimes(full, 40), full);
});

test('Together the examples show everything that can be on a board', () => {
  const board = mainWith(sampleGraphs());
  const all = g.boardsOf(board).flatMap((x) => x.nodes.map((n) => ({ ...n, flag: g.flagOf(x, n.id), graph: x })));
  const has = (what, list, wanted) => assert.deepEqual(wanted.filter((v) => !list.includes(v)), [], what);
  has('kinds', all.map((n) => n.kind), ['work', 'start', 'done', 'merge', 'combine', 'split', 'milestone', 'approval', 'chart', 'notify']);
  has('statuses', all.filter((n) => n.kind === 'work').map((n) => n.flag), FLAGS.map((f) => f.id));
  has('priorities', all.map((n) => n.priority || 'normal'), PRIORITIES.map((p) => p.id));
  has('charts', all.flatMap((n) => chartsOf(n)).map((c) => c.view), CHARTS.map((c) => c.id));
  has('scopes', all.flatMap((n) => chartsOf(n)).map((c) => c.scope), ['before', 'wired', 'inside']);
  has('departments', all.map((n) => n.department), DEPARTMENTS.map((d) => d.id));
  has('fields', all.flatMap((n) => Object.keys(n).filter((k) => n[k])), ['description', 'owner', 'jira', 'estimate', 'spent', 'due', 'comments', 'history', 'forApproval', 'approved', 'approvals', 'need', 'doneBy', 'run', 'payload', 'gets']);
  has('milestones', all.filter((n) => n.kind === 'milestone').map((n) => outlookOf(n.graph, n.id).state), ['fine', 'short']);
  has('dots', all.filter((n) => n.forApproval).map((n) => approvalFor(n.graph, n.key)?.isApproved), [true, false]);
  has('boxes', g.boardsOf(board).flatMap((x) => x.boxes || []).map((b) => `${b.kind} ${b.opacity} ${b.align}`), ['group 25 left', 'group 0 center', 'note 100 left']);
  has('approvals', all.filter((n) => n.kind === 'approval').map((n) => n.flag), ['progress', 'ready', 'done']);
  assert.ok(all.some((n) => n.owner?.slack) && all.some((n) => n.when?.includes('all')) && all.some((n) => n.sources?.length === 1));
  // Nobody is told something that is not so.
  const tasks = g.boardOf(board, 'example-4-tasks');
  assert.deepEqual(['ready', 'early', 'after', 'blocked'].map((id) => g.flagOf(g.boardOf(tasks, 'states'), id)), ['ready', 'ready', 'blocked', 'blocked']);
  assert.equal(outlookOf(tasks, 'demo').state, 'short');
  assert.ok(outlookOf(tasks, 'demo').unknown > 0);
  assert.equal(tidyApprovals(board), board);
});
