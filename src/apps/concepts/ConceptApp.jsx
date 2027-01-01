import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackupReminder, MoreMenu, ProjectMenu, SuiteMenu, useMessage } from '../../components/AppBar.jsx';
import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import { Icon } from '../../components/Icons.jsx';
import MergeDialog from '../../components/MergeDialog.jsx';
import { MessageDialog } from '../../components/NotifyDialog.jsx';
import ProgressBar from '../../components/ProgressBar.jsx';
import SettingsDialog from '../../components/SettingsDialog.jsx';
import TaskMenu from '../../components/TaskMenu.jsx';
import { departmentOf } from '../../lib/departments.js';
import { downloadBlob } from '../../lib/files.js';
import { toggled, youIn } from '../../lib/approval.js';
import { graphsAlong, locate, mergeSources, nodeOf, pathOf, setFlag, titleOf } from '../../lib/graph.js';
import { toGrid } from '../../lib/layout.js';
import { me } from '../../lib/me.js';
import { peopleIn } from '../../lib/people.js';
import { nameOf } from '../../lib/projects.js';
import { isTeam } from '../../lib/shared.js';
import { load } from '../../lib/storage.js';
import { resetSettings, useSettings } from '../../lib/useSettings.js';
import { saveBackup, saveProject } from '../everything.js';
import ConceptCanvas from './ConceptCanvas.jsx';
import ConceptOptions from './ConceptOptions.jsx';
import ConceptPanel from './ConceptPanel.jsx';
import { ENDS, HUB, hasList, insideOf, isEnd, isNode, isSet, widthOf } from './cards.js';
import { bridged, combined, edited, flowOf, inOrder, keepingEnds, wireProblem, withEnds } from './flow.js';
import * as c from './items.js';
import { everyOf, keyIn, keyOf, listAt, pathTo } from './nest.js';
import { EXAMPLE_TOP, hasExample } from './example.js';
import { asPicture, drawExample, takeIn } from './pictures.js';
import { carries, picturesIn } from './sets.js';
import { checked, messageOf } from './requests.js';
import { exampleFor, useConcept } from './useConcept.js';
import { tasksIn, useBoard } from './useRequests.js';

const USES = ['snap', 'grid-size', 'grid', 'reach', 'wheel', 'panel', 'remind']; // The settings that this app has something to do with.
const TEXT = 260; // The width of a new text node.
const OPPOSITE = { left: 'right', right: 'left' };
const isTyping = (el) => el?.closest?.('input, textarea, select');
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Nodes with images and text from a start to a done node, and wires that show how they relate. */
export default function ConceptApp({ app, onApp, project, projects, onOpenProject, onManage, goal }) {
  const { items: whole, change: put, undo, redo, store, canUndo, canRedo, isSaved } = useConcept(project.id);
  const [opened, setOpened] = useState([]); // The ids of the collages that lead to the open board.
  // Undo, or another tab, can take away the collage that you are in.
  const path = useMemo(() => { let there = opened; while (whole && !listAt(whole, there)) there = there.slice(0, -1); return there; }, [whole, opened]);
  const kept = whole && listAt(whole, path);
  /** Changes the board at the end of a path. */
  const edit = useCallback((to, fn, ...how) => put((all) => edited(all, to, fn), ...how), [put]);
  /** The same for the open board, and for the one that something is on. */
  const change = (fn, ...how) => edit(path, fn, ...how);
  const changeFor = (id, fn, ...how) => { const to = pathTo(whole, id); if (to) edit(to, fn, ...how); };
  const board = useBoard(project.id, Boolean(whole && everyOf(whole).some((i) => i.kind === 'request'))); // Of the task graph, for the tasks that fulfil requests.
  const tasks = useMemo(() => tasksIn(board), [board]);
  const now = useMemo(() => whole && withEnds(checked(whole, tasks)), [whole, tasks]);
  const graphs = useMemo(() => now && graphsAlong(flowOf(now), path), [now, path]);
  const items = useMemo(() => now && withEnds(listAt(now, path)), [now, path]);
  const [choosing, setChoosing] = useState(null); // { id, from } while a task is chosen for a request
  const [telling, setTelling] = useState(null); // The id of the request that departments get a message about
  const flow = graphs?.at(-1);
  const isEmpty = !kept?.some((i) => !isEnd(i));
  const [barsOpen, setBarsOpen] = useState(false);
  const [settings, setSetting] = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selected, choose] = useState(() => new Set());
  const [lit, setLit] = useState(null); // The item that is lit with what it is connected to.
  const setSelected = useCallback((next) => { choose(next); setLit(null); }, []);
  const focused = items && lit && pathTo(items, lit) ? lit : null;
  const focus = (id) => { choose(new Set([id])); setLit(focused === id ? null : id); };
  const [marking, setMarking] = useState(null); // The id of the item that you draw on the picture for.
  const [pen, setPen] = useState({ width: c.WIDTHS[1][1], shape: 'free' });
  const [typing, setTyping] = useState(null); // The id of the text node that is being typed in.
  const [message, setMessage] = useMessage();
  const [pane, setPane] = useState(() => window.innerWidth > 760 && settings.panel === 'on');
  const [merging, setMerging] = useState(null); // { id } to change a merge node, or { spot, from } for a new one
  const [isBusy, setBusy] = useState(false);
  const canvas = useRef(null);
  const file = useRef(null);
  const say = (text, canBeUndone = false) => setMessage({ text, undo: canBeUndone });
  const land = settings.snap === 'on' ? (v) => toGrid(v, Number(settings['grid-size'])) : Math.round;

  // You can select what is in a collage without opening it. Then it is about the board inside that.
  const near = (items && selected.size && pathTo(items, [...selected][0])) || [];
  const there = [...path, ...near];
  const list = items && (near.length ? withEnds(listAt(items, near)) : items);
  const flowThere = useMemo(() => now && graphsAlong(graphs[0], there).at(-1), [graphs, there.join()]);
  const changeThere = (fn, ...how) => edit(there, fn, ...how);
  const chosen = (list || []).filter((i) => selected.has(i.id));
  const ids = new Set(chosen.map((i) => i.id));
  const itemAt = (id) => everyOf(items).find((i) => i.id === id);
  const forItem = marking && itemAt(marking);
  const isMarking = Boolean(forItem);
  const own = new Set(chosen.filter((i) => !isEnd(i)).map((i) => i.id)); // The ends always stay, and there is one of each.
  const focusSoon = (id) => setTimeout(() => { const el = document.getElementById(id); el?.focus(); el?.select(); }, 30);
  const nameSoon = () => { if (pane && window.innerWidth > 760) focusSoon('concept-name'); };

  // ---- New nodes ----

  /** The corner of a new node of this size. Pulled from a pin, the pin that faces it lands on the spot. */
  const cornerAt = (spot, w, from) => {
    const [dx] = from?.dir || [0];
    const at = !from ? spot : { x: spot.x - (dx < 0 ? w : 0), y: spot.y - 22 };
    return { x: land(at.x), y: land(at.y) };
  };
  /** The wire between a new node and the pin that it was pulled from, if any. */
  const wireTo = (all, from, id) => (from && (ENDS.includes(from.id) || all.some((i) => i.id === from.id)) ? [c.makeWire(...inOrder(new Map(withEnds(all).map((i) => [i.id, i])), from, { id, side: OPPOSITE[from.side || 'right'] }))] : []);
  /** The first node makes the ends go aside, so they have to come in view. */
  const frameFirst = () => { if (isEmpty) setTimeout(() => canvas.current?.frame(), 80); };

  /** A node for a picture, not too large. */
  const nodeFor = ({ src, w, h, name }) => { const f = Math.min(1, 380 / w, 380 / h); return c.makeImage(src, name, { x: 0, y: 0, w: Math.round(w * f), h: Math.round(h * f) }); };
  const waiting = useRef([]); // Where the pictures go that you are choosing now, the pin they are for, and the collage, as below.
  /** Every picture gets a node of its own, or they go in a collage: into is the id of one, or 'new'. */
  const addFiles = async (files, spot = null, from = null, into = null) => {
    const pictures = files.filter((f) => f.type.startsWith('image/'));
    if (!files.length) { say('That can’t be copied from another page. Save the picture first, or copy it and paste it here.'); return; }
    if (!pictures.length) { say('Only pictures can be added for now.'); return; }
    setBusy(true);
    const made = [];
    let isFull = false;
    for (const f of pictures) { try { made.push(await takeIn(f)); } catch (error) { isFull ||= /quota/i.test(`${error?.name} ${error?.message}`); } } // eslint-disable-line no-await-in-loop
    setBusy(false);
    if (made.length && into === 'new') {
      const collage = c.makeCollage(made.map(nodeFor));
      const placed = { ...collage, ...insideOf('collage', cornerAt(spot || canvas.current.spot(), widthOf(collage), from)) };
      change((all) => [...all, placed, ...wireTo(all, from, placed.id)]);
      setSelected(new Set([placed.id]));
      frameFirst();
      nameSoon();
    } else if (made.length && into) {
      const to = pathTo(whole, into);
      if (to) edit([...to, into], (all) => c.withImages(all, made.map(nodeFor)));
      setSelected(new Set([into]));
    } else if (made.length) {
      const at = spot || canvas.current.spot();
      const images = made.map(nodeFor);
      const [last, nodeW] = [c.laidOut(images).at(-1), widthOf(images[0])];
      const columns = Math.ceil(Math.sqrt(images.length));
      // Without a spot of their own, all of them together go in the middle.
      const placed = c.laidOut(images, spot ? cornerAt(at, nodeW, from) : { x: at.x - ((columns - 1) * 700 + nodeW) / 2, y: at.y - (last.y + last.h) / 2 }, land);
      change((all) => [...all, ...placed, ...placed.flatMap((i) => wireTo(all, from, i.id))]);
      setSelected(new Set(placed.map((i) => i.id)));
      frameFirst();
      if (placed.length === 1) nameSoon();
    }
    const lost = pictures.length - made.length;
    if (lost) say(isFull ? 'There is no room left in this browser for more pictures.' : `${lost === 1 ? 'One picture' : `${lost} pictures`} could not be read.`);
  };
  const addText = (spot, from = null, text = '') => {
    const made = { ...c.makeText({ ...insideOf('text', cornerAt(spot, TEXT, from)), w: TEXT, h: 40 }, { size: 16, color: c.COLORS[0][1], fill: null }), text };
    change((all) => [...all, made, ...wireTo(all, from, made.id)]);
    setSelected(new Set([made.id]));
    frameFirst();
    if (!text) setTyping(made.id);
  };
  const addHub = (kind, spot, from, sources) => {
    const made = c.makeHub(kind, insideOf(kind, cornerAt(spot, HUB, from)), sources);
    change((all) => [...all, made, ...wireTo([...all, made], from, made.id)]);
    setSelected(new Set([made.id]));
    frameFirst();
  };
  const pickSources = (sources) => {
    if (merging.id) changeFor(merging.id, (all) => c.patched(all, new Set([merging.id]), { sources })); else addHub('merge', merging.spot, merging.from, sources);
    setMerging(null);
  };
  /** Pulled from a node, a new merge node comes before that. */
  const canMerge = () => mergeSources(merging.id ? graphsAlong(graphs[0], pathTo(whole, merging.id)).at(-1) : flow, { nearby: true, ...(merging.id ? { id: merging.id } : merging.from ? { before: keyOf(items.find((i) => i.id === merging.from.id)) } : {}) }).filter((s) => { const at = merging.id ? pathTo(whole, merging.id) : path; return at.every((id, k) => pathOf(s.graph)[k] === id); }); // Here or in a collage that is here.
  const addNode = (kind, spot, from) => {
    if (kind === 'request' || isSet({ kind })) {
      const made = kind === 'request' ? c.makeRequest(insideOf(kind, cornerAt(spot, 300, from)), me().name) : c.makeSet(kind, insideOf(kind, cornerAt(spot, kind === 'gather' ? 812 : 552, from)));
      // Only pictures can go into those for collages.
      const isFit = !from || !isSet(made) || from.side === 'left' || (carries(items, from) && (kind !== 'spread' || ['collage', 'gather'].includes(items.find((i) => i.id === from.id).kind)));
      if (!isFit) say(kind === 'spread' ? 'Only a collage can go into this node, so there is no wire yet.' : 'Only images and collages can go into this node, so there is no wire yet.');
      change((all) => [...all, made, ...(isFit ? wireTo([...all, made], from, made.id) : [])]);
      setSelected(new Set([made.id]));
      frameFirst();
      nameSoon();
      return;
    }
    if (kind === 'text') { addText(spot, from); return; }
    if (kind === 'merge') { setMerging({ spot, from }); return; }
    if (!hasList({ kind })) { addHub(kind, spot, from); return; }
    waiting.current = [spot, from, kind === 'collage' ? 'new' : null];
    file.current.click();
  };
  const addPictures = (id) => { waiting.current = [null, null, id]; file.current.click(); };
  const typed = useCallback((id, text) => {
    setTyping(null);
    change((all) => (all.find((i) => i.id === id)?.text === text ? all : c.patched(all, new Set([id]), { text })));
  }, [change]);

  // ---- Lists, strokes and wires ----

  /** On a phone the panel covers the picture, and a finger needs it as large as it can be. */
  const frameFor = (id) => {
    if (window.innerWidth > 760) return;
    setPane(false);
    if (id) setTimeout(() => canvas.current?.frame(new Set([id])), 30);
  };
  /** Drawing for an item goes on until you stop. */
  const drawForItem = (id, node = null) => {
    const on = itemAt(itemAt(id)?.on);
    if (on?.kind !== 'image') { say('This item is for the whole collage. Press the number of an image to add an item that you can draw for.'); return; }
    setSelected(new Set([id]));
    setMarking(id);
    frameFor(node || on.id);
  };
  const addItem = (id) => {
    const part = c.makePart({ id }, c.nextColor(listAt(whole, pathTo(whole, id)), id, pathTo(whole, id).length > 0));
    changeFor(id, (all) => c.settled([...all, part]));
    rename(part.id);
  };
  /** A stroke that was drawn, as a line or as the rectangle of a shape. */
  const addMark = (points, rect, image) => {
    const made = pen.shape === 'line' ? c.makeLine(points, forItem, image, pen.width) : points ? c.makeLoop(points, forItem, image, pen.width) : rect && c.makeShape(pen.shape, rect, forItem, image, pen.width);
    if (made) changeFor(forItem.id, (all) => [...all, made]);
  };
  const connect = (a, b) => {
    const [from, to] = inOrder(new Map(items.map((i) => [i.id, i])), a, b);
    const problem = wireProblem(items, from, to);
    if (problem) { say(problem); return; }
    change((all) => [...all, c.makeWire(from, to)]);
  };

  // ---- What is selected ----

  /** Changes fields of what is selected. With a group, changes that follow each other are one step to undo. */
  const set = (patch, group) => changeThere((all) => all.map((i) => {
    if ('width' in patch && ids.has(i.of)) return c.withWidth(i, patch.width); // The width of an item is that of its strokes.
    if (!ids.has(i.id) || i.kind === 'part' && 'width' in patch || ('color' in patch && !('fill' in patch) && !['stroke', 'part', 'wire'].includes(i.kind))) return i;
    if ('width' in patch && i.points) return c.withWidth({ ...i, ...patch }, patch.width);
    // A field that goes away is not kept as nothing.
    return Object.fromEntries(Object.entries({ ...i, ...patch }).filter(([, v]) => v !== undefined));
  }), true, group ? `${[...ids].join()} ${group}` : null);
  const remove = () => {
    if (!own.size) { say('The start and done nodes always stay.'); return; }
    const gone = chosen.filter((i) => own.has(i.id));
    const marks = list.filter((i) => (own.has(i.on) || own.has(i.of)) && !own.has(i.id)).length;
    changeThere((all) => c.removed(bridged(all, own), own));
    setSelected(new Set());
    say(`Deleted ${gone.length === 1 ? { image: 'the image node', collage: 'the collage node with everything inside', stroke: 'the line', text: 'the text node', request: 'the task request', gather: 'the collage combine node', spread: 'the collage split node', approval: 'the approval node', merge: 'the merge node', combine: 'the combine node', split: 'the split node', part: 'the item', mark: 'the stroke', wire: 'the wire' }[gone[0].kind] : count(gone.length, 'thing')}${marks ? ' and what was marked on it' : ''}.`, true);
  };
  const act = (what) => ({
    trash: remove,
    front: () => changeThere((all) => c.toFront(all, ids)),
    back: () => changeThere((all) => c.toBack(all, ids)),
    copy: () => { if (!own.size) return; const made = c.copied(listAt(whole, there), own, 40); changeThere(() => made.items); setSelected(made.ids); },
  })[what]();
  const mark = (id, flag) => changeFor(id, (all) => {
    const place = locate(graphs[0], keyIn(now, id));
    const { status } = setFlag(place.graph, id, flag).nodes.find((n) => n.id === id);
    return all.map((i) => { if (i.id !== id) return i; const { status: was, ...rest } = i; return status === 'todo' ? rest : { ...rest, status }; });
  });
  /** Approves something as you on an approval node, or takes that back. Nobody can do it for someone else. */
  const approve = (graph, id, key, whyNot) => {
    if (whyNot) { say(whyNot); return; }
    const you = youIn(nodeOf(graph, id));
    if (you) changeFor(id, (all) => all.map((i) => (i.id === id ? { ...i, ...toggled(i, you.id, key) } : i)));
  };
  /** Opens the board at the end of a path, and shows something on it. */
  const openBoard = (to, id = null) => {
    setMarking(null);
    setSelected(new Set(id ? [id] : []));
    setOpened(to);
    if (id) setTimeout(() => canvas.current?.frame(new Set([id])), 120);
  };
  const open = (id) => openBoard([...pathTo(whole, id), id]);
  /** Goes to something. What shows on a collage on the open board doesn't need another board. */
  const go = (id) => {
    const to = pathTo(whole, id) || (ENDS.includes(id) ? there : null);
    if (!to) return;
    const isHere = path.every((of, k) => of === to[k]) && (to.length === path.length || items.some((i) => i.id === to[path.length] && picturesIn([i], i.id).some((p) => p.id === id || p.id === itemAt(id)?.on)));
    if (isHere) { setSelected(new Set([id])); canvas.current.frame(new Set([id])); } else openBoard(to, id);
  };
  // Coming from the task graph to see a request.
  const isThere = useRef(false);
  useEffect(() => {
    if (!goal || !kept || isThere.current) return undefined;
    isThere.current = true;
    if (pathTo(whole, goal.id)) setTimeout(() => go(goal.id), 120);
    return undefined;
  }, [kept]);
  const move = (dx, dy, group) => changeThere((all) => c.moved(keepingEnds(all, withEnds(all), ids), ids, dx, dy), true, group);
  const rename = (id) => { setSelected(new Set([id])); setPane(true); focusSoon('concept-name'); };

  const savePicture = async () => {
    if (isEmpty) { say('There is nothing here yet.'); return; }
    setSelected(new Set());
    await new Promise((done) => { setTimeout(done, 200); }); // Until it is drawn without a selection.
    try { downloadBlob(await asPicture(canvas.current.snapshot(), everyOf(items)), nameOf(project), 'png'); } catch { say('This could not be made into one picture.'); }
  };
  /** Adds the example to the main board, or makes it new again. */
  const addExample = async () => {
    const isNew = !hasExample(whole);
    try { await drawExample(); } catch { say('There is no room left in this browser for the pictures of the example.'); return; }
    edit([], (all) => exampleFor(project.id, all));
    openBoard([]);
    setTimeout(() => canvas.current?.frame(new Set(EXAMPLE_TOP)), 200);
    say(isNew ? 'Added the example. Your own nodes stay as they are.' : 'The example is new again. Your own nodes stay as they are.', true);
  };
  const backUp = async () => { await store(); if (!await saveBackup()) say('The concept graphs could not be read, so they are not in this backup.'); };
  const exportProject = async () => { await store(); if (!await saveProject(project, load(project.id).board)) say('The concept graph could not be read, so it is not in this file.'); };

  const toTell = telling && items && itemAt(telling);
  /** Those who work in the departments of a request and have a Slack profile somewhere in the task graph. */
  const peopleOf = ({ departments }) => { const names = new Set(departments.flatMap((d) => departmentOf(d).people || []).map((p) => p.name.trim().toLowerCase())); return board ? peopleIn([board]).filter((p) => p.slack && names.has(p.name.toLowerCase())) : []; };

  const keys = useRef(null);
  keys.current = (e) => {
    if (isTyping(e.target) || e.target.closest?.('dialog')) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if (key === 'y') { e.preventDefault(); redo(); }
      if (key === 'a') { e.preventDefault(); setSelected(new Set((items || []).filter((i) => isNode(i) || i.kind === 'wire' || (i.kind === 'stroke' && !i.on)).map((i) => i.id))); }
      if (key === 'd' && ids.size) { e.preventDefault(); act('copy'); }
      return;
    }
    if (e.altKey) return;
    if (key === 'escape') { canvas.current?.cancel(); if (isMarking) setMarking(null); else setSelected(new Set()); }
    if (key === 'tab' && !e.shiftKey && canvas.current?.isHovered()) { e.preventDefault(); canvas.current.openMenu(); }
    if (key === 'c') { const one = chosen.length === 1 && (chosen[0].of || (chosen[0].kind === 'part' && chosen[0].id)); if (one) drawForItem(one); else say('Select an item in the list of an image node first. Then you can draw for it.'); }
    if (key === 'p') setPane((v) => !v);
    if (key === 'i' && chosen.length === 1 && chosen[0].kind === 'collage') open(chosen[0].id);
    if (key === 'u' && path.length) openBoard(path.slice(0, -1), path.at(-1));
    if (key === 'h') canvas.current?.frame();
    if (key === 'f') canvas.current?.frame(ids);
    if (key === 'g') setSetting('snap', settings.snap === 'on' ? 'off' : 'on');
    if (!ids.size) return;
    if (key === 'delete' || key === 'backspace') { e.preventDefault(); remove(); }
    if (key === ']') act('front');
    if (key === '[') act('back');
    const by = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    if (by) { e.preventDefault(); const far = e.shiftKey ? 20 : 2; move(by[0] * far, by[1] * far); }
  };
  const paste = useRef(null);
  paste.current = (e) => {
    if (isTyping(e.target) || !items || e.target.closest?.('dialog')) return;
    const files = [...e.clipboardData.files];
    const text = e.clipboardData.getData('text/plain').trim();
    if (!files.length && !text) return;
    e.preventDefault();
    if (files.length) addFiles(files, canvas.current.spot(true), null, chosen.length === 1 && chosen[0].kind === 'collage' ? chosen[0].id : null); else addText(canvas.current.spot(true), null, text);
  };
  useEffect(() => {
    const onKey = (e) => keys.current(e);
    const onPaste = (e) => paste.current(e);
    const stay = (e) => e.preventDefault(); // A picture that is dropped next to the canvas should not replace the page.
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    window.addEventListener('dragover', stay);
    window.addEventListener('drop', stay);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('paste', onPaste); window.removeEventListener('dragover', stay); window.removeEventListener('drop', stay); };
  }, []);

  return (
    <div className={`app is-concepts${pane ? ' has-pane' : ''}`}>
      <header className="bar">
        <SuiteMenu app={app} onApp={onApp} />
        <ProjectMenu project={project} projects={projects} onOpen={onOpenProject} onManage={onManage} />
        <MoreMenu onManage={onManage} onSettings={() => setSettingsOpen(true)}>
          <button onClick={savePicture}>Save as one picture</button>
          <button disabled={!items} onClick={addExample}>{whole && hasExample(whole) ? 'Reset the example' : 'Add the example'}</button>
          <button onClick={backUp}>Back up everything</button>
          <button onClick={exportProject}>Export this project</button>
        </MoreMenu>
        {isTeam() && <p className="team-state is-quiet">Only in this browser. Your team doesn’t see concept graphs yet.</p>}
        {!isSaved && <p className="unsaved" role="alert">Not saved. This browser is full or blocks storage.</p>}
      </header>

      <div className="tools">
        <button className="button is-main" title="Add node (Tab)" disabled={!items || isBusy} onClick={() => canvas.current.openMenu()}><Icon name="plus" />{isBusy ? 'Adding…' : 'Add node'}</button>
        <button className="icon-button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={undo}><Icon name="undo" /></button>
        <button className="icon-button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo} onClick={redo}><Icon name="redo" /></button>
        <button className="icon-button" title="Show everything (H)" aria-label="Show everything" onClick={() => canvas.current?.frame()}><Icon name="frame" /></button>
        <button className="icon-button" title="Parameters (P)" aria-label="Parameters" aria-pressed={pane} onClick={() => setPane(!pane)}><Icon name="panel" /></button>
        <input ref={file} type="file" accept="image/*" multiple hidden onCancel={() => { waiting.current = []; }} onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; const [spot, from, into] = waiting.current; waiting.current = []; if (files.length) addFiles(files, spot, from, into); }} />
      </div>

      <main>
        {items && (
          <ConceptCanvas key={path.join()} ref={canvas} items={items} flow={flow} isMarking={isMarking} markOn={forItem?.on} pen={{ ...pen, color: forItem?.color }} settings={{ ...settings, reach: Number(settings.reach) }} selected={selected} focused={focused} typing={typing}
            onSelect={setSelected} onFocus={focus} onRename={rename} onAddPictures={addPictures} onOpen={open} onNext={(id) => change((all) => { const [top, ...others] = picturesIn(all, id).map((p) => p.id); return c.looked(all, id, { order: [...others, top] }); })} onMove={move} onFlag={mark} onApprove={approve} onGo={go} tasks={tasks} onChooseTask={(id, from) => { if (tasks) setChoosing({ id, from }); }} onDepartment={(id, department) => changeFor(id, (all) => all.map((i) => { if (i.id !== id) return i; const { department: was, ...rest } = i; return department ? { ...rest, department } : rest; }))} onResize={(id, w, h) => change((all) => c.resized(all, id, w, h))}
            onMark={() => setMarking(null)} onAddItem={addItem} onDrawFor={drawForItem} onDrawn={addMark} onConnect={connect} onAdd={addNode} onTyped={typed} onType={(id) => { setSelected(new Set([id])); setTyping(id); }} onFiles={addFiles} />
        )}
        {items && path.length > 0 && <Breadcrumbs titles={graphs.map(titleOf)} onGo={(k) => openBoard(path.slice(0, k), path[k])} />}
        {items && isEmpty && <p className="empty-board"><span>Press <strong>Add node</strong>, or drop pictures here.{path.length > 0 && ' The collage shows all images on this board.'}</span>{!path.length && <button className="button" onClick={addExample}>Add the example</button>}</p>}
        {isMarking && !pane && <ConceptOptions pen={pen} onPen={(patch) => setPen({ ...pen, ...patch })} onStop={() => setMarking(null)} />}
        <BackupReminder every={settings.remind} work={kept} isHidden={Boolean(message)} onBackUp={backUp} />
        {message && <div className="message" role="status">{message.text}{message.undo && <button onClick={() => { undo(); setMessage(null); }}>Undo</button>}</div>}
      </main>
      {items && (
        <div className={`bars${barsOpen ? ' is-open' : ''}`} onClick={() => { if (window.innerWidth <= 760) setBarsOpen(!barsOpen); }}>
          <button className="bars-toggle" aria-expanded={barsOpen} aria-label={barsOpen ? 'Make the bar thin' : 'Show progress in full'}><Icon name="down" /></button>
          <ProgressBar graph={flow} one="concept" />
        </div>
      )}
      {pane && items && (
        <ConceptPanel tasks={tasks} onChooseTask={(id, from) => { if (tasks) setChoosing({ id, from }); }} onOpenTask={(task) => onApp('tasks', { at: pathOf(task.graph), id: task.id })} onTell={setTelling} onAddPictures={addPictures} onArrange={(id, patch, group) => changeFor(id, (all) => c.looked(all, id, patch.pictures ? { order: patch.pictures.map((p) => p.id) } : patch), true, group && `${id} ${group}`)} onOpen={open} onTakeOut={(id) => { changeFor(id, (all) => c.removed(all, new Set([id]))); say('Deleted the image node.', true); }}
          outer={there.length ? { id: there.at(-1), items: withEnds(listAt(now, there.slice(0, -1))), flow: graphsAlong(graphs[0], there.slice(0, -1)).at(-1) } : null} items={list} flow={flowThere} onFlag={mark} onApprove={approve} onMerge={(id) => setMerging({ id })} onCombine={(id) => { const made = combined(listAt(whole, there), id); changeThere(() => made.items); setSelected(new Set([made.id])); }} onTurn={(wire) => changeThere((all) => all.map((i) => (i.id === wire.id ? wire : i)))} chosen={chosen} isMarking={isMarking} forItem={forItem} onStop={() => setMarking(null)} onAddItem={addItem} onDrawFor={drawForItem} pen={pen} onPen={(patch) => setPen({ ...pen, ...patch })} focused={focused} onFocus={focus} set={set} onAct={act} onClose={() => setPane(false)}
          onShape={(shape) => changeThere((all) => all.map((i) => (ids.has(i.id) && i.kind === 'mark' ? c.shapedAs(i, shape) : i)))} onSize={(id, w) => changeFor(id, (all) => c.resized(all, id, w), true, `${id} size`)}
          onGo={go} onRemoveWire={(id) => changeFor(id, (all) => c.removed(all, new Set([id])))} />
      )}
      {merging && <MergeDialog title="Merge concepts" one="concept" withKeys={false} sources={canMerge()} current={merging.id && itemAt(merging.id)?.sources} onPick={pickSources} onClose={() => setMerging(null)} />}
      {choosing && tasks && <TaskMenu from={choosing.from} tasks={tasks} like={items.find((i) => i.id === choosing.id)?.name} current={items.find((i) => i.id === choosing.id)?.task} onClose={() => setChoosing(null)}
        onPick={(key) => { change((all) => all.map((i) => { if (i.id !== choosing.id) return i; const { task, ...rest } = i; return key ? { ...rest, task: key } : rest; })); setChoosing(null); }} />}
      {toTell && <MessageDialog title="Notify departments" to={toTell.departments.map(departmentOf)} text={messageOf(toTell, items)} people={peopleOf(toTell)} onClose={() => setTelling(null)} onMessage={say} />}
      {settingsOpen && <SettingsDialog settings={settings} only={USES} onChange={setSetting} onReset={() => resetSettings(setSetting, USES)} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
