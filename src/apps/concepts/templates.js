// Boards to start from. A few come with Solmu, and you can keep your own. Those are kept in the browser as a canvas of their own, in which
// every template is a collage with its nodes inside. That way they are read, and their pictures kept, like those of any other.
import { BOX_COLORS, makeBox } from '../../lib/boxes.js';
import { newId } from '../../lib/graph.js';
import { ENDS, cornerOf, insideOf, isBox, isEnd, isNode, titleOf, widthOf } from './cards.js';
import { copied, makeCollage, makeImage, makePalette, makeText, makeWire, moved, withInside, withMarks } from './items.js';
import { loadCanvas, saveCanvas } from './store.js';

export const SHELF = 'templates.'; // Not an id that a project can have.

const paint = (name) => BOX_COLORS.find(([n]) => n === name)[1];
const text = (x, y, name, words, more) => ({ ...makeText({ ...insideOf('text', { x, y }), w: 280, h: 60 }, { size: 16, color: '#ffffff', fill: null }), name, text: words, ...more });
const collage = (x, y, name, about, w = 360) => ({ ...makeCollage([], w), ...insideOf('collage', { x, y }), name, about });
const palette = (x, y, name, colors) => ({ ...makePalette(insideOf('palette', { x, y }), colors.map((color) => ({ color }))), name });
const group = (title, color, nodes, x, y, w, h) => ({ ...makeBox('group', x, y), w, h, title, color: paint(color), nodes: nodes.map((n) => n.id) });
const hint = (x, y, title, words) => ({ ...makeBox('note', x, y), w: 300, title, text: words });

function character() {
  const who = text(0, 0, 'Who is it?', 'Name, age, and what they want.\nWhat do you have to know about them at first sight?', { department: 'narrative' });
  const shape = collage(440, 0, 'Silhouettes', 'Can you tell who it is from the outline alone?');
  const face = collage(440, 560, 'Faces and expressions', '');
  const wear = collage(1180, 0, 'Clothes and gear', 'What do they carry, and why?');
  const colors = palette(1180, 560, 'Colours', ['#2f3b52', '#a8483f', '#d8b04a', '#e9e2d0']);
  const sheet = text(1900, 200, 'Character sheet', 'Front, side and back, with the colours. Goes to 3D when it is approved.', { department: 'concept', forApproval: true });
  return [who, shape, face, wear, colors, sheet, ...[[who, shape], [who, face], [shape, wear], [face, colors], [wear, sheet], [colors, sheet]].map(([a, b]) => makeWire(a, b))];
}
function environment() {
  const place = text(0, 0, 'What is this place?', 'Who lives here? What happened before the player came?', { department: 'narrative' });
  const mood = collage(440, 0, 'Mood and light', 'Time of day, weather and colour');
  const marks = collage(440, 560, 'Landmarks', 'What do you see from far away?');
  const parts = collage(1180, 0, 'Buildings and props', 'What is used again and again?');
  const plants = collage(1180, 560, 'Nature', 'Ground, plants and water');
  const route = text(1900, 0, 'The way through', 'Where do you come in, what pulls you on, and where do you end?', { department: 'level' });
  const key = text(1900, 280, 'Key art', 'One picture with all of it together.', { department: 'concept', forApproval: true });
  return [place, mood, marks, parts, plants, route, key, ...[[place, mood], [place, marks], [mood, parts], [marks, plants], [marks, route], [parts, key], [plants, key]].map(([a, b]) => makeWire(a, b))];
}
function moodboard() {
  const [look, light, feel] = [collage(40, 80, 'Look', ''), collage(740, 80, 'Light', ''), collage(40, 620, 'Materials', '')];
  const colors = palette(740, 620, 'Colours', ['#9fd0e6', '#6c9a5b', '#a39a8b', '#a8483f', '#3f7f96', '#d8b04a']);
  const not = collage(1500, 80, 'Not like this', 'Just as useful: what to stay away from');
  return [group('What we want', 'Green', [look, light, feel, colors], 0, 0, 1400, 1060), group('What we don’t want', 'Red', [not], 1460, 0, 700, 500), look, light, feel, colors, not, hint(1460, 560, 'In three words', 'Calm, overgrown, old')];
}
function beats() {
  const names = ['Start', 'Something happens', 'It gets harder', 'The turn', 'The end'];
  const all = names.map((name, k) => collage(k * 720, 0, name, k ? '' : 'Drop sketches or screenshots in each of these.', 300));
  return [...all, ...all.slice(1).map((b, k) => makeWire(all[k], b))];
}
/** Those that come with Solmu: { id, name, about, make }, where make gives new nodes. */
export const READY = [
  { id: 'character', name: 'Character', about: 'From who it is to a character sheet', make: character },
  { id: 'environment', name: 'Environment', about: 'Mood, landmarks, buildings, and the way through', make: environment },
  { id: 'moodboard', name: 'Moodboard', about: 'What you want and what you don’t, with colours', make: moodboard },
  { id: 'storyboard', name: 'Storyboard', about: 'Five steps of a scene after each other', make: beats },
];

/** Something as it is before anyone starts on it: without statuses, approvals, tasks and what was said. */
const asNew = ({ status, approved, approvals, comments, task, n, ...i }) => ({ ...i, ...(i.kind === 'approval' ? { approvals: undefined } : {}), ...(i.inside ? { inside: i.inside.filter((o) => o.kind !== 'remark').map((o) => ({ ...asNew(o), ...(o.n ? { n: o.n } : {}) })) } : {}) });
/** A template of these nodes, with what is on them and the wires between them. */
export function templateOf(items, ids, name = '') {
  const own = items.filter((i) => ids.has(i.id) && (isNode(i) || isBox(i)) && !isEnd(i));
  const all = withMarks(items, withInside(items, new Set(own.map((i) => i.id))));
  const inside = items.filter((i) => i.kind !== 'remark' && (i.kind === 'wire' ? all.has(i.from) && all.has(i.to) : all.has(i.id))).map(asNew);
  return { ...makeCollage([]), id: newId(), name: name || (own.length === 1 ? titleOf(own[0]) : 'My template'), inside };
}
/** A board with the nodes of a template added, in new copies, with the middle of them at a spot, or below what is there without one: { items, ids }. */
export function withTemplate(items, list, spot) {
  const bare = list.filter((i) => !isEnd(i) && !(i.kind === 'wire' && [i.from, i.to].some((id) => ENDS.includes(id)))).map(asNew);
  const made = copied(bare, new Set(bare.map((i) => i.id)), 0).items.slice(bare.length);
  const nodes = made.filter((i) => isNode(i) || isBox(i));
  const ids = new Set(nodes.map((i) => i.id));
  const middle = (low, high) => (Math.min(...low) + Math.max(...high)) / 2;
  const at = { x: middle(nodes.map((i) => cornerOf(i).x), nodes.map((i) => cornerOf(i).x + widthOf(i))), y: middle(nodes.map((i) => cornerOf(i).y), nodes.map((i) => i.y + i.h)) };
  const there = items.filter((i) => (isNode(i) || isBox(i)) && !isEnd(i));
  const [dx, dy] = spot || !there.length ? [(spot?.x || 0) - at.x, (spot?.y || 0) - at.y]
    : [Math.min(...there.map((i) => cornerOf(i).x)) - Math.min(...nodes.map((i) => cornerOf(i).x)), Math.max(...there.map((i) => i.y + i.h)) + 260 - Math.min(...nodes.map((i) => cornerOf(i).y))];
  return { items: [...items, ...moved(made, ids, Math.round(dx), Math.round(dy))], ids };
}

// ---- Your own ----

export const loadTemplates = async () => (await loadCanvas(SHELF)).items;
/** Changes your own templates, and gives what there is then. */
export async function changeTemplates(fn) {
  const was = await loadCanvas(SHELF);
  return (await saveCanvas(SHELF, fn(was.items), was)).items;
}
