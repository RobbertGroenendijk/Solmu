// How you like to work. Settings are kept in this browser, apart from the requests.

const ON_OFF = [{ id: 'on', name: 'On' }, { id: 'off', name: 'Off' }];

/** Every setting on the settings page. The first option is the default. */
export const SETTINGS = [
  {
    id: 'sub-tasks',
    name: 'New sub-tasks',
    options: [
      { id: 'parallel', name: 'In parallel', hint: 'They can all start at the same time. You add wires where one has to wait.' },
      { id: 'sequence', name: 'One after another', hint: 'Each new one gets a wire from the one before it.' },
    ],
  },
  {
    id: 'align',
    name: 'Cards in new requests',
    options: [{ id: 'center', name: 'Align center' }, { id: 'top', name: 'Align top' }, { id: 'bottom', name: 'Align bottom' }],
  },
  {
    id: 'all-networks',
    name: 'Tasks with sub-tasks',
    options: [
      { id: 'off', name: 'List', hint: 'The card lists its sub-tasks.' },
      { id: 'on', name: 'Networks', hint: 'All networks are laid out in one view.' },
    ],
  },
  { id: 'snap', name: 'Snap to grid', options: ON_OFF },
];

const key = (id) => `solmu:${id}`;

export function loadSettings() {
  return Object.fromEntries(SETTINGS.map(({ id, options }) => {
    let stored = null;
    try { stored = localStorage.getItem(key(id)); } catch { /* Storage is unavailable. */ }
    return [id, (options.find((o) => o.id === stored) || options[0]).id];
  }));
}

export function saveSetting(id, value) {
  try { localStorage.setItem(key(id), value); } catch { /* Forgotten after this visit. */ }
}
