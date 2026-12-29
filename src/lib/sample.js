import { arrange } from './layout.js';
import { readGraph } from './read.js';
import { keyFor } from './keys.js';

const task = (id, department, name, description, status, inside) => ({ id, department, name, description, status, inside });
const ends = (doneText) => [{ id: 'request', kind: 'request' }, { id: 'done', kind: 'done', name: 'Done', description: doneText }];
const pairs = (wires) => wires.map(([from, to, seen]) => ({ from, to, seen }));

/** Sub-tasks, with the wires between them. */
const holds = (tasks, wires = [], doneText = '') => ({ id: 'inside', auto: true, nodes: [...ends(doneText), ...tasks], wires: pairs(wires) });
const sub = (id, name, status, description, inside, department) => task(id, department, name, description, status, inside);

function request(id, name, description, doneText, tasks, wires) {
  const [first, last] = ends(doneText);
  const graph = readGraph({ id, auto: true, nodes: [{ ...first, name, description }, ...tasks, last], wires: pairs(wires) });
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
], [['request', 'views'], ['views/front', 'colours'], ['views/front', 'face'], ['colours', 'review'], ['face', 'review'], ['review', 'done']],
'The sheet is ready to model from.');

// Four departments can work side by side once the concept and the controls are there.
const characterModel = () => request('example-1-character', 'Make a character model', 'A playable character, from first sketch to working in the game.', 'The character can be played.', [
  task('design', 'design', 'Character brief', 'Who the character is and what it needs to do.', 'done'),
  task('concept', 'concept', 'Character concept', 'Final look, ready to model from.', 'todo', holds([
    sub('shape', 'Silhouette sketches', 'done', 'A few options, pick one together.'),
    sub('sheet', 'Final sheet', 'todo', 'Front, side and back, with material notes.', finalSheet),
  ], [['shape', 'sheet']])),
  task('controls', 'code', 'Character controls', 'Move a stand-in through a test level.', 'todo', holds([
    sub('move', 'Walk and run', 'done', 'Speeds from the brief.'),
    sub('jump', 'Jump', 'progress', 'Feels good before any animation is added.'),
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
], [
  ['request', 'design'], ['design', 'concept'], ['design', 'controls'],
  ['concept/shape', 'model/block'], ['concept/sheet', 'model/final'], ['concept/sheet', 'portrait'], ['concept/sheet', 'sounds/voice'],
  ['controls/move', 'sounds/steps'], ['controls/move', 'anim/walk'], ['controls/jump', 'anim/jump'],
  ['model', 'build'], ['portrait', 'build'], ['sounds', 'build'], ['anim', 'build'], ['build', 'done'],
]);

// Starts out untidy with auto layout off, to show what the button does.
const UNTIDY = {
  request: [330, 520], design: [0, 60], anim: [700, 330], code: [360, -60], vfx: [20, 700], audio: [1060, 40], qa: [690, 700], character: [300, 960], done: [1080, 560],
};
const untidy = (graph) => ({
  ...graph, auto: false, nodes: graph.nodes.map((n) => ({ ...n, x: UNTIDY[n.id][0], y: UNTIDY[n.id][1] })),
});

const attack = () => untidy(request('example-2-attack', 'Make an attack', 'A basic attack against enemies. Turn on Auto layout to sort these tasks.', 'The attack is in the game.', [
  task('design', 'design', 'Attack design', 'How the attack works and feels.', 'todo', holds([
    sub('rules', 'Damage and range', 'done', 'Numbers to start testing with.'),
    sub('timing', 'Timing', 'done', 'Length of the wind-up, hit and recovery.'),
  ])),
  task('anim', 'animation', 'Attack animation', 'Wind-up, hit and recovery.', 'todo', holds([
    sub('pose', 'Rough poses', 'done', 'Enough to test the timing.'),
    sub('final', 'Final animation', 'progress', 'Polish once the timing is approved.'),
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
  // From the other example, to show how work in one request can wait for work in another.
  { id: 'character', kind: 'merge', sources: [keyFor('example-1-character/model')] },
], [
  ['request', 'design'], ['design/timing', 'anim'], ['design/rules', 'code/damage'], ['anim/pose', 'code/input'],
  ['anim/final', 'vfx/trail'], ['code/input', 'vfx/impact'], ['anim/final', 'audio/swing'], ['code/input', 'audio/impact'],
  ['code', 'qa'], ['vfx', 'qa'], ['audio', 'qa'], ['character', 'qa'], ['qa', 'done'],
]));

/** Every kind of node, each explaining itself. */
export const NODES_ID = 'example-3-nodes';
const everyNode = () => request(NODES_ID, 'How every node works', 'The start of every request. Follow the wires to the right to see what each node does.', 'The end of every request. It is done once everything before it is.', [
  task('layout', 'level', 'Plan the level', 'Task node: one piece of work. Click its label to change the department, or the square on the right to change the status.', 'done'),
  task('build', 'art3d', 'Build the level', 'Task node with sub-tasks. It follows their status and lists their departments. Double-click its name to look inside.', 'todo', holds([
    sub('blockout', 'Blockout', 'done', 'Simple shapes to walk around in.', null, 'level'),
    sub('props', 'Props', 'progress', 'Everything that stands around.'),
    sub('light', 'Lighting', 'todo', 'Waits for the props.'),
    sub('sound', 'Background sound', 'todo', 'Can happen at the same time.', null, 'audio'),
  ], [['request', 'blockout'], ['blockout', 'props'], ['props', 'light'], ['blockout', 'sound']])),
  {
    id: 'tell', kind: 'notify', name: 'Tell the team', when: ['change'], people: [{ id: 'team', name: 'Level team', email: 'level-team@example.com' }],
    description: 'Notify node: collects changes of what is wired in, until you send them. Click its label to choose which changes. Press Send to see the message.',
  },
  { id: 'half', kind: 'chart', view: 'ring', scope: 'before', name: 'Level so far', description: 'Visualiser node: shows how everything before it is going. Click its label for another chart. Dependencies pass through it.' },
  { id: 'hero', kind: 'merge', sources: [keyFor('example-1-character/model'), keyFor('example-1-character/controls')], description: 'Merge node: follows one or more tasks in other networks. Click one to go there.' },
  { id: 'both', kind: 'combine', name: 'Level and character', description: 'Combine node: turns many wires into one. What comes after it waits for everything wired in.' },
  task('place', 'design', 'Put the character in', 'Has a single wire, and still waits for the level and the character.', 'todo'),
  task('test', 'qa', 'Playtest', 'Turns to awaiting by itself when everything before it is done.', 'todo'),
  { id: 'all', kind: 'chart', view: 'departments', scope: 'before', name: 'Everything by department', description: 'The same kind of node with another chart.' },
], [
  ['request', 'layout'], ['layout', 'build'], ['build', 'half'], ['half', 'both'], ['hero', 'both'], ['both', 'place'], ['place', 'test'], ['test', 'all'], ['all', 'done'],
  // The team was last told when nothing had started, so there is something to send.
  ['build', 'tell', 'todo'],
]);

/** Examples shown on the first visit. */
export const sampleGraphs = () => [characterModel(), attack(), everyNode()];
