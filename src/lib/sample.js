import { arrange, readGraph } from './graph.js';

const node = (id, department, name, description, tasks = [], kind = 'work') => ({
  id, kind, department, name, description,
  tasks: tasks.map(([tid, tname, status, tdesc, network]) => ({ id: tid, name: tname, status, description: tdesc, network })),
});

function example(id, nodes, wires) {
  // Rough heights, so the first layout already fits.
  const sizes = Object.fromEntries(nodes.map((n) => [n.id, { h: 105 + n.tasks.length * 34 + (n.tasks.length ? 60 : 0) }]));
  return arrange(readGraph({ id, auto: true, nodes, wires: wires.map(([from, to]) => ({ from, to })) }), sizes);
}

// The network inside the final sheet, one level down.
const finalSheet = () => example('final-sheet', [
  node('request', null, '', '', [], 'request'),
  node('views', 'concept', 'Line art', 'Every side of the character, in the same pose.', [
    ['front', 'Front', 'done', 'Arms slightly out, so the sides stay visible.'],
    ['side', 'Side and back', 'done', 'Line up the heights with the front.'],
  ]),
  node('colours', 'concept', 'Colours', 'What everything is made of.', [
    ['base', 'Base colours', 'progress', 'Two variations next to each other.'],
    ['materials', 'Material notes', 'todo', 'Cloth, metal and skin, with photos.'],
  ]),
  node('face', 'concept', 'Face', 'Close-up for the model and the portrait.', [
    ['expressions', 'Expressions', 'todo', 'Neutral, happy and angry.'],
  ]),
  node('review', 'design', 'Review', 'Check the sheet against the brief.', [
    ['approve', 'Approve the sheet', 'todo', 'With the art director.'],
  ]),
  node('done', null, 'Done', 'The sheet is ready to model from.', [], 'done'),
], [
  ['request', 'views'], ['views/front', 'colours'], ['views/front', 'face'], ['colours', 'review'], ['face', 'review'], ['review', 'done'],
]);

// Four departments can work side by side once the concept and the controls are there.
const characterModel = () => example('example-character-2', [
  node('request', null, 'Make a character model', 'A playable character, from first sketch to working in the game.', [], 'request'),
  node('design', 'design', 'Character brief', 'Who the character is and what it needs to do.', [
    ['role', 'Role and abilities', 'done', 'What the player can do with this character.'],
    ['limits', 'Size and limits', 'done', 'Height, triangle budget and number of materials.'],
  ]),
  node('concept', 'concept', 'Character concept', 'Final look, ready to model from.', [
    ['shape', 'Silhouette sketches', 'done', 'A few options, pick one together.'],
    ['sheet', 'Final sheet', 'todo', 'Front, side and back, with material notes.', finalSheet()],
  ]),
  node('controls', 'code', 'Character controls', 'Move a stand-in through a test level.', [
    ['move', 'Walk and run', 'done', 'Speeds from the brief.'],
    ['jump', 'Jump', 'progress', 'Feels good before any animation is added.'],
  ]),
  node('model', 'art3d', 'Character model', 'Game-ready model.', [
    ['block', 'Blockout', 'progress', 'Simple shapes at the right proportions.'],
    ['final', 'Final model', 'todo', 'Clean topology that bends well at the joints.'],
    ['textures', 'Textures', 'todo', 'Follow the material notes on the final sheet.'],
  ]),
  node('portrait', 'ui', 'Character portrait', 'Picture for the menu and the health bar.', [
    ['draw', 'Draw the portrait', 'todo', 'Based on the final sheet.'],
  ]),
  node('sounds', 'audio', 'Character sounds', 'Voice and movement.', [
    ['voice', 'Voice', 'todo', 'Fits the look of the final sheet.'],
    ['steps', 'Footsteps', 'todo', 'Fits the walk and run speeds.'],
  ]),
  node('anim', 'animation', 'Character animations', 'Made on a stand-in skeleton.', [
    ['walk', 'Idle, walk and run', 'todo', 'Fits the walk and run speeds.'],
    ['jump', 'Jump', 'todo', 'Fits the timing of the controls.'],
  ]),
  node('build', 'code', 'Add to the game', 'Everything together in the main build.', [
    ['import', 'Import the character', 'todo', 'Model, materials and animations.'],
    ['test', 'Play test', 'todo', 'Run through every level once.'],
  ]),
  node('done', null, 'Done', 'The character can be played.', [], 'done'),
], [
  ['request', 'design'], ['design', 'concept'], ['design', 'controls'],
  ['concept/shape', 'model/block'], ['concept/sheet', 'model/final'], ['concept/sheet', 'model/textures'],
  ['concept/sheet', 'portrait'], ['concept/sheet', 'sounds/voice'], ['controls/move', 'sounds/steps'],
  ['controls/move', 'anim/walk'], ['controls/jump', 'anim/jump'],
  ['model', 'build'], ['portrait', 'build'], ['sounds', 'build'], ['anim', 'build'], ['build', 'done'],
]);

// Starts out untidy with auto layout off, to show what the button does.
const UNTIDY = {
  request: [330, 520], design: [0, 60], anim: [700, 330], code: [360, -60], vfx: [20, 700], audio: [1060, 40], qa: [690, 700], done: [1080, 560],
};
const untidy = (graph) => ({
  ...graph, auto: false, nodes: graph.nodes.map((n) => ({ ...n, x: UNTIDY[n.id][0], y: UNTIDY[n.id][1] })),
});

const attack = () => untidy(example('example-untidy', [
  node('request', null, 'Make an attack', 'A basic attack against enemies. Turn on Auto layout to sort these nodes.', [], 'request'),
  node('design', 'design', 'Attack design', 'How the attack works and feels.', [
    ['rules', 'Damage and range', 'done', 'Numbers to start testing with.'],
    ['timing', 'Timing', 'done', 'Length of the wind-up, hit and recovery.'],
  ]),
  node('anim', 'animation', 'Attack animation', 'Wind-up, hit and recovery.', [
    ['pose', 'Rough poses', 'done', 'Enough to test the timing.'],
    ['final', 'Final animation', 'progress', 'Polish once the timing is approved.'],
  ]),
  node('code', 'code', 'Attack gameplay', 'Attack works in the main build.', [
    ['input', 'Input and hit detection', 'progress', 'Works with the rough poses.'],
    ['damage', 'Apply damage', 'todo', 'Use the numbers from the design.'],
  ]),
  node('vfx', 'vfx', 'Attack effects', 'Make the hit easy to read.', [
    ['trail', 'Swing trail', 'todo', 'Follows the final animation.'],
    ['impact', 'Impact', 'todo', 'Plays where the attack lands.'],
  ]),
  node('audio', 'audio', 'Attack sounds', 'Swing and impact.', [
    ['swing', 'Swing', 'todo', 'A few variations, so it does not repeat.'],
    ['impact', 'Impact', 'todo', 'Different for hits and misses.'],
  ]),
  node('qa', 'qa', 'Test the attack', 'Check it against every enemy type.', [
    ['play', 'Play test', 'todo', 'Note anything that feels slow or unfair.'],
  ]),
  node('done', null, 'Done', 'The attack is in the game.', [], 'done'),
], [
  ['request', 'design'], ['design/timing', 'anim'], ['design/rules', 'code/damage'], ['anim/pose', 'code/input'],
  ['anim/final', 'vfx/trail'], ['code/input', 'vfx/impact'], ['anim/final', 'audio/swing'], ['code/input', 'audio/impact'],
  ['code', 'qa'], ['vfx', 'qa'], ['audio', 'qa'], ['qa', 'done'],
]));

/** Examples shown on the first visit. */
export const sampleGraphs = () => [characterModel(), attack()];
