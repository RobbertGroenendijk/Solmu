import { arrange } from './layout.js';
import { readGraph } from './read.js';
import { keyFor } from './keys.js';
import { toDate, today, workDay } from './dates.js';
import { DAY } from './time.js';

const task = (id, department, name, description, status, inside) => ({ id, department, name, description, status, inside });
const ends = (doneText) => [{ id: 'start', kind: 'start' }, { id: 'done', kind: 'done', name: 'Done', description: doneText }];
const pairs = (wires) => wires.map(([from, to, seen]) => ({ from, to, seen }));

/** Sub-tasks, with the wires between them. */
const holds = (tasks, wires = [], doneText = '') => ({ id: 'inside', auto: true, nodes: [...ends(doneText), ...tasks], wires: pairs(wires) });
const sub = (id, name, status, description, inside, department) => task(id, department, name, description, status, inside);

// How many days each task takes, by the path to it.
const DAYS = {
  'example-1-character': {
    design: 2, 'concept/shape': 2, 'concept/sheet/views/front': 1, 'concept/sheet/views/side': 1, 'concept/sheet/colours/base': 1, 'concept/sheet/colours/materials': 0.5,
    'concept/sheet/face': 1, 'concept/sheet/review': 0.25, 'controls/move': 2, 'controls/jump': 1, 'model/block': 1, 'model/final': 5, 'model/textures': 3,
    portrait: 0.5, 'sounds/voice': 1, 'sounds/steps': 0.5, 'anim/walk': 3, 'anim/jump': 1, build: 2,
  },
  'example-2-attack': {
    'design/rules': 0.5, 'design/timing': 0.5, 'anim/pose': 1, 'anim/final': 3, 'code/input': 2, 'code/damage': 1,
    'vfx/trail': 2, 'vfx/impact': 1, 'audio/swing': 0.5, 'audio/impact': 0.5, qa: 1,
  },
  'example-3-nodes': { layout: 1, 'build/blockout': 2, 'build/props': 4, 'build/light': 1, 'build/sound': 1, routes: 0.5, mix: 1, place: 0.5, test: 1 },
  'example-4-tasks': {
    idea: 1, intro: 0.5, dialogue: 2, 'states/todo': 1, 'states/ready': 0.5, 'states/early': 0.5, 'states/progress': 1, 'states/review': 0.5, 'states/blocked': 1, 'states/done': 1, 'states/cut': 2, 'states/after': 1,
    camp: 2, map: 2, charts: 0, 'charts/one': 1, 'charts/two': 1, 'charts/three': 1, 'charts/four': 1, 'charts/five': 1, 'deep/a/b/c': 1, 'deep/a/next': 1, music: 0.5, 'agents/guards': 0.5, 'agents/items': 1, 'agents/names': 0.5, 'agents/log': 1, 'agents/check': 0.25,
  },
};
const withTime = (nodes, days, path = '') => nodes.map((n) => ({
  ...n, estimate: days[path + n.id] * DAY || null, inside: n.inside ? { ...n.inside, nodes: withTime(n.inside.nodes, days, `${path}${n.id}/`) } : null,
}));

/** Due dates and priorities for the tasks on a board, by the path to them. */
const dated = (extra, graph, path = '') => ({
  ...graph, nodes: graph.nodes.map((n) => ({ ...n, ...extra[path + n.id], inside: n.inside ? dated(extra, n.inside, `${path}${n.id}/`) : n.inside })),
});

/** A date some working days from now, so the examples always look ahead. */
const inDays = (n) => toDate(workDay(today(), n));
/** A moment some days ago, for what people said and did. */
const ago = (n, time = '09:30') => `${toDate(today() - n)}T${time}:00.000Z`;
const by = (name) => ({ id: name.toLowerCase(), name });
const said = (id, name, at, text) => ({ id, at, by: by(name), text });
const ranBy = (name, state, note) => ({ state, by: { id: `agent-${name.toLowerCase()}`, name }, at: new Date(Date.now() - 36e5).toISOString(), beat: new Date(Date.now() - 6e5).toISOString(), tries: 1, note });
/** A payload with these keys: has('quest', { story: '...' }) */
const has = (name, values) => [{ id: name, name, keys: Object.entries(values).map(([key, value]) => ({ id: key.replaceAll(' ', '-'), key, type: 'string', value })) }];
const did = (id, name, at, what, from = null, to = null) => ({ id, at, by: by(name), what, from, to });

function example(id, name, description, doneText, tasks, wires) {
  const [first, last] = ends(doneText);
  const graph = readGraph({ id, auto: true, nodes: [{ ...first, name, description }, ...withTime(tasks, DAYS[id]), last], wires: pairs(wires) });
  // Rough heights, so the first layout already fits.
  const height = (n) => 78 + (n.inside ? 27 + (n.inside.nodes.length - 2) * 35 : 0);
  return arrange(graph, Object.fromEntries(graph.nodes.map((n) => [n.id, { h: height(n) }])));
}

const finalSheet = holds([
  sub('views', 'Line art', 'todo', 'Every side of the character, in the same pose.', holds([
    sub('front', 'Front', 'done', 'Arms slightly out, so the sides stay visible.'),
    sub('side', 'Side and back', 'done', 'Line up the heights with the front.'),
  ], [['front', 'side']])),
  sub('colours', 'Colours', 'todo', 'What everything is made of.', holds([
    sub('base', 'Base colours', 'progress', 'Two variations next to each other.'),
    sub('materials', 'Material notes', 'todo', 'Cloth, metal and skin, with photos.'),
  ])),
  sub('face', 'Face', 'todo', 'Neutral, happy and angry.'),
  sub('review', 'Review', 'todo', 'Check the sheet against the brief.', null, 'design'),
], [['start', 'views'], ['views/front', 'colours'], ['views/front', 'face'], ['colours', 'review'], ['face', 'review'], ['review', 'done']],
'The sheet is ready to model from.');

// Four departments can work side by side once the concept and the controls are there.
const characterModel = () => dated({
  design: { spent: 20 }, 'concept/shape': { spent: 14 }, 'concept/sheet/views/front': { spent: 11 }, 'controls/move': { spent: 15 },
  'concept/sheet/face': { forApproval: true },
  'concept/sheet': {
    due: inDays(4), priority: 'high', forApproval: true, comments: [
      said('c1', 'Anna', ago(2), 'Can the cloak be shorter? It hides the legs while running.'),
      said('c2', 'Ben', ago(1, '13:10'), 'Good point. The base colours have a version with a short one.'),
    ],
  },
  'controls/jump': { jira: 'https://example.atlassian.net/browse/HERO-31' }, model: { due: inDays(12), priority: 'high' }, portrait: { priority: 'low' }, 'sounds/voice': { due: inDays(6) },
}, example('example-1-character', 'Make a character model', 'A playable character, from first sketch to working in the game.', 'The character can be played.', [
  task('design', 'design', 'Character brief', 'Who the character is and what it needs to do.', 'done'),
  task('concept', 'concept', 'Character concept', 'Final look, ready to model from.', 'todo', holds([
    sub('shape', 'Silhouette sketches', 'done', 'A few options, pick one together.'),
    sub('sheet', 'Final sheet', 'todo', 'Front, side and back, with material notes.', finalSheet),
  ], [['shape', 'sheet']])),
  task('controls', 'code', 'Character controls', 'Move a stand-in through a test level.', 'todo', holds([
    sub('move', 'Walk and run', 'done', 'Speeds from the brief.'),
    sub('jump', 'Jump', 'review', 'Feels good before any animation is added.'),
  ])),
  task('model', 'art3d', 'Character model', 'Game-ready model.', 'todo', holds([
    sub('block', 'Blockout', 'progress', 'Simple shapes at the right proportions.'),
    sub('final', 'Final model', 'todo', 'Clean topology that bends well at the joints.'),
    sub('textures', 'Textures', 'todo', 'Follow the material notes on the final sheet.'),
  ], [['block', 'final'], ['final', 'textures']])),
  task('portrait', 'ui', 'Character portrait', 'Picture for the menu and the health bar.', 'todo'),
  task('sounds', 'audio', 'Character sounds', 'Voice and movement.', 'todo', holds([
    sub('voice', 'Voice', 'todo', 'Fits the look of the final sheet.'),
    sub('steps', 'Footsteps', 'todo', 'Fits the walk and run speeds.'),
  ])),
  task('anim', 'animation', 'Character animations', 'Made on a stand-in skeleton.', 'todo', holds([
    sub('walk', 'Idle, walk and run', 'todo', 'Fits the walk and run speeds.'),
    sub('jump', 'Jump', 'todo', 'Fits the timing of the controls.'),
  ])),
  task('build', 'code', 'Add to the game', 'Model, materials, sounds and animations in the main build.', 'todo'),
  { id: 'look', kind: 'approval', name: 'Look approved', approvers: [by('Anna'), by('Ben')], description: 'Modelling the final version waits until both of them approve the sheet.' },
  { id: 'playable', kind: 'milestone', name: 'Character is playable', due: inDays(15), description: 'Everything before this has to be done by then.' },
], [
  ['start', 'design'], ['design', 'concept'], ['design', 'controls'],
  ['concept/shape', 'model/block'], ['concept/sheet', 'look'], ['look', 'model/final'], ['look', 'portrait'], ['look', 'sounds/voice'],
  ['controls/move', 'sounds/steps'], ['controls/move', 'anim/walk'], ['controls/jump', 'anim/jump'],
  ['model', 'build'], ['portrait', 'build'], ['sounds', 'build'], ['anim', 'build'], ['build', 'playable'], ['playable', 'done'],
]));

// Starts out untidy with auto layout off, to show what the button does.
const UNTIDY = {
  start: [330, 520], design: [0, 60], anim: [700, 330], code: [360, -60], vfx: [20, 700], audio: [1060, 40], qa: [690, 700], character: [300, 960], ready: [1400, 300], done: [1080, 560],
};
const untidy = (graph) => ({
  ...graph, auto: false, nodes: graph.nodes.map((n) => ({ ...n, x: UNTIDY[n.id][0], y: UNTIDY[n.id][1] })),
});

const attack = () => dated({
  // The effects can't be ready in time, to show what that looks like.
  vfx: { due: inDays(3), priority: 'urgent', comments: [said('c1', 'Ben', ago(1), 'This can’t make the date. See “What decides the date” below.')] }, code: { due: inDays(8), priority: 'high' }, 'audio/impact': { priority: 'low' }, qa: { due: inDays(12) },
}, untidy(example('example-2-attack', 'Make an attack', 'A basic attack against enemies. Turn on Auto layout to sort these tasks, or press Timeline to see why the effects will be late. People and hours, above the timeline, is where you say who works in each department and for how long.', 'The attack is in the game.', [
  task('design', 'design', 'Attack design', 'How the attack works and feels.', 'todo', holds([
    sub('rules', 'Damage and range', 'done', 'Numbers to start testing with.'),
    sub('timing', 'Timing', 'done', 'Length of the wind-up, hit and recovery.'),
  ])),
  task('anim', 'animation', 'Attack animation', 'Wind-up, hit and recovery.', 'todo', holds([
    sub('pose', 'Rough poses', 'done', 'Enough to test the timing.'),
    sub('final', 'Final animation', 'review', 'Polish once the timing is approved.'),
  ], [['pose', 'final']])),
  task('code', 'code', 'Attack gameplay', 'Attack works in the main build.', 'todo', holds([
    sub('input', 'Input and hit detection', 'progress', 'Works with the rough poses.'),
    sub('damage', 'Apply damage', 'todo', 'Use the numbers from the design.'),
  ], [['input', 'damage']])),
  task('vfx', 'vfx', 'Attack effects', 'Make the hit easy to read.', 'todo', holds([
    sub('trail', 'Swing trail', 'todo', 'Follows the final animation.'),
    sub('impact', 'Impact', 'todo', 'Plays where the attack lands.'),
  ])),
  task('audio', 'audio', 'Attack sounds', 'Swing and impact.', 'todo', holds([
    sub('swing', 'Swing', 'todo', 'A few variations, so it does not repeat.'),
    sub('impact', 'Impact', 'todo', 'Different for hits and misses.'),
  ])),
  task('qa', 'qa', 'Test the attack', 'Check it with the final character model.', 'todo'),
  { id: 'ready', kind: 'milestone', name: 'First attack in the game', due: inDays(13), description: 'A date for the whole team to work towards.' },
  // From the other example, to show how work on one board can wait for work on another.
  { id: 'character', kind: 'merge', sources: [keyFor('example-1-character/model')] },
], [
  ['start', 'design'], ['design/timing', 'anim'], ['design/rules', 'code/damage'], ['anim/pose', 'code/input'],
  ['anim/final', 'vfx/trail'], ['code/input', 'vfx/impact'], ['anim/final', 'audio/swing'], ['code/input', 'audio/impact'],
  ['code', 'qa'], ['vfx', 'qa'], ['audio', 'qa'], ['character', 'qa'], ['qa', 'ready'], ['ready', 'done'],
])));

/** Every kind of node, each explaining itself. */
export const NODES_ID = 'example-3-nodes';
const [ANNA, BEN] = ['Anna', 'Ben'].map((name) => ({ name, slack: null })); // Made up. They show how work is planned per person.
const everyNode = () => dated({
  layout: { spent: 7, forApproval: true }, 'build/blockout': { spent: 21 }, 'build/props': { priority: 'high', spent: 6 }, 'build/sound': { owner: BEN }, mix: { owner: BEN }, routes: { owner: ANNA }, place: { priority: 'high', owner: ANNA }, test: { due: inDays(13) } }, example(NODES_ID, 'How every node works', 'Shows every kind of node. Follow the wires to the right to see what each one does.', 'The end of a board. It is done once everything before it is.', [
  task('layout', 'level', 'Plan the level', 'Task node: one piece of work. Click its label to change the department, or the square on the right to change the status.', 'done'),
  task('build', 'art3d', 'Build the level', 'Task node with sub-tasks. It follows their status and lists their departments. Double-click its name to look inside.', 'todo', holds([
    sub('blockout', 'Blockout', 'done', 'Simple shapes to walk around in.', null, 'level'),
    sub('props', 'Props', 'progress', 'Everything that stands around.'),
    sub('light', 'Lighting', 'todo', 'Waits for the props.'),
    sub('sound', 'Background sound', 'todo', 'Can happen at the same time.', null, 'audio'),
  ], [['start', 'blockout'], ['blockout', 'props'], ['props', 'light'], ['blockout', 'sound']])),
  {
    id: 'tell', kind: 'notify', name: 'Tell the team', when: ['change'], people: [{ id: 'team', name: 'Level team', email: 'level-team@example.com' }],
    description: 'Notify node: collects changes of what is wired in, until you send them. Click its label to choose which changes. Press Send to see the message.',
  },
  { id: 'date', kind: 'milestone', name: 'Level is playable', due: inDays(15), description: 'Milestone node: a date that everything before it has to make. From the estimates it says whether that will work out. See Timeline at the top for all dates.' },
  {
    id: 'plan', kind: 'approval', name: 'Plan approved', approvers: [{ id: 'anna', name: 'Anna' }, { id: 'ben', name: 'Ben' }], need: 1, approvals: [{ id: 'anna', task: keyFor(`${NODES_ID}/layout`), at: ago(1) }],
    description: 'Approval node: lists the tasks before it that are ticked for approval. The people you choose tick them off, each for themselves. What comes after it waits for that. A task gets a small dot: orange until it is approved, and then green.',
  },
  { id: 'parts', kind: 'split', name: 'Level in parts', description: 'Split node: the reverse of a combine node. One wire goes in, and each sub-task gets a wire of its own.' },
  task('routes', 'design', 'Try the routes', 'Only waits for the blockout, through the split node. So it can start before the level is ready.', 'todo'),
  task('mix', 'audio', 'Mix the sound', 'Only waits for the background sound.', 'todo'),
  { id: 'half', kind: 'chart', view: 'ring', scope: 'before', name: 'Level so far', description: 'Visualiser node: shows how everything before it is going. Click its label for another chart. Dependencies pass through it.' },
  { id: 'hero', kind: 'merge', sources: [keyFor('example-1-character/model'), keyFor('example-1-character/controls')], description: 'Merge node: follows one or more tasks on other boards. Click one to go there.' },
  { id: 'both', kind: 'combine', name: 'Level and character', description: 'Combine node: turns many wires into one. What comes after it waits for everything wired in.' },
  task('place', 'design', 'Put the character in', 'Has a single wire, and still waits for the level and the character. The arrow means high priority: sub-tasks would follow it.', 'todo'),
  task('test', 'qa', 'Playtest', 'Turns to awaiting by itself when everything before it is done. Its due date turns red when the work before it takes too long.', 'todo'),
  { id: 'all', kind: 'chart', view: 'departments', scope: 'before', charts: [{ view: 'number', scope: 'before' }], name: 'Everything by department', description: 'The same kind of node with two charts. Any node can show them: see Visualiser in Parameters.' },
], [
  ['start', 'layout'], ['layout', 'plan'], ['plan', 'build'], ['build', 'half'], ['half', 'both'], ['hero', 'both'], ['both', 'place'], ['place', 'test'], ['test', 'date'],
  ['build', 'parts'], [`parts/${keyFor(`${NODES_ID}/build/blockout`)}`, 'routes'], [`parts/${keyFor(`${NODES_ID}/build/sound`)}`, 'mix'], ['routes', 'test'], ['mix', 'test'],
  ['date', 'all'], ['all', 'done'],
  // The team was last told when nothing had started, so there is something to send.
  ['build', 'tell', 'todo'],
]));

/** Everything a task can have, each explaining itself. Together with the other examples this shows every feature that is on a board. */
export const TASKS_ID = 'example-4-tasks';
const CLEO = { name: 'Cleo', slack: 'https://example.slack.com/team/U0123456789' };
const everyTask = () => ({
  ...everyTaskBoard(),
  boxes: [
    { id: 'box-story', kind: 'group', title: 'Story', text: '', color: '#8563bf', opacity: 25, line: 2, size: 22, align: 'left', x: 0, y: 0, w: 0, h: 0, nodes: ['idea', 'intro', 'story'] },
    { id: 'box-art', kind: 'group', title: 'Guards', text: '', color: '#3176c5', opacity: 0, line: 4, size: 28, align: 'center', x: 0, y: 0, w: 0, h: 0, nodes: ['camp', 'guards'] },
    { id: 'box-note', kind: 'note', title: 'Boxes', text: 'This is a comment box. It can go anywhere, and holds no nodes.\n\nStory and Guards are group boxes. Drag one by its title to move what is in it, and drag cards in or out.', color: '#917015', opacity: 100, line: 2, size: 18, align: 'left', x: 0, y: 200, w: 264, h: 150, nodes: [] },
  ],
});
const everyTaskBoard = () => dated({
  idea: {
    payload: has('quest', { story: 'A thief steals the map of the valley, and hides in the camp of the guards. Help the merchant get it back.', mood: 'https://example.com/mood-board' }),
    owner: ANNA, spent: 6, forApproval: true,
    comments: [said('c1', 'Ben', ago(3), 'Love it. Can the thief be someone we met before?'), said('c2', 'Anna', ago(3, '11:05'), 'Yes, the merchant from the first village.')],
    history: [did('h1', 'Anna', ago(6), 'created'), did('h2', 'Anna', ago(5), 'status', 'todo', 'progress'), did('h3', 'Anna', ago(4), 'estimate', 16, 8), did('h4', 'Anna', ago(3, '15:20'), 'status', 'progress', 'done')],
  },
  intro: { payload: has('quest', { steps: '1. Talk to the merchant\n2. Sneak into the camp\n3. Open the chest\n4. Get out, with or without a fight', length: '15 minutes' }), owner: BEN, spent: 5, forApproval: true },
  dialogue: { owner: CLEO, gets: ['quest'], payload: has('quest', { speakers: 'Merchant, thief and two guards' }) },
  guards: { gets: ['camp'] },
  camp: { payload: has('camp', { guards: '6', tents: '4', chest: 'In the largest tent' }), owner: BEN, priority: 'urgent', due: inDays(1), spent: 18 },
  'states/early': { priority: 'low' },
  'charts/one': { approved: { id: 'anna', name: 'Anna', at: ago(2) } },
  map: { owner: CLEO, jira: 'https://example.atlassian.net/browse/QUEST-12' },
  agents: { doneBy: 'agent' },
  'agents/items': { run: ranBy('Writer', 'working', 'Halfway: the first 20 of 40 items.') },
  'agents/names': { run: ranBy('Writer', 'asked', 'Should the names sound old, or like names of today? I would go for old.'), comments: [{ id: 'c1', at: ago(0, '06:00'), by: { id: 'agent-writer', name: 'Writer' }, text: 'Should the names sound old, or like names of today? I would go for old.' }] },
  'agents/log': { run: ranBy('Writer', 'returned', 'Twelve texts for the quest log, each under 60 words.'), payload: has('texts', { 'quest log': 'A map for a merchant: The merchant lost her map to a thief in a red hood. She says he went north.\n\nSmoke in the hills: There is a camp past the old bridge. The guards change when the fires burn low.', file: 'https://example.com/quest-log' }) },
  'agents/check': { doneBy: 'person' },
  charts: { gets: ['quest', 'camp'], charts: ['ring', 'bar', 'status', 'departments', 'tiles', 'number'].map((view) => ({ view, scope: 'inside' })) },
}, example(TASKS_ID, 'How every task feature works', 'Shows what a task can have. Click a card and look at Parameters on the right.', 'Everything on this board is done.', [
  task('idea', 'narrative', 'Quest idea', 'Comments and history: scroll down in Parameters to read what Anna and Ben said, and what changed when.', 'done'),
  task('intro', 'design', 'Quest outline', 'Include in approval process is ticked here, so the approval node lists this task. The orange dot says that it is not approved yet.', 'done'),
  { id: 'story', kind: 'approval', name: 'Story approved', approvers: [by('Anna'), by('Ben'), by('Cleo')], approvals: [{ id: 'anna', task: keyFor(`${TASKS_ID}/idea`), at: ago(1) }], description: 'Anna approved the idea, and the others still have to. To try it, add your own name in Parameters and in Settings. Then you can tick the boxes.' },
  task('dialogue', 'narrative', 'Write the dialogue', 'Payload: gets “quest”, that the idea and the outline both added to, and adds the speakers to it. Cleo owns this, with a link to a Slack profile.', 'todo'),
  task('states', 'level', 'Every status', 'A task follows its sub-tasks. One of these is blocked, so all of it shows as blocked.', 'todo', holds([
    sub('todo', 'To do', 'todo', 'Waits for something that is not done yet.'),
    sub('ready', 'Awaiting', 'todo', 'Comes by itself, because everything before it is done.'),
    sub('early', 'Awaiting, set by hand', 'ready', 'Can start early, although the work before it is not done.'),
    sub('progress', 'In progress', 'progress', 'Someone works on it.'),
    sub('review', 'In review', 'review', 'Finished, and waiting for a look. What comes after it still waits.', null, 'qa'),
    sub('blocked', 'Blocked', 'blocked', 'Set by hand, because something outside the board holds it up.', null, 'code'),
    sub('done', 'Done', 'done', 'Lets what comes after it start.'),
    sub('cut', 'Secret cave', 'cut', 'Cut: no longer part of the quest.', null, 'art3d'),
    sub('after', 'Blocked by a cut', 'todo', 'Waits for something that was cut. Remove the wire, or bring the cut task back.', null, 'art3d'),
  ], [['done', 'ready'], ['progress', 'todo'], ['progress', 'early'], ['cut', 'after']])),
  task('camp', 'art3d', 'Build the camp', 'Payload: starts one called “camp”, for the tasks after it. Time: this took longer than its estimate, so nobody knows when it is ready. It is also urgent and has a due date.', 'progress'),
  task('guards', 'animation', 'Animate the guards', 'Has no time estimate yet. The milestone after it counts those, because they make its date uncertain.', 'todo'),
  { id: 'demo', kind: 'milestone', name: 'Quest in the demo', due: inDays(2), description: 'Runs short: Cleo has more work before it than fits, and does one thing at a time. “What decides the date” in Parameters shows which tasks that comes from.' },
  task('map', 'ui', 'Quest on the map', 'Jira: linked to an issue. The key on the card opens it. The address is made up.', 'todo'),
  task('charts', 'qa', 'Test the quest', 'Visualisers: any task can show charts. This one has all six kinds. Add or remove them in Parameters.', 'todo', holds([
    sub('one', 'Start of the quest', 'done', 'Talk to everyone. The green dot says that Anna approved this, without an approval node.'),
    sub('two', 'Sneak past the guards', 'progress', 'And run into them on purpose.'),
    sub('three', 'Way back', 'review', 'With and without the loot.'),
    sub('four', 'Quest log', 'todo', 'Texts and markers.', null, 'ui'),
    sub('five', 'Sounds', 'todo', 'After the quest log.', null, 'audio'),
  ], [['four', 'five']])),
  task('deep', 'code', 'Quest logic', 'Boards in boards: open this one, and then the task on it. The path at the top shows where you are.', 'todo', holds([
    sub('a', 'Steps of the quest', 'todo', 'Has a board of its own too.', holds([
      sub('b', 'Steal the map', 'todo', 'And so does this one. There is no limit.', holds([sub('c', 'Open the chest', 'todo', 'You can’t go deeper here, until you add a sub-task.')])),
      sub('next', 'Escape', 'todo', 'Starts when the map is stolen.'),
    ], [['b', 'next']])),
  ])),
  task('agents', 'narrative', 'Small texts', 'Done by an AI agent: its sub-tasks go to agents, unless they say otherwise. See them under Agents at the top. “Writer” is made up.', 'todo', holds([
    sub('guards', 'Lines for the guards', 'todo', 'Ready for an agent to take: twenty things a bored guard says at night, each under ten words. No jokes about the king.'),
    sub('items', 'Item descriptions', 'progress', 'An agent works on it: one sentence for each of the 40 items in the camp.'),
    sub('names', 'Names for the merchants', 'blocked', 'An agent asked a question about this, and waits for an answer.'),
    sub('log', 'Texts for the quest log', 'review', 'An agent handed this in. Accept it, or send it back with what should be different.'),
    sub('check', 'Read everything aloud', 'todo', 'Done by a person, although the task around it is for agents.'),
  ], [['guards', 'check'], ['items', 'check'], ['names', 'check'], ['log', 'check']])),
  task('music', 'audio', 'Quest music', 'To use a task again, press Save as template at the bottom of Parameters. Add it with Add node > From a template.', 'todo'),
  {
    id: 'tell', kind: 'notify', name: 'Tell Cleo', when: ['all'], people: [{ id: 'cleo', name: 'Cleo', slack: CLEO.slack }],
    description: 'Only speaks up when everything wired in is done, and goes to a Slack profile.',
  },
  { id: 'near', kind: 'chart', view: 'tiles', scope: 'wired', name: 'Before the test', description: 'Only counts the tasks that are wired in, not what comes before those.' },
], [
  ['start', 'idea'], ['start', 'intro'], ['idea', 'story'], ['intro', 'story'], ['story', 'dialogue'], ['story', 'map'],
  ['start', 'states'], ['start', 'camp'], ['camp', 'guards'], ['guards', 'demo'], ['dialogue', 'demo'], ['map', 'demo'], ['start', 'deep'], ['start', 'music'], ['start', 'agents'], ['agents', 'near'],
  ['deep', 'near'], ['music', 'near'], ['near', 'charts'], ['demo', 'charts'], ['charts', 'done'],
  ['dialogue', 'tell', 'todo'], ['map', 'tell', 'todo'],
]));

/** Examples shown on the first visit. */
export const sampleGraphs = () => [characterModel(), attack(), everyNode(), everyTask()];
