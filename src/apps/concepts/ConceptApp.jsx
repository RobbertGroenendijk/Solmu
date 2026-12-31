import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackupReminder, MoreMenu, ProjectMenu, SuiteMenu, useMessage } from '../../components/AppBar.jsx';
import { Icon } from '../../components/Icons.jsx';
import SettingsDialog from '../../components/SettingsDialog.jsx';
import { downloadBlob } from '../../lib/files.js';
import { nameOf } from '../../lib/projects.js';
import { isTeam } from '../../lib/shared.js';
import { load } from '../../lib/storage.js';
import { resetSettings, useSettings } from '../../lib/useSettings.js';
import { saveBackup, saveProject } from '../everything.js';
import ConceptCanvas from './ConceptCanvas.jsx';
import { cardsOf } from './cards.js';
import ConceptOptions from './ConceptOptions.jsx';
import ConceptPanel from './ConceptPanel.jsx';
import * as c from './items.js';
import { lettersOn } from './items.js';
import { asPicture, takeIn } from './pictures.js';
import { useConcept } from './useConcept.js';
import { pinsOf, wireProblem, wiresOf } from './wires.js';

const TOOLS = [['select', 'pointer', 'Select and move', 'V'], ['circle', 'circle', 'Highlight a part of a picture', 'C'], ['draw', 'pen', 'Draw', 'D'], ['erase', 'eraser', 'Erase lines', 'E'], ['text', 'text', 'Text', 'T']];
const USES = ['grid', 'wheel', 'panel', 'remind']; // The settings that this app has something to do with.
const isTyping = (el) => el?.closest?.('input, textarea, select');
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** A canvas for images, drawings and text. */
export default function ConceptApp({ app, onApp, project, projects, onOpenProject, onManage }) {
  const { items, change, undo, redo, store, canUndo, canRedo, isSaved } = useConcept(project.id);
  const [settings, setSetting] = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tool, setTool] = useState('select');
  const [selected, choose] = useState(() => new Set());
  const [lit, setFocused] = useState(null); // The highlight that is lit with what it is connected to.
  const setSelected = (next) => { choose(next); setFocused(null); };
  const focused = items?.some((i) => i.id === lit) ? lit : null;
  const focus = (id) => { setTool('select'); choose(new Set([id])); setFocused(focused === id ? null : id); };
  const [pen, setPen] = useState({ color: c.COLORS[2][1], width: c.WIDTHS[1][1], shape: 'free' });
  const [letters, setLetters] = useState({ color: c.COLORS[0][1], size: c.SIZES[1][1], hasFill: false });
  const [typing, setTyping] = useState(null); // A text that is being typed: the item, with isNew and spot for one that is not there yet.
  const [message, setMessage] = useMessage();
  const [pane, setPane] = useState(() => window.innerWidth > 760 && settings.panel === 'on');
  const [isBusy, setBusy] = useState(false);
  const canvas = useRef(null);
  const file = useRef(null);
  const say = (text, canBeUndone = false) => setMessage({ text, undo: canBeUndone });

  const chosen = (items || []).filter((i) => selected.has(i.id));
  const ids = new Set(chosen.map((i) => i.id));
  const pick = (next) => { canvas.current?.cancel(); setTool(next); if (next !== 'select') setSelected(new Set()); };

  // ---- Pictures ----

  /** `from` is the circled part to connect them to, if any. Then they go next to the spot, away from it, instead of around it. */
  const addFiles = async (files, spot = canvas.current.spot(), from = null, dir = [0, 0]) => {
    const pictures = files.filter((f) => f.type.startsWith('image/'));
    if (!files.length) { say('That can’t be copied from another page. Save the picture first, or copy it and paste it here.'); return; }
    if (!pictures.length) { say('Only pictures can go on the canvas for now.'); return; }
    setBusy(true);
    const made = [];
    let isFull = false;
    for (const f of pictures) { try { made.push(await takeIn(f)); } catch (error) { isFull ||= /quota/i.test(`${error?.name} ${error?.message}`); } } // eslint-disable-line no-await-in-loop
    setBusy(false);
    if (made.length) {
      const z = canvas.current?.zoom() || 1;
      const columns = Math.ceil(Math.sqrt(made.length));
      const cell = 480 / z;
      const gap = 84 / z; // With room for the title and numbers of a card.
      const rows = Math.ceil(made.length / columns);
      const placed = made.map(({ src, w, h, name }, k) => {
        const f = Math.min(1, 480 / Math.max(w, h)) / z;
        const [col, row] = [k % columns, Math.floor(k / columns)];
        const [x, y] = [spot.x + (col - (columns - 1) / 2) * (cell + gap) + (dir[0] * (columns * (cell + gap) - gap - cell + w * f)) / 2, spot.y + (row - (rows - 1) / 2) * (cell + gap) + (dir[1] * (rows * (cell + gap) - gap - cell + h * f)) / 2];
        return c.makeImage(src, name, { x: x - (w * f) / 2, y: y - (h * f) / 2, w: w * f, h: h * f });
      });
      change((all) => [...all, ...placed, ...(all.some((i) => i.id === from) ? placed.map((i) => c.makeWire(from, i.id)) : [])]);
      setSelected(new Set(placed.map((i) => i.id)));
      setTool('select');
    }
    const lost = pictures.length - made.length;
    if (lost) say(isFull ? 'There is no room left in this browser for more pictures.' : `${lost === 1 ? 'One picture' : `${lost} pictures`} could not be read.`);
  };

  // ---- Drawing and text ----

  const addStroke = (points, z) => change((all) => c.addOn(all, c.makeStroke(points, pen.color, pen.width / z), { x: points[0], y: points[1] }));
  /** A highlight, from a line that was drawn or the rectangle of a shape. */
  const addPart = (points, rect, image, z) => {
    const part = points ? c.makePart(points, image, pen.color, pen.width / z) : c.makeShape(pen.shape, rect, image, pen.color, pen.width / z);
    if (!part) return;
    change((all) => [...all, part]);
    // Its pin is what you need next.
    setTool('select');
    setSelected(new Set([part.id]));
  };
  const connect = (from, to) => {
    const problem = wireProblem(items, from, to);
    if (problem) { say(problem); return; }
    change((all) => [...all, c.makeWire(from, to)]);
  };
  const waiting = useRef(null); // Where the pictures go that you are choosing now, when they come from a circled part.
  const sprout = (what, from, spot, dir, z) => {
    if (what === 'text') { startText(spot, z, from, dir); return; }
    waiting.current = [spot, from, dir];
    file.current.click();
  };
  const lettersLook = (look) => (look.hasFill ? { fill: look.color, color: lettersOn(look.color) } : { fill: null, color: look.color });
  const startText = (spot, z, from = null, dir = null) => {
    const size = letters.size / z;
    const w = Math.max(260 / z, size * 9);
    // On the side of the spot that is away from the circled part.
    const at = dir ? { x: spot.x + ((dir[0] - 1) * w) / 2, y: spot.y + size * (dir[1] < 0 ? -2 : dir[1] ? 1.7 : -0.15) } : { x: spot.x - size * 0.45, y: spot.y - size };
    setSelected(new Set());
    setTyping({ ...c.makeText({ ...at, w, h: size * 2 }, { size, ...lettersLook(letters) }), isNew: true, spot, from });
  };
  const endText = (text, h) => {
    const { isNew, spot, from, ...item } = typing;
    setTyping(null);
    setTool('select');
    if (!text.trim()) { if (!isNew) change((all) => c.removed(all, new Set([item.id]))); return; }
    if (isNew) change((all) => (all.some((i) => i.id === from) ? [...all, { ...item, text, h }, c.makeWire(from, item.id)] : c.addOn(all, { ...item, text, h }, spot)));
    else if (text !== item.text) change((all) => c.patched(all, new Set([item.id]), { text, h }));
    setSelected(new Set([item.id]));
  };
  const setHeight = useCallback((id, h) => change((all) => c.patched(all, new Set([id]), { h }), false), [change]);

  // ---- What is selected ----

  const layout = useMemo(() => cardsOf(items || []), [items]);
  const pins = useMemo(() => pinsOf(items || [], layout), [items, layout]);
  const wires = useMemo(() => wiresOf(items || [], pins, layout), [items, pins, layout]);

  const kinds = new Set(tool === 'select' ? chosen.map((i) => i.kind) : []);
  const first = chosen.find((i) => i.color);
  const nearest = (steps, size) => steps.reduce((best, [, v], i) => (Math.abs(Math.log(v / size)) < Math.abs(Math.log(steps[best][1] / size)) ? i : best), 0);
  const zoom = canvas.current?.zoom() || 1;
  const look = tool === 'draw' || tool === 'circle' ? { ...pen, step: nearest(c.WIDTHS, pen.width) } : tool === 'text' || !first ? { ...letters, step: nearest(c.SIZES, letters.size) }
    : first.kind === 'text' ? { color: first.fill || first.color, step: nearest(c.SIZES, first.size * zoom), hasFill: Boolean(first.fill) } : { color: first.color, step: nearest(c.WIDTHS, first.width * zoom) };
  /** Changes fields of what is selected. With a group, changes that follow each other are one step to undo. */
  const set = (patch, group) => change((all) => all.map((i) => {
    if (!ids.has(i.id)) return i;
    if ('width' in patch && i.points) return c.withWidth({ ...i, ...patch }, patch.width);
    if ('width' in patch && i.kind !== 'wire') return i;
    // A field that goes away is not kept as nothing.
    return Object.fromEntries(Object.entries({ ...i, ...patch }).filter(([, v]) => v !== undefined));
  }), true, group ? `${[...ids].join()} ${group}` : null);
  /** Changes how the tool works, or what is selected. What you choose is also for the next one. Sizes are as you see them now. */
  const setLook = (patch, group) => {
    const { step, ...rest } = patch;
    const forPen = { ...rest, ...(step === undefined ? {} : { width: c.WIDTHS[step][1] }) };
    const forLetters = { ...rest, ...(step === undefined ? {} : { size: c.SIZES[step][1] }) };
    if (tool === 'draw' || tool === 'circle') { setPen({ ...pen, ...forPen }); return; }
    if (tool === 'text') { setLetters({ ...letters, ...forLetters }); return; }
    if ((kinds.has('stroke') || kinds.has('part')) && !('hasFill' in patch)) setPen({ ...pen, ...forPen });
    if (kinds.has('text')) setLetters({ ...letters, ...forLetters });
    const z = canvas.current.zoom();
    change((all) => all.map((i) => {
      if (!ids.has(i.id)) return i;
      if (i.kind === 'text') return { ...i, ...(step === undefined ? lettersLook({ color: i.fill || i.color, hasFill: Boolean(i.fill), ...patch }) : { size: forLetters.size / z }) };
      if ('color' in patch && (i.points || i.kind === 'wire')) return { ...i, color: patch.color };
      return step !== undefined && i.points ? c.withWidth(i, forPen.width / z) : i;
    }), true, group ? `${[...ids].join()} ${group}` : null);
  };
  const remove = () => {
    const marks = (items || []).filter((i) => ids.has(i.on) && !ids.has(i.id)).length;
    change((all) => c.removed(all, ids));
    setSelected(new Set());
    say(`Deleted ${chosen.length === 1 ? { image: 'the picture', stroke: 'the line', text: 'the text', part: 'the highlight', wire: 'the wire' }[chosen[0].kind] : count(chosen.length, 'thing')}${marks ? ' and what was on it' : ''}.`, true);
  };
  const act = (what) => ({
    trash: remove,
    front: () => change((all) => c.toFront(all, ids)),
    back: () => change((all) => c.toBack(all, ids)),
    copy: () => { const made = c.copied(items, ids, 24 / canvas.current.zoom()); change(() => made.items); setSelected(made.ids); },
  })[what]();

  const savePicture = async () => {
    if (!items?.length) { say('There is nothing on the canvas yet.'); return; }
    try { downloadBlob(await asPicture(items), nameOf(project), 'png'); } catch { say('The canvas could not be made into one picture.'); }
  };
  const backUp = async () => { await store(); if (!await saveBackup()) say('The concept graphs could not be read, so they are not in this backup.'); };
  const exportProject = async () => { await store(); if (!await saveProject(project, load(project.id).board)) say('The concept graph could not be read, so it is not in this file.'); };

  const keys = useRef(null);
  keys.current = (e) => {
    if (isTyping(e.target) || e.target.closest?.('dialog')) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if (key === 'y') { e.preventDefault(); redo(); }
      if (key === 'a') { e.preventDefault(); setTool('select'); setSelected(new Set((items || []).map((i) => i.id))); }
      if (key === 'd' && ids.size) { e.preventDefault(); act('copy'); }
      return;
    }
    if (e.altKey) return;
    if (key === 'escape') { canvas.current?.cancel(); if (tool !== 'select') setTool('select'); else setSelected(new Set()); }
    const chosenTool = TOOLS.find(([, , , k]) => k.toLowerCase() === key);
    if (chosenTool) pick(chosenTool[0]);
    if (key === 'i') { waiting.current = null; file.current.click(); }
    if (key === 'p') setPane((v) => !v);
    if (key === 'h') canvas.current?.frame();
    if (key === 'f') canvas.current?.frame(ids);
    if (!ids.size) return;
    if (key === 'delete' || key === 'backspace') { e.preventDefault(); remove(); }
    if (key === ']') act('front');
    if (key === '[') act('back');
    const by = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    if (by) { e.preventDefault(); const far = (e.shiftKey ? 20 : 2) / canvas.current.zoom(); change((all) => c.moved(all, ids, by[0] * far, by[1] * far)); }
  };
  const paste = useRef(null);
  paste.current = (e) => {
    if (isTyping(e.target) || !items || e.target.closest?.('dialog')) return;
    const files = [...e.clipboardData.files];
    if (files.length) { e.preventDefault(); addFiles(files, canvas.current.spot(true)); return; }
    const text = e.clipboardData.getData('text/plain').trim();
    if (!text) return;
    e.preventDefault();
    const spot = canvas.current.spot(true);
    const size = letters.size / canvas.current.zoom();
    const made = c.makeText({ x: spot.x, y: spot.y, w: size * Math.min(16, Math.max(4, Math.max(...text.split('\n').map((l) => l.length)) * 0.56 + 1.2)), h: size * 2 }, { size, ...lettersLook(letters) });
    change((all) => c.addOn(all, { ...made, text }, spot));
    setSelected(new Set([made.id]));
    setTool('select');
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
          <button onClick={backUp}>Back up everything</button>
          <button onClick={exportProject}>Export this project</button>
        </MoreMenu>
        {isTeam() && <p className="team-state is-quiet">Only in this browser. Your team doesn’t see concept graphs yet.</p>}
        {!isSaved && <p className="unsaved" role="alert">Not saved. This browser is full or blocks storage.</p>}
      </header>

      <div className="tools">
        <div className="tool-set" role="group" aria-label="Tools">
          {TOOLS.map(([id, icon, name, key]) => <button key={id} className="icon-button" title={`${name} (${key})`} aria-label={name} aria-pressed={tool === id} onClick={() => pick(id)}><Icon name={icon} /></button>)}
        </div>
        <button className="button is-main" title="Add pictures (I)" aria-label="Add pictures" disabled={!items || isBusy} onClick={() => { waiting.current = null; file.current.click(); }}><Icon name="picture" /><span className="wide-only">{isBusy ? 'Adding…' : 'Add pictures'}</span></button>
        <button className="icon-button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={undo}><Icon name="undo" /></button>
        <button className="icon-button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo} onClick={redo}><Icon name="redo" /></button>
        <button className="icon-button" title="Show everything (H)" aria-label="Show everything" onClick={() => canvas.current?.frame()}><Icon name="frame" /></button>
        <button className="icon-button wide-only" title="Parameters (P)" aria-label="Parameters" aria-pressed={pane} onClick={() => setPane(!pane)}><Icon name="panel" /></button>
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; const [spot, from, dir] = waiting.current || []; waiting.current = null; if (files.length) addFiles(files, spot, from, dir); }} />
      </div>

      <main>
        {items && (
          <ConceptCanvas ref={canvas} items={items} tool={tool} pen={{ color: pen.color, width: pen.width, shape: pen.shape }} settings={settings} selected={ids} focused={focused} typing={typing} onFocus={focus} onRename={(id) => { setSelected(new Set([id])); setPane(true); setTimeout(() => { const el = document.getElementById('concept-name'); el?.focus(); el?.select(); }, 30); }}
            onSelect={setSelected} onMove={(dx, dy) => change((all) => c.moved(all, ids, dx, dy))} onResize={(id, w, h) => change((all) => c.resized(all, id, w, h))} onPin={(id, pin) => change((all) => c.patched(all, new Set([id]), { pin }))} onStroke={addStroke} onCircle={addPart} onConnect={connect} onSprout={sprout} onMessage={say}
            onErase={(gone) => change((all) => c.removed(all, gone))} onText={startText} onTyped={endText} onEdit={(item) => { setSelected(new Set()); setTyping(item); }} onHeight={setHeight} onFiles={addFiles} />
        )}
        {items?.length === 0 && !typing && tool === 'select' && <p className="empty-board"><span>Drop pictures here, paste them, or press <strong>Add pictures</strong>.<br />Then draw on them, highlight parts, or add text.</span></p>}
        {items && !pane && <ConceptOptions shape={pen.shape} onShape={(shape) => setPen({ ...pen, shape })} onMore={() => setPane(true)} hasImage={items.some((i) => i.kind === 'image')} tool={tool} kinds={kinds} look={look} onLook={setLook} onAct={act} />}
        <BackupReminder every={settings.remind} work={items} isHidden={Boolean(message)} onBackUp={backUp} />
        {message && <div className="message" role="status">{message.text}{message.undo && <button onClick={() => { undo(); setMessage(null); }}>Undo</button>}</div>}
      </main>
      {pane && items && (
        <ConceptPanel tool={tool} items={items} chosen={tool === 'select' ? chosen : []} pins={pins} wires={wires} numbers={layout.numbers} focused={focused} onFocus={focus} pen={pen} letters={letters} onPen={(patch) => setPen({ ...pen, ...patch })} onLetters={(patch) => setLetters({ ...letters, ...patch })}
          set={set} onLook={setLook} onAct={act} onClose={() => setPane(false)}
          onShape={(shape) => change((all) => all.map((i) => (ids.has(i.id) && i.kind === 'part' ? c.shapedAs(i, shape) : i)))}
          onPin={(pin, group) => change((all) => all.map((i) => { if (!ids.has(i.id)) return i; const { pin: was, ...rest } = i; return pin ? { ...rest, pin } : rest; }), true, group && `${chosen[0].id} pin`)}
          onSize={(id, w) => change((all) => c.resized(all, id, w), true, `${id} size`)}
          onGo={(id) => { setSelected(new Set([id])); canvas.current.frame(new Set([id])); }} onRemoveWire={(id) => change((all) => c.removed(all, new Set([id])))} />
      )}
      {settingsOpen && <SettingsDialog settings={settings} only={USES} onChange={setSetting} onReset={() => resetSettings(setSetting, USES)} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
