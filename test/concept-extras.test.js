import test from 'node:test';
import assert from 'node:assert/strict';
import { cornerOf, isNode, partsOf, widthOf } from '../src/apps/concepts/cards.js';
import { mainColorsOf } from '../src/apps/concepts/colors.js';
import { flowOf, tidied, withEnds } from '../src/apps/concepts/flow.js';
import * as c from '../src/apps/concepts/items.js';
import { READY, templateOf, withTemplate } from '../src/apps/concepts/templates.js';
import { inOrder } from '../src/apps/concepts/tidy.js';
import { makeBox } from '../src/lib/boxes.js';
import { flagOf } from '../src/lib/graph.js';
import { findTasks, litBy } from '../src/lib/search.js';

const image = (id, x = 0, y = 0) => ({ id, kind: 'image', src: `s-${id}`, name: id, x, y, w: 200, h: 100 });
const note = (id, x = 0, y = 0, more = {}) => ({ id, kind: 'text', name: id, text: '', size: 16, color: '#ffffff', fill: null, x, y, w: 260, h: 60, ...more });
const wire = (from, to) => ({ id: `${from}-${to}`, kind: 'wire', from, to });
const plain = (v) => JSON.parse(JSON.stringify(v));
const again = (items) => plain(c.readItems(plain(items)));

test('Versions of a picture keep what is marked on it', () => {
  const a = image('a');
  const part = { ...c.makePart(a, '#ff5247'), id: 'p' };
  const mark = { ...c.makeShape('rect', { x: 20, y: 20, w: 40, h: 40 }, part, a, 4), id: 'm' };
  const spot = { ...c.makeRemark(a, { x: 100, y: 50 }), id: 'r' };
  const two = c.withVersions([a, part, mark, spot], 'a', [{ src: 's-high', w: 100, h: 100, name: 'High' }]);
  const now = two.find((i) => i.id === 'a');
  assert.deepEqual([now.src, now.h, now.versions.map((v) => v.src)], ['s-high', 200, ['s-a', 's-high']]);
  assert.deepEqual(two.find((i) => i.id === 'r').y, 100);
  assert.deepEqual(c.picturesIn(two), ['s-high', 's-a']);
  assert.deepEqual(c.showVersion(two, 'a', 's-a').filter((i) => i.id !== 'a'), [part, mark, spot]);
  const one = c.withoutVersion(two, 'a', 's-high').find((i) => i.id === 'a');
  assert.ok(!one.versions && one.src === 's-a' && one.h === 100);
  assert.deepEqual(again(two), plain(two));
  // In another browser the pictures have other ids.
  assert.deepEqual(c.picturesIn(c.withPictures(two, new Map([['s-a', 'x'], ['s-high', 'y']]))), ['y', 'x']);
});

test('Arrows and words belong to an item, and go along with the picture', () => {
  const a = image('a');
  const part = { ...c.makePart(a, '#ff5247'), id: 'p' };
  const arrow = c.makeArrow([10, 10, 500, 60], part, a, 4);
  assert.deepEqual([arrow.shape, arrow.points], ['arrow', [10, 10, 200, 60]]); // It stays on the picture.
  assert.equal(c.makeArrow([10, 10, 12, 11], part, a, 4), null);
  const words = c.makeWords('Two\nlines', { x: 190, y: 90 }, part, a, 20);
  assert.ok(words.points[2] <= 200 && words.points[3] <= 100);
  assert.equal(c.retyped(words, { text: 'One' }).points[3] - words.points[1], 24);
  const items = [a, part, arrow, words];
  assert.deepEqual(again(items), plain(items));
  const large = c.resized(items, 'a', 400);
  assert.equal(large.find((i) => i.shape === 'text').size, 40);
  assert.match(c.pathOf(arrow), /^M10 10L200 60M/);
  assert.ok(!c.isClosed(arrow) && !c.isClosed(words) && c.isClosed({}));
});

test('Comments stay with their node, and are not copied', () => {
  const comments = [{ id: 'c', at: '2027-01-01T10:00:00.000Z', by: { id: 'me', name: 'Me' }, text: 'Hello' }];
  const items = [{ ...image('a'), comments }, { ...c.makeRemark(image('a'), { x: 5, y: 5 }), id: 'r', comments, isResolved: true }, { ...c.makeHub('combine', { x: 0, y: 300 }), id: 'h', comments }];
  assert.deepEqual(again(items), plain(items));
  const { items: more } = c.copied(items, new Set(['a']));
  assert.deepEqual(plain(more.slice(3)).map((i) => [i.kind, i.comments]), [['image', undefined]]);
  assert.equal(c.removed(items, new Set(['a'])).length, 1);
});

test('A group box moves its nodes, and forgets those that are gone', () => {
  const group = { ...makeBox('group', 0, 0, ['a', 'b']), id: 'g' };
  const items = [group, note('a', 20, 80), note('b', 320, 80), note('o', 900, 0)];
  assert.deepEqual(again(items), plain(items));
  const moved = c.moved(items, new Set(['g']), 10, 20);
  assert.deepEqual(moved.map((i) => [i.x, i.y]), [[10, 20], [30, 100], [330, 100], [900, 0]]);
  assert.deepEqual(tidied(c.removed(items, new Set(['b'])))[0].nodes, ['a']);
  assert.equal(c.removed(items, new Set(['g'])).length, 3);
  assert.deepEqual(c.putIn(items, new Set(['o', 'a']), 'g')[0].nodes, ['b', 'o', 'a']);
  assert.deepEqual(c.putIn(items, new Set(['a']), null)[0].nodes, ['b']);
  const { items: all } = c.copied(items, new Set(['g']));
  const copy = all[4];
  assert.ok(all.length === 7 && copy.nodes.every((id) => all.slice(5).some((i) => i.id === id)));
  assert.equal(flowOf(withEnds(items)).nodes.length, 5); // Boxes have no part in how things stand.
});

test('Links only go to websites', () => {
  assert.equal(c.addressIn('example.com/a'), 'https://example.com/a');
  assert.equal(c.addressIn('http://example.com'), 'http://example.com/');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc', 'two words.com', '', 'word']) assert.equal(c.addressIn(bad), '', bad);
  assert.deepEqual(c.readItems([{ ...c.makeLink({ x: 0, y: 0 }), url: 'javascript:alert(1)' }])[0].url, '');
  assert.match(c.playerOf('https://www.youtube.com/watch?v=abcdefghijk&t=3'), /^https:\/\/www\.youtube-nocookie\.com\/embed\/abcdefghijk\?/);
  assert.match(c.playerOf('https://youtu.be/abcdefghijk'), /abcdefghijk/);
  assert.match(c.playerOf('https://vimeo.com/123456'), /player\.vimeo\.com\/video\/123456/);
  for (const no of ['https://youtube.com/@someone', 'https://notyoutube.com/watch?v=abcdefghijk', 'https://example.com', '']) assert.equal(c.playerOf(no), '', no);
});

test('The main colours of a picture', () => {
  const dots = (rgb, n) => Array.from({ length: n }, () => [...rgb, 255]).flat();
  assert.deepEqual(mainColorsOf([...dots([200, 30, 30], 60), ...dots([202, 31, 30], 20), ...dots([20, 40, 200], 30), ...dots([250, 250, 250], 4), 0, 0, 0, 0]), ['#c91e1e', '#1428c8', '#fafafa']);
  assert.deepEqual(mainColorsOf([]), []);
});

test('Search finds concepts, items and what is in collages', () => {
  const a = { ...image('tower'), about: 'On the ridge', department: 'concept' };
  const items = withEnds([a, { id: 'p', kind: 'part', on: 'tower', color: '#ff5247', name: 'Roof', status: 'done', comments: [{ id: 'c', at: '2027-01-01T10:00:00.000Z', by: null, text: 'Hi' }] }, { ...c.makeCollage([image('night'), image('day')]), id: 'moods', name: 'Moods' }, { ...c.makeLink({ x: 0, y: 0 }, 'https://example.com/ruins'), id: 'l' }]);
  const flow = flowOf(items);
  const find = (text) => findTasks(flow, text).map((f) => f.id).sort();
  assert.deepEqual(find('ridge'), ['tower']);
  assert.deepEqual(find('night'), ['night']);
  assert.deepEqual(find('in:moods'), ['day', 'night']);
  assert.deepEqual(find('status:done'), ['p', 'tower']);
  assert.deepEqual(find('has:comments'), ['p']);
  assert.deepEqual(find('ruins'), ['l']);
  assert.deepEqual(find('dept:concept depth:1'), ['tower']);
  assert.doesNotThrow(() => find('due:late'));
  assert.ok(litBy(flow, 'night', flow).inside.has('moods'));
});

const overlaps = (items) => { const r = items.filter(isNode).map((i) => ({ ...cornerOf(i), w: widthOf(i), h: i.h + 44 })); return r.some((a, k) => r.slice(k + 1).some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)); };
test('Layout puts wired nodes in columns, and loose ones in rows below', () => {
  const marked = image('a', 50, 10);
  const part = { ...c.makePart(marked, '#ff5247'), id: 'p' };
  const mark = c.makeShape('rect', { x: 60, y: 20, w: 40, h: 40 }, part, marked, 4);
  const items = [marked, part, mark, note('b', 40, 20), note('c', 30, 10), ...Array.from({ length: 9 }, (_, k) => image(`l${k}`, k, k)), wire('a', 'b'), wire('b', 'c'), { ...makeBox('group', 0, 0, ['l0', 'l1']), id: 'g', w: 0, h: 0 }];
  const made = inOrder(items, { wires: [['a', 'b'], ['b', 'c']], step: 20 });
  const at = (id) => made.find((i) => i.id === id);
  assert.ok(!overlaps(made));
  assert.ok(at('a').x < at('b').x && at('b').x < at('c').x && at('l4').y > at('a').y);
  assert.ok(new Set(made.filter((i) => i.id.startsWith('l')).map((i) => i.y)).size < 6);
  assert.deepEqual([at(mark.id).x - at('a').x, at(mark.id).y - at('a').y], [mark.x - marked.x, mark.y - marked.y]);
  const g = at('g');
  assert.ok(g.nodes.every((id) => { const o = cornerOf(at(id)); return o.x >= g.x && o.y >= g.y && o.x + widthOf(at(id)) <= g.x + g.w; }));
  assert.deepEqual(inOrder([], {}), []);
});

test('Templates give new nodes, without what was said or done', () => {
  for (const t of READY) {
    const { items, ids } = withTemplate([], t.make(), { x: 0, y: 0 });
    assert.ok(ids.size > 3 && !overlaps(items), t.name);
    assert.deepEqual(again(items).length, items.length, t.name);
    const twice = withTemplate(items, t.make(), { x: 5000, y: 0 }).items;
    assert.equal(new Set(twice.map((i) => i.id)).size, twice.length);
  }
  const items = [{ ...image('a'), status: 'done', comments: [{ id: 'c', at: '2027-01-01T10:00:00.000Z', by: null, text: 'Hi' }] }, note('b', 400), note('o', 900), wire('a', 'b'), wire('b', 'o')];
  const made = templateOf(items, new Set(['a', 'b']), 'Mine');
  const kept = c.readItems([made])[0];
  assert.deepEqual([kept.name, kept.inside.map((i) => i.kind)], ['Mine', ['image', 'text', 'wire']]);
  const put = withTemplate(items, kept.inside, { x: 0, y: 900 });
  const copy = put.items.slice(items.length);
  assert.ok(withTemplate(items, kept.inside, null).items.slice(items.length).every((i) => i.kind === 'wire' || i.y > 260)); // Below what is there.
  assert.ok(copy.every((i) => !i.status && !i.comments && !i.n) && copy[2].from === copy[0].id);
});

test('Items of a video are linked to moments, and in the order of those', () => {
  assert.deepEqual([0, 3.5, 62, 3723.4].map(c.sayTime), ['0:00', '0:03.5', '1:02', '1:02:03.4']);
  assert.deepEqual(['0:03.5', '75', '1:02:03', ' 1:05 ', '0:03,5'].map(c.readTime), [3.5, 75, 3723, 65, 3.5]);
  assert.ok(['', 'soon', '1:', '-3', '1:2:3:4'].every((t) => c.readTime(t) === null));
  const video = { ...c.makeVideo({ src: 's-v', w: 480, h: 300, name: 'Clip' }, { x: 0, y: 0 }), id: 'v' };
  const part = (id, more) => ({ id, kind: 'part', on: 'v', color: '#ff5247', name: id, ...more });
  const items = [video, part('none'), part('late', { time: 9 }), part('early', { time: 1.5, status: 'done' })];
  assert.deepEqual(again(items), plain(items));
  const { parts, numbers } = partsOf(items);
  assert.deepEqual([parts.get('v').map((p) => p.id), numbers.get('early'), numbers.get('none')], [['early', 'late', 'none'], 1, 3]);
  assert.equal(widthOf(video), video.w + 236);
  // It follows its list, as an image does.
  assert.equal(flagOf(flowOf(withEnds(items)), 'v'), 'progress');
  assert.ok(!('time' in again([image('v'), part('a', { time: 2 })])[1])); // Only videos have moments.
  assert.equal(again([video, part('a'), { ...c.makeRemark(video, { x: 5, y: 5 }), id: 'r' }]).length, 2);
});
