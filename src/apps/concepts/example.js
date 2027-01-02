// The example concept graph: ideas for a valley in a game, on which every feature can be seen. test/concept-example.test.js checks that
// nothing is missing. Everything in it has an id that starts with MARK, so that it can be made new again without touching the rest.
import { BOX_COLORS, makeBox } from '../../lib/boxes.js';
import { toDate, today, workDay } from '../../lib/dates.js';
import { keyFor } from '../../lib/keys.js';
import { ENDS, cornerOf, insideOf, isBox, isNode } from './cards.js';
import { COLORS, fitted, makeArrow, makeCollage, makeHub, makeImage, makeLine, makeLink, makeLoop, makePalette, makeRemark, makeRequest, makeSet, makeShape, makeText, makeVideo, makeWords, settled, withVersions } from './items.js';
import { everyOf } from './nest.js';
import { CLIP, SCENES, pictureId } from './scenes.js';

const MARK = 'example-';
const id = (name) => `${MARK}${name}`;
const colorOf = (name) => COLORS.find(([n]) => n === name)[1];
const person = (name) => ({ id: name.toLowerCase(), name });
const daysAgo = (n) => `${toDate(today() - n)}T09:30:00.000Z`;
/** A node with its corner at a spot. */
const at = (x, y, kind) => insideOf(kind, { x, y });

const image = (name, scene, x, y, w, more) => { const { w: sw, h: sh, name: title } = SCENES[scene]; return { ...makeImage(pictureId(scene), title, { ...at(x, y, 'image'), w, h: Math.round((w * sh) / sw) }), id: id(name), ...more }; };
const item = (name, on, title, color, more) => ({ id: id(name), kind: 'part', on: id(on), color: colorOf(color), name: title, ...more });
const note = (name, x, y, title, text, more) => ({ ...makeText({ ...at(x, y, 'text'), w: 280, h: 60 }, { size: 16, color: '#ffffff', fill: null }), id: id(name), name: title, text, ...more });
const paper = { fill: '#ffe14d', color: '#1b1b1b' };
const wire = (from, to, more) => ({ id: id(`${from}-to-${to}${more?.fromPin ? `-${more.fromPin}` : ''}`), kind: 'wire', from: ENDS.includes(from) ? from : id(from), to: ENDS.includes(to) ? to : id(to), ...more, ...(more?.fromPin ? { fromPin: id(more.fromPin) } : {}) });
const hub = (kind, name, x, y, more) => ({ ...makeHub(kind, at(x, y, kind)), id: id(name), ...more });
/** A stroke on an image, at shares of its width and height. */
function stroke(name, of, on, shape, [x, y, w, h], width = 4) {
  const spot = (a, b) => [on.x + a * on.w, on.y + b * on.h];
  const [l, t] = spot(x, y);
  const points = shape === 'line' ? [[0, 0.1], [0.18, 0.5], [0.42, 0.42], [0.62, 0.72], [1, 1]].flatMap(([a, b]) => spot(x + a * w, y + b * h))
    : Array.from({ length: 41 }, (_, i) => { const a = (i * Math.PI) / 20; const r = 0.5 + 0.035 * Math.sin(a * 3); return spot(x + w / 2 + Math.cos(a) * w * r, y + h / 2 + Math.sin(a) * h * r); }).flat();
  const part = { id: id(of) };
  const made = shape === 'line' ? makeLine(points, part, on, width) : shape === 'free' ? makeLoop(points, part, on, width) : makeShape(shape, { x: l, y: t, w: w * on.w, h: h * on.h }, part, on, width);
  return { ...made, id: id(name) };
}
const said = (...all) => all.map(([who, days, text], k) => ({ id: `example-said-${who.toLowerCase()}-${days}-${k}`, at: daysAgo(days), by: person(who), text }));
/** A comment at a spot of an image, at shares of its width and height. */
const remark = (name, on, [x, y], comments, more) => ({ ...makeRemark(on, { x: on.x + x * on.w, y: on.y + y * on.h }), id: id(name), comments, ...more });
const box = (kind, name, rect, title, color, more) => ({ ...makeBox(kind, 0, 0), ...rect, id: id(name), title, color: BOX_COLORS.find(([n]) => n === color)[1], ...more });
const collage = (name, x, y, w, inside, more) => fitted({ ...makeCollage([], w), ...at(x, y, 'collage'), id: id(name), ...more, order: (more?.order || []).map(id), inside: settled(inside) });

/** hasTask says whether a task with a key is in the task graph. One request is fulfilled by a task of the example there. */
export function exampleItems(hasTask = () => false) {
  const valley = image('valley', 'valley', 0, 0, 460, { name: 'Valley at dawn', about: 'Image node: a picture with a list of items. Draw on the picture for an item with the pencil, and wire items to other nodes.', department: 'concept' });
  const tower = image('tower', 'tower', 0, 0, 340, { name: 'Watchtower', n: 1, status: 'done', about: 'Every image has the same things inside a collage as outside.' });
  const night = image('night', 'night', 700, 0, 340, { name: 'Night', n: 2 });
  const autumn = image('autumn', 'autumn', 0, 560, 340, { name: 'Autumn', n: 3, status: 'progress', department: 'level' });
  const round = image('round', 'round', 0, 0, 260, { name: 'Round', n: 1, status: 'done' });
  const broken = image('broken', 'broken', 700, 0, 260, { name: 'Ruin', n: 2, status: 'review' });
  const square = image('square', 'square', 1400, 0, 260, { name: 'Square', n: 3 });
  const bridge = image('bridge', 'bridge', 720, 2240, 300, { name: 'Bridge', department: 'concept', status: 'review', forApproval: true, about: '“Include in approval process” is ticked, so the approval node lists this.' });
  const palette = image('palette', 'palette', 0, 2680, 360, { name: 'Colours of the valley', about: 'This list shows every status but “To do”. That is for what has to wait, such as the node “Why a watchtower?” above.' });
  const scene = (name) => ({ src: pictureId(name), w: SCENES[name].w, h: SCENES[name].h });
  const [weather] = withVersions([{ ...image('takes', 'valley', 0, 3320, 460, { name: 'Three takes', about: 'One picture can have versions. Press “3 of 3” on it for the next one, or compare two of them in Parameters. Strokes and comments stay.' }), versions: [{ src: pictureId('valley'), ratio: SCENES.valley.h / SCENES.valley.w, name: 'At dawn' }, { src: pictureId('snow'), ratio: SCENES.snow.h / SCENES.snow.w, name: 'In the snow' }] }], id('takes'), [{ ...scene('storm'), name: 'In a storm' }]);
  const ofTakes = { id: id('i-way') };
  const on = (x, y) => [weather.x + x * weather.w, weather.y + y * weather.h];
  const walk = keyFor('example-1-character/controls/move');
  return [
    note('welcome', 0, -330, 'How this example works', 'These are ideas for a valley in a game. Every node says what it is for.\n\nChange anything you like. “Reset the example” in the ... menu makes it new again, and leaves your own nodes alone.', { w: 460, ...paper }),

    // An image with items, and what follows from those.
    valley,
    item('i-tower', 'valley', 'Watchtower', 'Red', { about: 'A rectangle. Click the number to see what it is connected to', department: 'art3d', status: 'progress' }),
    item('i-river', 'valley', 'River', 'Blue', { about: 'A line', status: 'done' }),
    item('i-mist', 'valley', 'Mist', 'Violet', { about: 'Drawn by hand, and filled', fill: 35, status: 'done', approved: { id: 'anna', name: 'Anna', at: daysAgo(2) } }),
    item('i-sun', 'valley', 'Low sun', 'Yellow', { about: 'An ellipse' }),
    item('i-quiet', 'valley', 'Nobody is here yet', 'Green', { about: 'Only text, without a stroke' }),
    stroke('m-tower', 'i-tower', valley, 'rect', [0.7, 0.36, 0.13, 0.36]), stroke('m-river', 'i-river', valley, 'line', [0.3, 0.68, 0.36, 0.27], 6), stroke('m-mist', 'i-mist', valley, 'free', [0.06, 0.5, 0.3, 0.16], 3), stroke('m-sun', 'i-sun', valley, 'ellipse', [0.42, 0.17, 0.13, 0.21]),
    note('t-tower', 840, -60, 'Why a watchtower?', 'Text node: only waits for the item “Watchtower”. You can see it from everywhere, so you always know where you are.'),
    note('t-river', 840, 170, 'Follow the water', 'The river leads to the village. This wire has its own colour and width.', { fill: '#4aa8ff', color: '#1b1b1b', size: 18 }),
    { ...makeRequest(at(1240, -60, 'request')), id: id('request'), name: 'Model the watchtower', about: 'Task request node: asks for a task in the task graph. It is open, so it is under Task requests there.', departments: ['art3d', 'level'], priority: 'high', due: toDate(workDay(today(), 10)), doneWhen: 'You can climb it and look around', askedBy: 'Anna' },
    wire('i-tower', 't-tower'), wire('i-river', 't-river', { color: colorOf('Blue'), width: 5 }), wire('t-tower', 'request'),

    // A collage, which is a board of its own.
    collage('moods', 0, 620, 560, [
      tower, night, autumn,
      item('i-windows', 'night', 'Light in the windows', 'Yellow'), stroke('m-windows', 'i-windows', night, 'ellipse', [0.69, 0.35, 0.13, 0.2]),
      item('i-leaves', 'autumn', 'Leaves on the path', 'Orange', { department: 'vfx' }), stroke('m-leaves', 'i-leaves', autumn, 'free', [0.1, 0.72, 0.34, 0.2], 3),
      collage('weather', 700, 560, 400, [image('snow', 'snow', 0, 0, 340, { name: 'Snow', n: 1 }), image('storm', 'storm', 700, 0, 340, { name: 'Storm', n: 2, status: 'blocked' })], { name: 'Weather', layout: 'stack', size: 'width', about: 'A collage in a collage. Its images show on both.' }),
      note('inside', 1400, 0, 'Inside the collage', 'A collage has a board of its own, and this is it. Press U to go back.\n\nAll images here show on the collage. Night waits for the watchtower, because it is wired to it.', paper),
      wire('tower', 'night'),
    ], { name: 'Moods', about: 'Collage node: a board with images inside. Double-click the pictures to open it, and press the number of an image to add an item for it.', layout: 'optimal', order: ['night', 'tower', 'autumn'] }),
    item('i-same', 'moods', 'The tower is in all of them', 'White', { about: 'An item for the whole collage is only text' }),
    note('t-night', 940, 680, 'Start at night?', 'Only waits for the image “Night”. Everything inside a collage has a pin of its own.'),
    wire('moods', 't-night', { fromPin: 'night' }),

    // Taking collages apart and putting them together.
    collage('shapes', 0, 1320, 320, [round, broken, square, item('i-door', 'broken', 'No door', 'Red'), stroke('m-door', 'i-door', broken, 'rect', [0.4, 0.62, 0.2, 0.26])], { name: 'Shapes for the tower', about: 'The same kind of node, arranged as a stack. “Next picture” puts the top one at the back.', layout: 'pile', gap: 26 }),
    { ...makeSet('spread', at(720, 1320, 'spread')), id: id('spread'), w: 200, name: 'Each shape by itself' },
    bridge,
    { ...makeSet('gather', at(1330, 1500, 'gather')), id: id('gather'), w: 440, name: 'For the first version', layout: 'side', order: [id('broken'), id('bridge'), id('night')] },
    note('t-gather', 1330, 1290, 'Split and combine', 'The collage split node on the left shows each image by itself. The collage combine node below puts one of those together with other images. Marks stay with the image everywhere.', { w: 440, ...paper }),
    wire('shapes', 'spread'), wire('spread', 'gather', { fromPin: 'broken' }), wire('bridge', 'gather'), wire('moods', 'gather', { fromPin: 'night' }),

    // Nodes for the flow, as in the task graph.
    hub('combine', 'combine', 2060, 1560, { name: 'Ready to look at' }),
    hub('approval', 'approval', 2420, 1480, { name: 'Art direction', approvers: [person('Anna'), person('Ben')], need: null, approvals: [{ id: 'anna', task: id('bridge'), at: daysAgo(1) }, { id: 'anna', task: id('i-done'), at: daysAgo(1) }, { id: 'ben', task: id('i-done'), at: daysAgo(1) }] }),
    note('t-approval', 2420, 1200, 'Who approves?', 'Approval node: lists what is ticked for approval before it. Anna approved both, and Ben still has to approve the bridge. Put your own name in Settings and on the node to try it.', { w: 340, ...paper }),
    note('build', 2820, 1560, 'Build the first version', 'Waits until everything on the approval node is approved.', { department: 'level' }),
    wire('gather', 'combine'), wire('combine', 'approval'), wire('approval', 'build'),

    palette,
    item('i-done', 'palette', 'Sky: done', 'Blue', { status: 'done', forApproval: true }),
    item('i-review', 'palette', 'Grass: in review', 'Green', { status: 'review' }),
    item('i-progress', 'palette', 'Stone: in progress', 'White', { status: 'progress' }),
    item('i-ready', 'palette', 'Roofs: awaiting', 'Red'),
    item('i-blocked', 'palette', 'Water: blocked', 'Violet', { status: 'blocked' }),
    item('i-cut', 'palette', 'Gold: cut', 'Yellow', { status: 'cut' }),
    ...['done', 'review', 'progress', 'ready', 'blocked', 'cut'].map((s, k) => stroke(`m-${s}`, `i-${s}`, palette, 'ellipse', [0.055 + (k % 3) * 0.31, 0.1 + Math.floor(k / 3) * 0.45, 0.27, 0.36], 3)),
    hub('split', 'split', 760, 2720, { name: 'One by one' }),
    note('t-sky', 1180, 2600, 'Paint the sky', 'The split node gives every item in a list its own wire. The sky is done, so this can start.'),
    note('t-gold', 1180, 2840, 'Golden statues', 'Gold was cut, so what comes after it is blocked.'),
    wire('palette', 'split'), wire('split', 't-sky', { fromPin: 'i-done' }), wire('split', 't-gold', { fromPin: 'i-cut' }), wire('t-sky', 'combine'),

    hub('merge', 'merge', 1660, 2720, { name: 'What we know now', sources: [id('i-river'), id('moods'), id('i-progress')] }),
    note('t-merge', 1660, 2500, 'Without a wire', 'Merge node: follows concepts anywhere on the board by their name.', paper),
    { ...makeRequest(at(2060, 2720, 'request')), id: id('fulfilled'), name: 'Walk around in the valley', about: hasTask(walk) ? 'This request is fulfilled: a task was chosen for it. Press the task to choose another one.' : 'Choose a task in the menu below to fulfil this request.', departments: ['code'], priority: 'low', ...(hasTask(walk) ? { task: walk } : {}) },
    wire('merge', 'fulfilled', { fromPin: 'i-river' }),

    // Versions, comments, arrows and words on a picture, and what is next to the pictures.
    weather,
    item('i-way', 'takes', 'The way in', 'Orange', { about: 'An arrow, and words on the picture', comments: said(['Ben', 2, 'Can we make this path wider?']) }),
    { ...makeArrow([...on(0.16, 0.9), ...on(0.4, 0.72)], ofTakes, weather, 6), id: id('m-arrow') },
    { ...makeWords('Start here', { x: on(0.04, 0)[0], y: on(0, 0.76)[1] }, ofTakes, weather, 24), id: id('m-words') },
    remark('r-roof', weather, [0.8, 0.42], said(['Anna', 3, 'A comment on a spot of the picture. Is the roof too dark?'], ['Ben', 1, 'I think it works in the storm.'])),
    remark('r-hill', weather, [0.3, 0.3], said(['Anna', 4, 'This one is resolved.']), { isResolved: true }),
    { ...makePalette(at(840, 3320, 'palette'), [['#3c444f', 'Clouds'], ['#77828c', ''], ['#39434b', 'Hills'], ['#5d7480', 'Water'], ['#fff3b0', 'Lightning'], ['#262e35', '']].map(([color, name]) => ({ color, ...(name ? { name } : {}) }))), id: id('storm-colors'), name: 'Colours of the storm', about: 'Palette node: press a colour to copy it. Take colours from a picture with the pipette in Parameters.', department: 'concept' },
    wire('takes', 'storm-colors'),
    { ...makeVideo({ src: CLIP, w: 480, h: 300, name: 'Sunrise' }, at(1300, 3320, 'video')), id: id('clip'), about: 'Video node: a clip that plays here. Press an item to go to its moment, or “Add item” to add one for the moment it is at.', comments: said(['Mika', 1, 'Comments can be on any node.']) },
    { ...makeLink(at(1300, 3760, 'link'), 'https://en.wikipedia.org/wiki/Valley'), id: id('link'), name: 'How valleys are formed', about: 'Link node: opens a website. Videos on YouTube and Vimeo can play here.' },
    item('i-dark', 'clip', 'Still dark', 'Blue', { time: 0.4, status: 'done' }),
    item('i-rise', 'clip', 'The sun comes up', 'Yellow', { time: 2, about: 'This is where the music starts' }),
    item('i-day', 'clip', 'The tower in full light', 'Red', { time: 3.5, department: 'vfx' }),
    item('i-loop', 'clip', 'Should it loop?', 'Green'),
    box('group', 'references', { x: 1260, y: 3240, w: 740, h: 740 }, 'References', 'Teal', { nodes: [id('clip'), id('link')] }),
    box('note', 'box-note', { x: 2060, y: 3320, w: 320, h: 120 }, 'Boxes', 'Violet', { text: 'This is a comment box. The group box on the left moves its nodes along. Boxes have no wires or status.\n\nPress / to search, and L to put all nodes in order.' }),
  ];
}

const isOurs = (i) => i.id.startsWith(MARK);
/** A canvas with the example made new, or added below what is there. Your own wires to it stay, and so does its place. */
export function withExample(items, hasTask) {
  const made = exampleItems(hasTask);
  const was = items.find((i) => i.id === id('valley'));
  const others = items.filter((i) => !isOurs(i) && !ENDS.includes(i.kind) && (isNode(i) || isBox(i)));
  const [now, top] = [made.find((i) => i.id === id('valley')), Math.min(...made.filter(isNode).map((i) => cornerOf(i).y))];
  const [dx, dy] = was ? [was.x - now.x, was.y - now.y] : others.length ? [Math.min(...others.map((i) => cornerOf(i).x)), Math.round(Math.max(...others.map((i) => i.y + i.h)) + 300 - top)] : [0, 0];
  const placed = made.map((i) => (i.x === undefined ? i : { ...i, x: i.x + dx, y: i.y + dy, ...(i.points ? { points: i.points.map((v, k) => v + (k % 2 ? dy : dx)) } : {}) }));
  // The ends keep themselves beside everything again.
  return [...items.filter((i) => !isOurs(i) && !ENDS.includes(i.kind)), ...placed];
}
/** What to show first. */
export const EXAMPLE_TOP = ['welcome', 'valley', 't-tower', 't-river', 'request'].map(id);
export const hasExample = (items) => everyOf(items).some((i) => isOurs(i) && i.kind !== 'wire');
