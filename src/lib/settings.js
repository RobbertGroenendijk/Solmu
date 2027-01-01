// How you like to work. Settings are kept in this browser, apart from the boards.
import { CHARTS, TRIGGERS } from '../config.js';
import { currentDepartments } from './departments.js';

const ON_OFF = [{ id: 'on', name: 'On' }, { id: 'off', name: 'Off' }];

/**
 * The settings page. The first option of a setting is the default, unless `usual` names another one.
 * A setting that is only on or off shows as a switch, and one with `asList` as a list to choose from.
 */
export const GROUPS = [
  {
    name: 'Grid and snapping',
    settings: [
      { id: 'snap', name: 'Snap to grid', options: ON_OFF, hint: 'Hold Alt while you move a card to place it freely.' },
      { id: 'grid-size', name: 'Grid size', usual: '20', options: [{ id: '10', name: 'Small' }, { id: '20', name: 'Medium' }, { id: '40', name: 'Large' }], hint: 'The steps in which cards snap.' },
      {
        id: 'grid',
        name: 'Grid on the canvas',
        options: [
          { id: 'lines', name: 'Lines' },
          { id: 'dots', name: 'Dots' },
          { id: 'hidden', name: 'Hidden', hint: 'It still shows while you move a card that snaps.' },
        ],
      },
      { id: 'reach', name: 'Wires snap to pins', usual: '22', options: [{ id: '12', name: 'Up close' }, { id: '22', name: 'Nearby' }, { id: '44', name: 'From afar' }], hint: 'How near to a pin you have to let go of a wire.' },
    ],
  },
  {
    name: 'Canvas',
    settings: [
      {
        id: 'wheel',
        name: 'Scrolling',
        options: [
          { id: 'zoom', name: 'Zooms', hint: 'Drag the canvas to move around.' },
          { id: 'move', name: 'Moves the canvas', hint: 'Pinch, or hold Ctrl or Cmd, to zoom. This suits a trackpad.' },
        ],
      },
      { id: 'space', name: 'Space between cards', usual: 'normal', options: [{ id: 'compact', name: 'Compact' }, { id: 'normal', name: 'Normal' }, { id: 'wide', name: 'Wide' }], hint: 'Where auto layout is on.' },
      { id: 'map', name: 'Overview map', options: ON_OFF, hint: 'In the corner of the concept graph. Press or drag in it to go there.' },
      { id: 'panel', name: 'Start with Parameters open', options: ON_OFF, hint: 'On a phone it always starts closed.' },
    ],
  },
  {
    name: 'Wires', // The dialog shows a preview with this group.
    settings: [
      {
        id: 'wires',
        name: 'Shape',
        asList: true,
        options: [
          { id: 'curved', name: 'Curved' }, { id: 'rounded', name: 'Rounded corners' }, { id: 'stepped', name: 'Sharp corners' },
          { id: 'angled', name: 'Angled' }, { id: 'straight', name: 'Straight' },
        ],
      },
      { id: 'wire-width', name: 'Width', usual: 'normal', options: [{ id: 'thin', name: 'Thin' }, { id: 'normal', name: 'Normal' }, { id: 'thick', name: 'Thick' }, { id: 'bold', name: 'Bold' }] },
      {
        id: 'wire-color',
        name: 'Colour',
        options: [
          { id: 'done', name: 'Done or not', hint: 'Green when the task a wire comes from is done, purple when it was cut, and grey otherwise.' },
          { id: 'status', name: 'Task status', hint: 'Each wire has the colour of the task it comes from.' },
        ],
      },
      { id: 'arrows', name: 'Arrows', options: [{ id: 'off', name: 'None' }, { id: 'middle', name: 'Middle' }, { id: 'end', name: 'End' }], hint: 'They point the way the work flows.' },
    ],
  },
  {
    name: 'Cards',
    settings: [
      {
        id: 'all-networks',
        name: 'Tasks with sub-tasks',
        options: [
          { id: 'off', name: 'List', hint: 'The card lists its sub-tasks.' },
          { id: 'on', name: 'Boards', hint: 'All boards are laid out in one view.' },
        ],
      },
      {
        id: 'cards',
        name: 'Lists on cards start',
        options: [
          { id: 'open', name: 'Open', hint: 'Collapse one with the arrow above its sub-tasks. Changing this applies to every card.' },
          { id: 'collapsed', name: 'Collapsed', hint: 'A card shows how many sub-tasks it has. Changing this applies to every card.' },
        ],
      },
      { id: 'list-length', name: 'Longest list on a card', usual: '8', options: [{ id: '5', name: '5' }, { id: '8', name: '8' }, { id: '15', name: '15' }, { id: 'all', name: 'No limit' }], hint: 'The rest folds away.' },
      { id: 'descriptions', name: 'Descriptions', options: [{ id: 'full', name: 'In full' }, { id: 'short', name: 'Two lines' }, { id: 'hidden', name: 'Hidden' }] },
      { id: 'time', name: 'Time estimates', options: ON_OFF, hint: 'A field on every task, and a bar at the bottom with the time per department.' },
      { id: 'needs', name: 'Show what a task needs', options: ON_OFF, hint: 'The unfinished work a task is waiting for.' },
    ],
  },
  {
    name: 'Backups',
    settings: [
      { id: 'remind', name: 'Remind me to make a backup', usual: '7', asList: true, options: [{ id: '1', name: 'Every day' }, { id: '7', name: 'Every week' }, { id: '30', name: 'Every month' }, { id: '0', name: 'Never', hint: 'Clearing this browser’s data deletes all your work.' }], hint: 'Only when something changed since the last one.' },
    ],
  },
  {
    name: 'New boards and nodes',
    settings: [
      { id: 'auto', name: 'Auto layout on new boards', options: ON_OFF },
      { id: 'align', name: 'Cards on new boards', asList: true, options: [{ id: 'same', name: 'As on the board around it' }, { id: 'center', name: 'Align center' }, { id: 'top', name: 'Align top' }, { id: 'bottom', name: 'Align bottom' }] },
      {
        id: 'sub-tasks',
        name: 'New tasks',
        options: [
          { id: 'parallel', name: 'In parallel', hint: 'They can all start at the same time. You add wires where one has to wait.' },
          { id: 'sequence', name: 'One after another', hint: 'Each new one gets a wire from the one before it.' },
        ],
      },
      { id: 'department', name: 'Department of new tasks', asList: true, get options() { return [{ id: 'none', name: 'None' }, ...currentDepartments()]; }, hint: 'Sub-tasks take over the department of the task they are in. A project that does not use this department leaves it empty.' },
      { id: 'chart', name: 'New visualisers show', asList: true, options: CHARTS.map(({ id, name }) => ({ id, name })) },
      { id: 'trigger', name: 'New notify nodes listen for', asList: true, options: TRIGGERS.map(({ id, name }) => ({ id, name })) },
    ],
  },
];

export const SETTINGS = GROUPS.flatMap((group) => group.settings);
export const isSwitch = ({ options }) => options === ON_OFF;

const usualOf = ({ usual, options }) => usual || options[0].id;
export const defaults = () => Object.fromEntries(SETTINGS.map((s) => [s.id, usualOf(s)]));

const key = (id) => `solmu:${id}`;

export function loadSettings() {
  return Object.fromEntries(SETTINGS.map((setting) => {
    let stored = null;
    try { stored = localStorage.getItem(key(setting.id)); } catch { /* Storage is unavailable. */ }
    return [setting.id, setting.options.some((o) => o.id === stored) ? stored : usualOf(setting)];
  }));
}

export function saveSetting(id, value) {
  try { localStorage.setItem(key(id), value); } catch { /* Forgotten after this visit. */ }
}
