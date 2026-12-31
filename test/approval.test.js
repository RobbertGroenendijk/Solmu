import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import * as a from '../src/lib/approval.js';
import { changesBetween } from '../src/lib/history.js';
import { approvalFor, approvalState, tasksFor, tidyApprovals, toApprove, toApproveAlone } from '../src/lib/approval-tasks.js';
import { readGraph, withOwnKeys } from '../src/lib/read.js';
import { makeTemplate } from '../src/lib/templates.js';
import { graph, mark, t } from './helpers.js';

const [ANNA, BEN, CLEO] = ['anna', 'ben', 'cleo'].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }));
const AT = '2027-01-04T10:00:00.000Z';
const node = (approvers, need = null) => ({ ...g.makeApproval(), id: 'ok', approvers, need });
/** one and two come before the approval, and after comes after it. Only one is ticked, unless you say otherwise. */
const board = (approval, ticked = ['one']) => {
  const base = graph(['one', 'two', 'after'].map((id) => ({ ...t(id), forApproval: ticked.includes(id) })), []);
  return [['one', 'ok'], ['two', 'ok'], ['ok', 'after']].reduce((x, [from, to]) => g.addWire(x, from, to), { ...base, nodes: [...base.nodes, approval] });
};
const keyOf = (x, id) => g.nodeOf(x, id).key;
const flags = (x) => ['one', 'ok', 'after'].map((id) => g.flagOf(x, id)).join(' ');
const approve = (x, who, id = 'one') => g.updateNode(x, 'ok', a.withApproval(g.nodeOf(x, 'ok'), who, keyOf(x, id), new Date(AT)));
const dot = (x, id) => { const s = approvalFor(x, keyOf(x, id)); return s && (s.isApproved ? 'green' : 'orange'); };

test('Tasks are approved one by one, and keep their own status', () => {
  let x = board(node([ANNA, BEN]), ['one', 'two']);
  assert.deepEqual([flags(x), dot(x, 'one'), dot(x, 'after')], ['ready todo todo', 'orange', null]);
  assert.deepEqual(toApprove(x), []); // Nothing is finished.
  x = mark(x, 'one', 'review');
  assert.deepEqual([flags(x), toApprove(x)[0].tasks.map((p) => p.id)], ['review ready todo', ['one']]);
  x = approve(approve(x, 'anna'), 'ben');
  assert.deepEqual([flags(x), dot(x, 'one'), dot(x, 'two')], ['review progress todo', 'green', 'orange']);
  x = mark(mark(x, 'one', 'done'), 'two', 'done');
  assert.deepEqual([flags(x), g.needs(x, 'after')], ['done ready todo', ['Approval']]);
  x = approve(approve(x, 'anna', 'two'), 'ben', 'two');
  assert.deepEqual([flags(x), toApprove(x)], ['done done ready', []]);
});

test('Everything before it still has to be done, and without a tick nobody looked at anything', () => {
  const x = approve(mark(board(node([ANNA])), 'one', 'done'), 'anna');
  assert.equal(flags(x), 'done progress todo'); // two is not done, although it needs no approval.
  assert.deepEqual(g.needs(x, 'after'), ['two']);
  assert.equal(flags(mark(x, 'two', 'done')), 'done done ready');
  assert.equal(flags(mark(mark(board(node([ANNA]), []), 'one', 'done'), 'two', 'done')), 'done todo todo');
});

test('All of them, some of them, or nobody', () => {
  const is = (approvers, need, by = []) => a.isApproved({ ...node(approvers, need), approvals: by.map((id) => ({ id, task: 'ABCDEF', at: AT })) }, 'ABCDEF');
  assert.deepEqual([is([ANNA, BEN], 1, ['ben']), is([ANNA, BEN, CLEO], 2, ['ben']), is([ANNA, BEN, CLEO], 2, ['ben', 'cleo']), is([ANNA], 5, ['anna'])], [true, false, true, true]);
  assert.deepEqual([is([], null), is([], 1), is([ANNA], null, ['stranger'])], [false, false, false]);
  assert.equal(a.ruleOf(node([ANNA, BEN, CLEO], 2)), '2 of Anna, Ben or Cleo have to approve each task.');
  assert.equal(a.ruleOf(node([ANNA, BEN])), 'Anna and Ben both have to approve each task.');
});

test('You are found by your account in a team, and by your name without one', () => {
  const n = node([ANNA, BEN]);
  assert.equal(a.youIn(n, { id: 'ben', name: 'x' }, true).id, 'ben');
  assert.equal(a.youIn(n, { id: 'x', name: 'Ben' }, true), undefined); // Anyone can call themselves Ben.
  assert.equal(a.youIn(n, { id: 'x', name: ' ben ' }, false).id, 'ben');
  assert.equal(a.youIn(node([{ id: 'q', name: '' }]), { id: 'x', name: '' }, false), undefined);
});

test('A task that is opened again has to be approved again, and the others stay approved', () => {
  let x = mark(mark(board(node([ANNA]), ['one', 'two']), 'one', 'done'), 'two', 'review');
  x = approve(approve(x, 'anna'), 'anna', 'two');
  assert.equal(tidyApprovals(x), x);
  const left = (y) => (g.nodeOf(tidyApprovals(y), 'ok').approvals || []).map((p) => p.task);
  assert.deepEqual(left(mark(x, 'two', 'done')).length, 2); // From review to done is not opening it again.
  const others = [keyOf(x, 'two')];
  assert.deepEqual([mark(x, 'one', 'progress'), mark(x, 'one', 'cut'), g.updateNode(x, 'one', { forApproval: undefined }), g.removeTask(x, 'one')].map(left), [others, others, others, others]);
  assert.deepEqual(left(g.updateNode(x, 'ok', { approvers: [BEN] })), []);
});

test('Reading an approval trusts nothing, a template starts without them, and a copy keeps them on its own tasks', () => {
  const task = 'ABCDEF';
  const raw = { ...node([ANNA, ANNA, { id: '../x', name: 'No' }, null]), need: -1, approvals: [{ id: 'anna', task, at: 'nonsense' }, { id: 'ben', task, at: AT }, { id: 'anna', at: AT }, { id: 'anna', task: 'no', at: AT }, null] };
  const read = g.nodeOf(readGraph(board(raw)), 'ok');
  assert.deepEqual([read.approvers, read.need, read.approvals], [[ANNA], null, undefined]);
  const again = readGraph(approve(board(node([ANNA, BEN], 1)), 'ben'));
  assert.deepEqual(readGraph(JSON.parse(JSON.stringify(again))), again);
  assert.equal(makeTemplate({ ...g.makeTask('T'), inside: again }).task.inside.nodes.find((n) => n.kind === 'approval').approvals, undefined);
  const copy = withOwnKeys(again, [again]);
  assert.notEqual(keyOf(copy, 'one'), keyOf(again, 'one'));
  assert.equal(g.nodeOf(copy, 'ok').approvals[0].task, keyOf(copy, 'one'));
});

test('The history has who approves and who approved what', () => {
  const before = board(node([ANNA]));
  const main = (x) => ({ ...x, id: g.MAIN });
  const told = [...changesBetween(main(before), main(approve(g.updateNode(before, 'ok', { approvers: [ANNA, BEN] }), 'anna'))).values()].flat();
  assert.deepEqual(told.map((c) => [c.what, c.from, c.to]), [['approvers', 'Anna has to approve each task.', 'Anna and Ben both have to approve each task.'], ['approvals', null, '“one” by Anna']]);
});

// ---- The tasks it is about ----
const tick = (n) => ({ ...n, forApproval: true });
const ap = (id) => ({ ...node([ANNA]), id });
/** The ids of the tasks on an approval node, on a board or inside a task on it. */
const about = (x, id = 'ok') => { const at = g.locate(x, id); return tasksFor(at.graph, at.id).map((p) => p.path.join('/')); };
const wired = (nodes, wires) => { const base = graph(nodes.filter((n) => !n.kind), []); return wires.reduce((x, [from, to]) => g.addWire(x, from, to), { ...base, nodes: [...base.nodes, ...nodes.filter((n) => n.kind)] }); };

test('An approval shows the ticked tasks before it, back to the approval before that', () => {
  const x = wired([tick(t('a')), t('b'), tick(t('c')), tick(t('d')), tick(t('after')), ap('first'), ap('ok'), { ...g.makeCombine(), id: 'both' }],
    [['a', 'first'], ['first', 'b'], ['b', 'c'], ['c', 'both'], ['d', 'both'], ['both', 'ok'], ['ok', 'after']]);
  assert.deepEqual(about(x), ['c', 'd']);
  assert.deepEqual(about(x, 'first'), ['a']);
  assert.deepEqual(about(g.addWire(x, 'a', 'd')).sort(), ['a', 'c', 'd']); // There is also a way around the first one.
  assert.deepEqual(about(g.updateNode(x, 'c', { forApproval: undefined })), ['d']);
});

test('Sub-tasks count one by one, and what was approved inside a task is left out', () => {
  const inside = wired([tick(t('x')), tick(t('y')), t('z'), ap('in')], [['x', 'in'], ['in', 'y'], ['y', 'z']]);
  const x = wired([tick(t('before')), { ...tick(t('big')), inside: { ...inside, id: 'big' } }, tick(t('small', [t('p'), tick(t('q'))])), ap('ok')], [['before', 'big'], ['big', 'ok'], ['small/q', 'ok']]);
  assert.deepEqual(about(x), ['before', 'big', 'big/y', 'small/q']);
  // Inside, the first approval looks further than its own board, and one after it does not.
  assert.deepEqual(about(x, 'big/in'), ['before', 'big/x']);
  const more = g.editInside(x, ['big'], (b) => g.addWire({ ...b, nodes: [...b.nodes, ap('later')] }, 'z', 'later'));
  assert.deepEqual(about(more, 'big/later'), ['big/y']);
});

test('It looks through merge nodes, and the tick is kept', () => {
  const far = tick(t('far', [tick(t('deep'))]));
  const base = wired([far, ap('ok')], []);
  const { key } = g.nodeOf(base, 'far');
  const x = g.addWire({ ...base, nodes: [...base.nodes, { ...g.makeMerge([key]), id: 'm' }] }, 'm', 'ok');
  assert.deepEqual(about(x), ['far', 'far/deep']);
  assert.deepEqual(about(readGraph(JSON.parse(JSON.stringify(x)))), ['far', 'far/deep']);
  const main = { ...x, id: g.MAIN };
  const told = [...changesBetween(main, g.updateNode(main, 'far', { forApproval: undefined })).values()].flat();
  assert.deepEqual(told, [{ what: 'forApproval', from: 'yes', to: null }]);
});

test('A task can be approved by itself, without an approval node', () => {
  const by = a.approveNow(new Date(AT)).approved;
  assert.equal(by.at, AT);
  let x = graph([t('one'), { ...t('big', [t('sub')]), forApproval: true }], []);
  const state = (id) => { const { graph: at, id: own } = g.locate(x, id); const s = approvalState(at, own); return s && (s.isApproved ? 'green' : 'orange'); };
  assert.deepEqual([state('one'), state('big')], [null, 'orange']); // One that has to be approved says so, also without a node.
  assert.deepEqual(toApproveAlone(x), []);
  x = mark(mark(x, 'one', 'done'), 'big/sub', 'review');
  assert.deepEqual(toApproveAlone(x).map((p) => p.id), ['big']);
  x = g.updateNode(g.updateNode(x, 'one', { approved: by }), 'big', { approved: by });
  x = g.editInside(x, ['big'], (b) => g.updateNode(b, 'sub', { approved: by }));
  assert.deepEqual([state('one'), state('big'), state('big/sub'), toApproveAlone(x).length], ['green', 'green', 'green', 0]);
  assert.equal(tidyApprovals(x), x);
  assert.deepEqual(g.nodeOf(readGraph(JSON.parse(JSON.stringify(x))), 'one').approved, by);
  assert.equal(makeTemplate(g.nodeOf(x, 'one')).task.approved, undefined);
  // Opened again, it has to be approved again, and so does what it is in.
  const again = tidyApprovals(mark(x, 'big/sub', 'progress'));
  assert.deepEqual([g.nodeOf(again, 'one').approved, g.nodeOf(again, 'big').approved, g.find(again, 'big/sub').approved], [by, undefined, undefined]);
  const main = { ...x, id: g.MAIN };
  assert.deepEqual([...changesBetween(main, g.updateNode(main, 'one', { approved: undefined })).values()].flat(), [{ what: 'approved', from: by.name || 'someone', to: null }]);
});

test('On an approval node only the people there count', () => {
  const own = a.approveNow().approved;
  const x = mark(board(node([ANNA])), 'one', 'done');
  const y = g.updateNode(x, 'one', { approved: own });
  assert.equal(approvalState(y, 'one').isApproved, false);
  assert.equal(approvalState(approve(y, 'anna'), 'one').isApproved, true);
  assert.deepEqual(toApproveAlone(y), []);
});
