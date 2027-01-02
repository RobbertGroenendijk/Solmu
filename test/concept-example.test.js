import test from 'node:test';
import assert from 'node:assert/strict';
import { CARDS, HUBS } from '../src/apps/concepts/cards.js';
import { exampleItems, hasExample, withExample } from '../src/apps/concepts/example.js';
import { flowOf, tidied, withEnds } from '../src/apps/concepts/flow.js';
import { SHAPES, patched, picturesIn, readItems } from '../src/apps/concepts/items.js';
import { everyOf, keyIn } from '../src/apps/concepts/nest.js';
import { CLIP, SCENES, pictureId } from '../src/apps/concepts/scenes.js';
import { picturesIn as shownOn } from '../src/apps/concepts/sets.js';
import { FLAGS } from '../src/config.js';
import { approvalState, tasksFor } from '../src/lib/approval-tasks.js';
import { mainWith } from '../src/lib/board.js';
import { flagOf, locate, tasksByKey } from '../src/lib/graph.js';
import { sampleGraphs } from '../src/lib/sample.js';

const tasks = tasksByKey(mainWith(sampleGraphs()));
const items = withExample([], (key) => tasks.has(key));
const all = everyOf(items);
const has = (what, list, wanted) => wanted.forEach((w) => assert.ok(list.includes(w), `No example has ${what} ${w}`));

test('The example concept graph shows every feature', () => {
  const flow = flowOf(withEnds(items));
  const kinds = all.map((i) => i.kind);
  has('the node', kinds, ['image', 'collage', 'gather', 'spread', 'text', 'request', 'part', 'mark', 'wire', 'group', 'note', 'remark', ...CARDS, ...HUBS]);
  has('the shape', all.filter((i) => i.kind === 'mark').map((i) => i.shape || 'free'), SHAPES.map(([id]) => id));
  const parts = all.filter((i) => i.kind === 'part' || ['image', 'collage', 'text', 'request'].includes(i.kind));
  has('the status', parts.map((i) => flagOf(flow, keyIn(items, i.id))), FLAGS.map((f) => f.id));
  has('the field', all.flatMap((i) => Object.keys(i).filter((k) => i[k] && !(Array.isArray(i[k]) && !i[k].length))), ['about', 'fill', 'department', 'departments', 'forApproval', 'approved', 'approvals', 'order', 'priority', 'due', 'doneWhen', 'askedBy', 'task', 'sources', 'fromPin', 'color', 'width', 'inside', 'versions', 'colors', 'url', 'nodes', 'comments', 'isResolved', 'size', 'time']);
  has('the layout', all.map((i) => i.layout), ['optimal', 'side', 'stack', 'pile']);
  assert.ok(items.some((i) => i.inside?.some((o) => o.inside)), 'No collage is in another one');
  assert.ok(all.some((i) => i.kind === 'part' && !all.some((m) => m.of === i.id)), 'No item is only text');
  ['part', 'remark', 'video'].forEach((kind) => assert.ok(all.some((i) => i.kind === kind && i.comments), `No ${kind} has a comment`));
  const fulfilled = all.filter((i) => i.kind === 'request').map((i) => tasks.has(i.task));
  assert.deepEqual(fulfilled.sort(), [false, true]);
  const dots = parts.filter((i) => i.forApproval || i.approved).map((i) => { const at = locate(flow, keyIn(items, i.id)); return approvalState(at.graph, at.id)?.isApproved; });
  has('the dot', dots, [true, false]);
  assert.equal(tasksFor(flow, 'example-approval').length, 2);
  assert.deepEqual(shownOn(items, 'example-gather').map((p) => p.name), ['Ruin', 'Bridge', 'Night']);
});

test('What the example says is so', () => {
  const flow = flowOf(withEnds(items));
  const flags = (...ids) => ids.map((id) => flagOf(flow, keyIn(items, `example-${id}`)));
  assert.deepEqual(flags('i-done', 'i-review', 'i-progress', 'i-ready', 'i-blocked', 'i-cut'), ['done', 'review', 'progress', 'ready', 'blocked', 'cut']);
  assert.deepEqual(flags('t-tower', 't-river', 't-sky', 't-gold', 'night', 'fulfilled', 'build'), ['todo', 'ready', 'ready', 'blocked', 'ready', 'done', 'todo']);
  // Nothing in it is lost when it is kept and read again.
  assert.deepEqual(tidied(items), items);
  assert.deepEqual(JSON.parse(JSON.stringify(readItems(JSON.parse(JSON.stringify(items))))), JSON.parse(JSON.stringify(items)));
  assert.equal(new Set(all.map((i) => i.id)).size, all.length);
  assert.deepEqual(picturesIn(items).sort(), [CLIP, ...Object.keys(SCENES).map(pictureId)].sort());
});

test('The example can be added to your own work, and made new again', () => {
  const mine = { id: 'mine', kind: 'text', text: 'Mine', x: 50, y: 400, w: 200, h: 60, size: 16, color: '#ffffff', fill: null };
  const wire = { id: 'w', kind: 'wire', from: 'mine', to: 'example-build' };
  const own = withExample([mine]);
  assert.equal(own[0], mine);
  assert.ok(hasExample(own) && !hasExample([mine]));
  assert.ok(own.slice(1).every((i) => i.y === undefined || i.y > 460));
  // Changed, moved, and partly deleted.
  const was = own.find((i) => i.id === 'example-valley');
  const changed = [...patched(own, new Set(['example-valley']), { name: 'Changed', x: was.x + 100 }).filter((i) => i.id !== 'example-moods'), wire];
  const again = withExample(changed);
  const valley = again.find((i) => i.id === 'example-valley');
  assert.deepEqual([valley.name, valley.x], ['Valley at dawn', was.x + 100]);
  assert.ok(again.some((i) => i.id === 'example-moods') && again.includes(wire) && again.includes(mine));
  assert.equal(again.length, own.length + 1);
  assert.equal(exampleItems().find((i) => i.id === 'example-fulfilled').task, undefined); // Without the example tasks.
});
