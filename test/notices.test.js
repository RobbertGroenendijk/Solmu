import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/lib/graph.js';
import { asRequest, boardOf } from '../src/lib/board.js';
import * as read from '../src/lib/read.js';
import * as layout from '../src/lib/layout.js';
import { mailLink, markSent, noticeOf, noticeText, settle, toggleTrigger, waitingNotices } from '../src/lib/notices.js';
import { downstreamOf } from '../src/lib/notify.js';
import { contactsIn, readEmail } from '../src/lib/people.js';
import { buildScene } from '../src/lib/scene.js';
import { keyFor } from '../src/lib/keys.js';
import { mark, raw, t, offBoard, onBoard } from './helpers.js';

const n = (id, ...when) => ({ id, kind: 'notify', when, people: [{ name: 'Ann', email: 'ann@studio.com' }] });
const start = (tasks, wires, id = 'A') => read.readGraph({ ...raw(tasks, wires), id });
const listOf = (board) => g.subTasks({ inside: board }).map((n) => asRequest(board, n.id));
const settled = (graphs) => listOf(settle(boardOf(graphs)));
/** Marks tasks one after another, as edits do. */
const run = (graphs, ...steps) => steps.reduce((list, [path, flag, i = 0]) => settled(
  onBoard(list).map((top, j) => offBoard(i === j ? mark(top, path, flag) : top)),
), settled(graphs));
const said = (graphs, id = 'n') => noticeOf(onBoard(graphs)[0], id)?.changes.map((s) => `${s.name} ${s.wire.seen}>${s.flag}`) || [];
const two = (...when) => [start([t('a'), t('b'), n('n', ...when)], [['a', 'n'], ['b', 'n']])];

test('on change collects every change until it is sent', () => {
  let list = run(two('change'));
  assert.deepEqual(said(list), []); // A new wire starts from how things are.
  list = run(list, ['a', 'progress'], ['a', 'done'], ['b', 'progress']);
  assert.deepEqual(said(list), ['a ready>done', 'b ready>progress']);
  assert.equal(waitingNotices(boardOf(list)).length, 1);
  list = listOf(markSent(boardOf(list), onBoard(list)[0], 'n'));
  assert.deepEqual(said(list), []);
  assert.deepEqual(said(run(list, ['a', 'progress'])), ['a done>progress']);
  // Back to how it was before anything was sent.
  assert.deepEqual(said(run(two('change'), ['a', 'progress'], ['a', 'todo'])), []);
});

test('each trigger only picks up its own changes', () => {
  assert.deepEqual(said(run(two('done'), ['a', 'progress'], ['b', 'blocked'])), []);
  assert.deepEqual(said(run(two('done'), ['a', 'progress'], ['a', 'done'])), ['a progress>done']);
  assert.deepEqual(said(run(two('blocked', 'cut'), ['a', 'blocked'], ['b', 'cut'])), ['a ready>blocked', 'b ready>cut']);
  assert.deepEqual(said(run(two('progress'), ['a', 'progress'], ['a', 'done'])), []);
  // Done again after it was reopened is news again.
  let list = run(two('done'), ['a', 'done']);
  list = listOf(markSent(boardOf(list), onBoard(list)[0], 'n'));
  assert.deepEqual(said(run(list, ['a', 'progress'], ['a', 'done'])), ['a progress>done']);
});

test('on all complete waits for everything', () => {
  let list = run(two('all'), ['a', 'done']);
  assert.deepEqual(said(list), []);
  list = run(list, ['b', 'done']);
  assert.match(noticeText(onBoard(list)[0], 'n').text, /^R: everything is done\n\n- a is done\.\n- b is done\. It was awaiting\.$/);
  assert.equal(said(run(two('all'), ['a', 'done'], ['b', 'cut'])).length, 1); // What was cut does not count.
});

test('changes that follow from other work count too', () => {
  const chain = [start([t('a'), t('b'), n('n', 'ready')], [['a', 'b'], ['b', 'n']])];
  const list = run(chain, ['a', 'done']);
  assert.equal(noticeText(onBoard(list)[0], 'n').subject, 'R: b can start');
  const cut = run([start([t('a'), t('b'), n('n', 'blocked')], [['a', 'b'], ['b', 'n']])], ['a', 'cut']);
  assert.match(noticeText(onBoard(cut)[0], 'n').text, /b is blocked, because “a” was cut\. It was to do\./);
});

test('it works with sub-tasks, inside tasks and through merge nodes', () => {
  const inner = [start([t('a', [t('x'), n('n', 'done')], [['x', 'n']]), t('b'), n('m', 'done')], [['a/x', 'm'], ['b', 'a/n']])];
  const list = run(inner, ['a/x', 'done'], ['b', 'done']);
  assert.deepEqual(said(list, 'm'), ['x ready>done']);
  assert.equal(waitingNotices(boardOf(list)).length, 2);
  const inside = g.networkOf(onBoard(list)[0], 'a');
  assert.equal(noticeOf(inside, 'n').changes.length, 2);
  assert.equal(waitingNotices(markSent(boardOf(list), inside, 'n')).length, 1);
  const other = [
    start([{ id: 'm', kind: 'merge', source: keyFor('B/z') }, n('n', 'done')], [['m', 'n']]), start([t('z')], [], 'B'),
  ];
  assert.deepEqual(said(run(other, ['z', 'done', 1])), ['z ready>done']);
});

test('a notify node is not work', () => {
  const [top] = onBoard(two('change'));
  assert.equal(g.leafTasks(top).length, 2);
  assert.match(g.wireProblem(top, 'n', 'a'), /only listens/);
  assert.match(g.wireProblem(top, 'request', 'n'), /no status/);
  assert.deepEqual(downstreamOf(top, 'a'), []);
  const x = Object.fromEntries(layout.arrange(top).nodes.map((node) => [node.id, node.x]));
  assert.ok(x.n > x.a && x.n === x.done);
  assert.ok(buildScene(top).loose.some((l) => l.from.key === 'a' && l.to.key === 'done'));
  assert.equal(g.flagOf(mark(mark(top, 'a', 'done'), 'b', 'done'), 'done'), 'done');
});

test('saving and reading keeps what was seen and who to tell', () => {
  const list = run(two('done', 'cut'), ['a', 'done']);
  const again = [read.readGraph(JSON.parse(JSON.stringify(list[0])))];
  assert.deepEqual(said(again), ['a ready>done']);
  const node = g.nodeOf(again[0], 'n');
  assert.deepEqual(node.when, ['done', 'cut']);
  assert.equal(node.people[0].email, 'ann@studio.com');
  assert.deepEqual(contactsIn(again).map((p) => p.name), ['Ann']);
});

test('triggers and mail links', () => {
  assert.deepEqual(toggleTrigger(['change'], 'done'), ['done']);
  assert.deepEqual(toggleTrigger(['done', 'cut'], 'change'), ['change']);
  assert.deepEqual(toggleTrigger(['done'], 'done'), ['done']);
  assert.equal(readEmail('a@b.co, c@d.co'), null);
  assert.equal(readEmail(' a@b.co '), 'a@b.co');
  assert.equal(mailLink(['a?cc=x@b.co', 'c@d.co'], { subject: 'A & B', text: 'x\ny' }), 'mailto:a%3Fcc%3Dx@b.co,c@d.co?subject=A%20%26%20B&body=x%0D%0Ay');
});
