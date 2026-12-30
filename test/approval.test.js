import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import * as a from '../src/lib/approval.js';
import { changesBetween } from '../src/lib/history.js';
import { readGraph } from '../src/lib/read.js';
import { makeTemplate } from '../src/lib/templates.js';
import { graph, mark, t } from './helpers.js';

const [ANNA, BEN, CLEO] = ['anna', 'ben', 'cleo'].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }));
const node = (approvers, need = null, by = []) => ({ ...g.makeApproval(), id: 'ok', approvers, need, ...(by.length ? { approvals: by.map((id) => ({ id, at: '2027-01-04T10:00:00.000Z' })) } : {}) });
const board = (approval) => { const base = graph([t('one'), t('two')], []); return g.addWire(g.addWire({ ...base, nodes: [...base.nodes, approval] }, 'one', 'ok'), 'ok', 'two'); };
const flags = (x) => ['one', 'ok', 'two'].map((id) => g.flagOf(x, id)).join(' ');
const approve = (x, id) => g.updateNode(x, 'ok', a.withApproval(g.nodeOf(x, 'ok'), id));

test('What comes after an approval waits for the work and for the people', () => {
  let x = board(node([ANNA, BEN]));
  assert.equal(flags(x), 'ready todo todo');
  assert.deepEqual(g.needs(x, 'two'), ['one', 'Approval']);
  x = mark(x, 'one', 'done');
  assert.equal(flags(x), 'done ready todo');
  assert.deepEqual(g.needs(x, 'two'), ['Approval']);
  assert.deepEqual(g.toApprove(x).map((p) => p.id), ['ok']);
  x = approve(x, 'anna');
  assert.equal(flags(x), 'done ready todo');
  assert.equal(flags(approve(x, 'ben')), 'done done ready');
  assert.deepEqual(g.toApprove(approve(x, 'ben')), []);
});

test('All of them, some of them, or nobody', () => {
  const is = (...args) => a.isApproved(node(...args));
  assert.deepEqual([is([ANNA, BEN], 1, ['ben']), is([ANNA, BEN, CLEO], 2, ['ben']), is([ANNA, BEN, CLEO], 2, ['ben', 'cleo']), is([ANNA], 5, ['anna'])], [true, false, true, true]);
  assert.deepEqual([is([]), is([], 1), is([ANNA], null, ['stranger'])], [false, false, false]);
  assert.equal(a.ruleOf(node([ANNA, BEN, CLEO], 2)), '2 of Anna, Ben or Cleo have to approve this.');
  assert.equal(a.ruleOf(node([ANNA, BEN])), 'Anna and Ben both have to approve this.');
  assert.equal(a.ruleOf(node([ANNA, BEN], 1)), 'Anna or Ben has to approve this.');
});

test('You are found by your account in a team, and by your name without one', () => {
  const n = node([ANNA, BEN]);
  assert.equal(a.youIn(n, { id: 'ben', name: 'x' }, true).id, 'ben');
  assert.equal(a.youIn(n, { id: 'x', name: 'Ben' }, true), undefined); // Anyone can call themselves Ben.
  assert.equal(a.youIn(n, { id: 'x', name: ' ben ' }, false).id, 'ben');
  assert.equal(a.youIn(node([{ id: 'q', name: '' }]), { id: 'x', name: '' }, false), undefined);
});

test('Work that is opened again has to be approved again', () => {
  const done = approve(mark(board(node([ANNA])), 'one', 'done'), 'anna');
  assert.equal(g.tidyApprovals(done), done);
  const open = g.tidyApprovals(mark(done, 'one', 'progress'));
  assert.equal(g.nodeOf(open, 'ok').approvals, undefined);
  assert.equal(flags(mark(open, 'one', 'done')), 'done ready todo');
  // Something new that comes before it counts too, and so does a cut.
  assert.equal(g.nodeOf(g.tidyApprovals(mark(done, 'one', 'cut')), 'ok').approvals, undefined);
  assert.equal(flags(mark(done, 'one', 'cut')), 'cut blocked blocked');
});

test('Reading an approval trusts nothing, and a template starts without them', () => {
  const raw = { ...node([ANNA, ANNA, { id: '../x', name: 'No' }, null]), need: -1, approvals: [{ id: 'anna', at: 'nonsense' }, { id: 'ben', at: '2027-01-04T10:00:00.000Z' }, null] };
  const read = g.nodeOf(readGraph(board(raw)), 'ok');
  assert.deepEqual([read.approvers, read.need, read.approvals], [[ANNA], null, undefined]);
  const again = readGraph(board(node([ANNA, BEN], 1, ['ben'])));
  assert.deepEqual(readGraph(JSON.parse(JSON.stringify(again))), again);
  const { task } = makeTemplate({ ...g.makeTask('T'), inside: again });
  assert.equal(task.inside.nodes.find((n) => n.kind === 'approval').approvals, undefined);
});

test('The history has who approves and who approved', () => {
  const before = board(node([ANNA]));
  const main = (x) => ({ ...x, id: g.MAIN });
  const told = [...changesBetween(main(before), main(approve(g.updateNode(before, 'ok', { approvers: [ANNA, BEN] }), 'anna'))).values()].flat();
  assert.deepEqual(told.map((c) => [c.what, c.from, c.to]), [['approvers', 'Anna has to approve this.', 'Anna and Ben both have to approve this.'], ['approvals', null, 'Anna']]);
});
