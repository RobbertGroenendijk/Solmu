// Works out what is on the canvas and where, for one open graph.
import { hasSubTasks, isBoard, isEnd, linksOf, networkOf, passesOn, splitKey } from './graph.js';
import { GRID, arrange, arrangeBoard } from './layout.js';

// A frame shows the network of a task in place: a head like that of a card, and the sub-tasks below it.
export const HEAD = 52; // As high as a head with one label.
const SIDE = 60; // Room for the wires between the edge of a frame and the work inside.
const TOP = 24;
const FOOT = 56;
const CARD = { w: 264, h: 160 }; // Until a card has been measured.

const up = (v) => Math.ceil(v / GRID) * GRID;
const isWork = (n) => n.kind === 'work';

/** Whether showing networks in place makes a difference. */
export const hasNested = (graph) => graph.nodes.some((n) => isWork(n) && hasSubTasks(n));

/**
 * cards  = [{ key, node, graph, x, y }]
 * frames = [{ key, node, graph, x, y, w, h, depth }], outer frames before the ones inside them
 *          Cards of combine nodes also have pins: the ids of the wires into them, from top to bottom
 * wires  = [{ id, wire, graph, from: end, to: end }], where an end is { key, side }, and `to` has pin: the wire's id
 *          Those that come from outside start or end at a pin on the request or done node, and are in an outer graph
 * loose  = the same without a wire: how work without wires fits in
 *
 * Keys are paths from the open graph. With `expanded`, every task with sub-tasks becomes a frame. The request
 * and done nodes inside it are left out, since the two sides of the frame already stand for them.
 * sizes = { key: { w, h } } of the cards. step and space are those of arrange().
 */
export function buildScene(graph, { expanded = false, sizes = {}, step = 0, space = 'normal' } = {}) {
  const level = (g, prefix, depth) => {
    const nested = depth > 0;
    const keyOf = (key) => prefix + key;
    const main = isBoard(g);
    const nodes = nested || main ? g.nodes.filter((n) => !isEnd(n)) : g.nodes;
    const inside = new Map();
    const size = {};
    for (const n of nodes) {
      if (expanded && isWork(n) && hasSubTasks(n)) {
        const scene = level(networkOf(g, n.id), `${keyOf(n.id)}/`, depth + 1);
        inside.set(n.id, scene);
        size[n.id] = { w: up(scene.w + 2 * SIDE), h: up(HEAD + TOP + scene.h + FOOT) };
      } else size[n.id] = { ...CARD, ...sizes[keyOf(n.id)] };
    }

    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    const shown = new Set(nodes.map((n) => n.id));
    const between = g.wires.filter((w) => [w.from, w.to].every((k) => shown.has(splitKey(k).card)));
    const placed = expanded || g.auto ? (main ? arrangeBoard : arrange)({ ...g, nodes, wires: between }, size, step, space).nodes : nodes;
    const spots = new Map(placed.map((n) => [n.id, n]));
    const left = nested ? Math.min(...placed.map((n) => n.x)) : 0;
    const top = nested ? Math.min(...placed.map((n) => n.y)) : 0;

    const scene = { cards: [], frames: [], wires: [], loose: [] };
    const add = (dx, dy, other) => {
      const move = (item) => ({ ...item, x: item.x + dx, y: item.y + dy });
      scene.cards.push(...other.cards.map(move));
      scene.frames.push(...other.frames.map(move));
      scene.wires.push(...other.wires);
      scene.loose.push(...other.loose);
    };
    // In the order of where the wires come from, so they cross less.
    const pinsOf = (id) => g.wires.filter((w) => w.to === id).map((w) => {
      const { card, sub } = splitKey(w.from);
      const list = byId.get(card).sources || byId.get(card).inside?.nodes.map((n) => n.id) || [];
      return { id: w.id, y: spots.get(card)?.y ?? 0, row: sub ? list.indexOf(splitKey(sub).card) : -1 };
    }).sort((a, b) => a.y - b.y || a.row - b.row).map((p) => p.id).join(' ');
    for (const n of nodes) {
      const at = spots.get(n.id);
      const item = { key: keyOf(n.id), node: n, graph: g, x: at.x - left, y: at.y - top };
      if (inside.has(n.id)) {
        scene.frames.push({ ...item, ...size[n.id], depth });
        add(item.x + SIDE, item.y + HEAD + TOP, inside.get(n.id));
      } else scene.cards.push(n.kind === 'combine' ? { ...item, pins: pinsOf(n.id) } : item);
    }

    const [request, done] = ['request', 'done'].map((kind) => g.nodes.find((n) => n.kind === kind).id);
    const frame = prefix.slice(0, -1);
    const end = (key, side) => {
      if (nested && key === request) return { key: frame, side: 'in' };
      if (nested && key === done) return { key: frame, side: 'out' };
      return { key: keyOf(key), side };
    };
    const withPin = (l, pin) => ({ ...l, to: { ...l.to, pin } });
    const line = (id, from, to) => ({ id: prefix + id, graph: g, from: end(from, 'out'), to: end(to, 'in') });
    scene.wires.push(...g.wires.map((wire) => ({ ...withPin(line(wire.id, wire.from, wire.to), wire.id), wire })));
    // Tasks nobody wired up still start after the request and lead to the end.
    const work = g.wires.filter((w) => byId.get(splitKey(w.to).card).kind !== 'notify');
    const linked = (side) => new Set(work.map((w) => splitKey(w[side]).card));
    const [starts, ends] = [linked('to'), linked('from')];
    if (!nested && !main) {
      const links = linksOf(g);
      for (const { pin, graph: outer, wires } of links.in) {
        for (const { wire, near } of wires) {
          scene.wires.push({ id: `in ${wire.id}`, wire, graph: outer, from: { key: request, side: 'out', pin }, to: { key: near, side: 'in', pin: wire.id } });
          starts.add(splitKey(near).card);
        }
      }
      for (const { pin, graph: outer, wires } of links.out) {
        for (const { wire, near } of wires) {
          scene.wires.push({ id: `out ${wire.id}`, wire, graph: outer, from: { key: near, side: 'out' }, to: { key: done, side: 'in', pin } });
          ends.add(splitKey(near).card);
        }
      }
    }
    // Requests don't have a common start or end.
    for (const node of main ? [] : g.nodes.filter((n) => isWork(n) || passesOn(n))) {
      const { id } = node;
      if (passesOn(node) && !starts.has(id)) continue; // It has nothing to pass on yet.
      if (!starts.has(id)) scene.loose.push(line(`${id} in`, request, id));
      if (!ends.has(id)) scene.loose.push(line(`${id} out`, id, done));
    }
    return {
      ...scene,
      placed: main ? [...g.nodes.filter(isEnd), ...placed] : placed,
      w: Math.max(0, ...placed.map((n) => n.x - left + size[n.id].w)),
      h: Math.max(0, ...placed.map((n) => n.y - top + size[n.id].h)),
    };
  };
  const scene = level(graph, '', 0);
  scene.frames.sort((a, b) => a.depth - b.depth);
  return scene;
}
