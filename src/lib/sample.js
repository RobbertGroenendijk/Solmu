import { arrange, readGraph } from './graph.js';

const node = (id, department, name, description, tasks = [], kind = 'work') => ({
  id, kind, department, name, description,
  tasks: tasks.map(([tid, tname, status, tdesc]) => ({ id: tid, name: tname, status, description: tdesc })),
});

function example(id, nodes, wires) {
  // Rough heights, so the first layout already fits.
  const sizes = Object.fromEntries(nodes.map((n) => [n.id, { h: 105 + n.tasks.length * 34 + (n.tasks.length ? 60 : 0) }]));
  return arrange(readGraph({ id, nodes, wires: wires.map(([from, to]) => ({ from, to })) }), sizes);
}

const characterModel = () => example('example-model', [
  node('request', null, 'Make a character model', 'A playable character, from first sketch to working in the game.', [], 'request'),
  node('design', 'design', 'Character brief', 'Who the character is and what it needs to do.', [
    ['role', 'Role and abilities', 'done', 'What the player can do with this character.'],
    ['limits', 'Size and limits', 'done', 'Height, triangle budget and number of materials.'],
  ]),
  node('concept', 'concept', 'Character concept', 'Final look, ready to model from.', [
    ['shape', 'Silhouette sketches', 'done', 'A few options, pick one together.'],
    ['sheet', 'Final sheet', 'progress', 'Front, side and back, with material notes.'],
  ]),
  node('model', 'art3d', 'Character model', 'Game-ready model.', [
    ['block', 'Blockout', 'done', 'Simple shapes at the right proportions.'],
    ['final', 'Final model', 'awaiting', 'Clean topology that bends well at the joints.'],
    ['textures', 'Textures', 'awaiting', 'Follow the material notes on the final sheet.'],
  ]),
  node('anim', 'animation', 'Rig and animations', 'Skeleton and basic movement.', [
    ['rig', 'Rig', 'awaiting', 'Can start on the blockout.'],
    ['move', 'Idle, walk and run', 'awaiting', 'Looping, in place.'],
  ]),
  node('code', 'code', 'Add to the game', 'Character works in the main build.', [
    ['import', 'Import the character', 'awaiting', 'Model, skeleton and materials.'],
    ['blend', 'Blend the animations', 'awaiting', 'Smooth changes between idle, walk and run.'],
  ]),
  node('done', null, 'Done', 'The character can be played.', [], 'done'),
], [
  ['request', 'design'], ['design', 'concept'], ['concept/shape', 'model/block'], ['concept/sheet', 'model/final'],
  ['concept/sheet', 'model/textures'], ['model/block', 'anim/rig'], ['model/final', 'anim/move'],
  ['model', 'code/import'], ['anim/move', 'code/blend'], ['code', 'done'],
]);

const attack = () => example('example-attack', [
  node('request', null, 'Make an attack', 'A basic attack the player can use against enemies.', [], 'request'),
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
    ['damage', 'Apply damage', 'awaiting', 'Use the numbers from the design.'],
  ]),
  node('vfx', 'vfx', 'Attack effects', 'Make the hit easy to read.', [
    ['trail', 'Swing trail', 'awaiting', 'Follows the final animation.'],
    ['impact', 'Impact', 'awaiting', 'Plays where the attack lands.'],
  ]),
  node('audio', 'audio', 'Attack sounds', 'Swing and impact.', [
    ['swing', 'Swing', 'awaiting', 'A few variations, so it does not repeat.'],
    ['impact', 'Impact', 'awaiting', 'Different for hits and misses.'],
  ]),
  node('qa', 'qa', 'Test the attack', 'Check it against every enemy type.', [
    ['play', 'Play test', 'awaiting', 'Note anything that feels slow or unfair.'],
  ]),
  node('done', null, 'Done', 'The attack is in the game.', [], 'done'),
], [
  ['request', 'design'], ['design/timing', 'anim'], ['design/rules', 'code/damage'], ['anim/pose', 'code/input'],
  ['anim/final', 'vfx/trail'], ['code/input', 'vfx/impact'], ['anim/final', 'audio/swing'], ['code/input', 'audio/impact'],
  ['code', 'qa'], ['vfx', 'qa'], ['audio', 'qa'], ['qa', 'done'],
]);

/** Examples shown on the first visit. */
export const sampleGraphs = () => [characterModel(), attack()];
