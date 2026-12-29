import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Breadcrumbs from './components/Breadcrumbs.jsx';
import LayoutMenu from './components/LayoutMenu.jsx';
import MergeDialog from './components/MergeDialog.jsx';
import NetworkView from './components/NetworkView.jsx';
import ProgressBar from './components/ProgressBar.jsx';
import { NoticeDialog } from './components/Notify.jsx';
import NotifyDialog from './components/NotifyDialog.jsx';
import Parameters from './components/Parameters.jsx';
import { ListLimit } from './components/ListLimit.jsx';
import RequestTree from './components/RequestTree.jsx';
import SettingsDialog from './components/SettingsDialog.jsx';
import { Icon } from './components/Icons.jsx';
import { APP_NAME } from './config.js';
import { asRequest, importInto, newRequest } from './lib/board.js';
import * as g from './lib/graph.js';
import { alignOf, snapAll, toGrid } from './lib/layout.js';
import { markSent, noticeOf, toggleTrigger, waitingNotices } from './lib/notices.js';
import { contactsIn, peopleIn } from './lib/people.js';
import { hasNested } from './lib/scene.js';
import { defaults, loadSettings, saveSetting } from './lib/settings.js';
import { useDocument } from './lib/useDocument.js';

const isTyping = (el) => el?.closest?.('input, textarea, select');
const focusSoon = (id) => setTimeout(() => {
  const el = document.getElementById(id);
  el?.focus();
  el?.select();
}, 30);

export default function App() {
  const { doc, graphs, path, change, editAt, undo, redo, dive, canUndo, canRedo, saved, unreadable } = useDocument();
  const { board } = doc;
  const graph = graphs.at(-1); // The open graph: the main board, a request, or the sub-tasks of a task
  const onBoard = !path.length;
  const editGraph = (fn, group) => editAt(path, fn, group);
  const [selected, setSelected] = useState(null);
  const [settings, setSettings] = useState(loadSettings);
  const [pane, setPane] = useState(() => window.innerWidth > 760 && settings.panel === 'on');
  const [more, setMore] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const setSetting = (id, value) => { saveSetting(id, value); setSettings((s) => ({ ...s, [id]: value })); };
  const resetSettings = () => Object.entries(defaults()).forEach(([id, value]) => setSetting(id, value));
  const snap = settings.snap === 'on';
  const step = snap ? Number(settings['grid-size']) : 0; // What cards snap to.
  const land = step ? (v) => toGrid(v, step) : Math.round;
  const inSequence = settings['sub-tasks'] === 'sequence';
  // Whether networks are shown in place. Normally a card lists its sub-tasks, at every level.
  const expanded = settings['all-networks'] === 'on' && hasNested(graph);
  const [merging, setMerging] = useState(null); // { graph, id } to change a merge node, or { graph, before, at, wire } for a new one
  const [notifying, setNotifying] = useState(null); // { path, id } of the task whose downstream gets a message
  const [sending, setSending] = useState(null); // 'all', or the place of one notify node
  const waiting = useMemo(() => waitingNotices(board), [board]);
  const people = useMemo(() => peopleIn([board]), [board]);
  const contacts = useMemo(() => contactsIn([board]), [board]);
  const updates = waiting.reduce((sum, n) => sum + noticeOf(n.graph, n.id).changes.length, 0);
  const notices = sending ? waiting.filter((n) => sending === 'all' || sending === g.placeOf(n.graph, n.id)) : [];
  useEffect(() => { if (sending && !notices.length) setSending(null); }, [sending, notices.length]);
  const [message, setMessage] = useState(() => (unreadable ? { text: 'Part of your saved work could not be read. A copy is kept in this browser.' } : null)); // { text, undo }
  const network = useRef(null);
  const file = useRef(null);

  const say = useCallback((text, canBeUndone = false) => setMessage({ text, undo: canBeUndone }), []);
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  // "Undo" in a message belongs to the edit it reports, so the message goes once something else changes.
  const messageDoc = useRef(null);
  useEffect(() => { messageDoc.current = doc; }, [message]);
  useEffect(() => { if (messageDoc.current !== doc) setMessage((m) => (m?.undo ? null : m)); }, [doc]);

  /** Opens a network: the main board, a request, or a task inside it. */
  const show = (at) => { dive(() => at); setSelected(null); };

  // `enter` and `addSubTask` go to every card, so they stay the same while you work.
  const here = useRef(path);
  here.current = path;
  const openGraph = useRef(graph);
  openGraph.current = graph;
  /** Opens the sub-tasks of the task at a key in the open graph. */
  const enter = useCallback((key) => {
    const place = g.locate(openGraph.current, key);
    const { kind } = g.nodeOf(place.graph, place.id);
    if (kind === 'merge') {
      const source = g.sourceOf(place.graph, place.id);
      if (source) goTo.current(source);
    }
    if (kind !== 'work') return;
    dive((p) => [...p, ...key.split('/')]);
    setSelected(null);
  }, [dive]);
  /** Leaves for an outer graph, with the task you were in selected. */
  const goUp = (level) => {
    if (level < 0 || level >= path.length) return;
    dive((p) => p.slice(0, level));
    setSelected({ type: 'node', key: path[level] });
  };
  /** Selects a task anywhere, and goes there if it is not on screen. */
  const openTask = (at, id) => {
    const inside = path.every((x, i) => x === at[i]);
    const ids = [...at.slice(path.length), id];
    // A card lists its sub-tasks, but no other nodes that are inside. For work in a request, that request opens.
    const isListed = ids.length === 1 || (!onBoard && ids.length === 2 && g.find(graph, ids.join('/'))?.kind === 'work');
    if (inside && (expanded || isListed)) {
      setSelected({ type: 'node', key: ids.join('/') });
      network.current.frame([ids.join('/')]);
    } else {
      dive(() => at);
      setSelected({ type: 'node', key: id });
    }
  };

  const goTo = useRef(null);
  goTo.current = ({ graph: there, id }) => openTask(g.pathOf(there), id);

  const goToPlace = useCallback((place) => goTo.current(place), []);

  const requestSettings = { auto: settings.auto === 'on', align: settings.align };

  const addNode = (type, at, wire) => {
    if (type === 'merge') {
      const place = wire && expanded ? g.locate(graph, wire.key) : { graph, id: wire?.key };
      setMerging({ graph: place.graph, before: place.id, at, wire });
      return;
    }
    placeNew({
      notify: () => g.makeNotify(settings.trigger),
      chart: () => g.makeChart(settings.chart),
      combine: g.makeCombine,
      task: () => (onBoard && !(wire && expanded && wire.key.includes('/')) ? newRequest(requestSettings) : g.makeTask()),
    }[type](), at, wire);
    if (pane && window.innerWidth > 760) focusSoon('node-name');
  };

  const pickSources = (sources) => {
    const { graph: level, id, at, wire } = merging;
    setMerging(null);
    if (id) editAt(g.pathOf(level), (x) => g.setSources(x, id, sources));
    else placeNew(g.makeMerge(sources), at, wire);
  };

  const placeNew = (made, at, wire) => {
    const [x0, y0] = [wire?.side === 'in' ? at.x - 270 : at.x, at.y - 22].map(land);
    // Pulled from a task in a frame, the new one goes in the same frame.
    const from = wire && expanded ? g.locate(graph, wire.key) : { graph, id: wire?.key };
    const into = g.pathOf(from.graph).slice(path.length);
    const source = from.id;
    const task = { ...made, x: x0, y: y0 };
    // A sub-task already has the department of the task it is in.
    if (task.kind === 'work' && path.length + into.length === 1 && settings.department !== 'none') task.department = settings.department;
    const link = g.linkAt(graph, wire?.pin);
    if (link) {
      // The wire to what is outside goes in the network around this one.
      editAt(g.pathOf(link.graph), (outer) => {
        const next = g.editInside(outer, link.self.split('/'), (x) => (expanded ? g.addBelow(x, task) : g.addTask(x, task)));
        const near = g.subKey(link.self, task.id);
        return wire.side === 'out' ? g.addWire(next, link.key, near) : g.addWire(next, near, link.key);
      });
      setSelected({ type: 'node', key: task.id });
      return;
    }
    editAt([...path, ...into], (x) => {
      // The spot on screen says nothing about the cards' own spots while networks are shown in place.
      const next = expanded ? g.addBelow(x, task) : g.addTask(x, task);
      if (!wire) return path.length > 1 && inSequence && task.kind === 'work' ? g.afterPrevious(next, task.id) : next;
      return wire.side === 'out' ? g.addWire(next, source, task.id) : g.addWire(next, task.id, source);
    });
    setSelected({ type: 'node', key: [...into, task.id].join('/') });
  };

  /** Adds a task inside the one at the end of a path, and puts the cursor in its name. */
  const addInside = useCallback((at) => {
    const task = g.makeTask();
    editAt(at, (x) => (inSequence ? g.afterPrevious(g.addBelow(x, task), task.id) : g.addBelow(x, task)));
    setPane(true);
    focusSoon(`sub-${task.id}`);
  }, [editAt, inSequence]);
  const addSubTask = useCallback((key) => {
    setSelected({ type: 'node', key });
    addInside([...here.current, ...key.split('/')]);
  }, [addInside]);

  const setDepartment = (key, department) => {
    const place = g.locate(graph, key);
    editAt(g.pathOf(place.graph), (x) => g.updateNode(x, place.id, { department }));
  };

  const setTrigger = (key, trigger) => {
    const place = g.locate(graph, key);
    editAt(g.pathOf(place.graph), (x) => g.updateNode(x, place.id, { when: toggleTrigger(g.nodeOf(x, place.id).when, trigger) }));
  };
  const setChart = (key, view) => {
    const place = g.locate(graph, key);
    editAt(g.pathOf(place.graph), (x) => g.updateNode(x, place.id, { view }));
  };
  const insertChart = (level, wireId, at) => {
    const chart = { ...g.makeChart(settings.chart), x: land(at.x), y: land(at.y) };
    editAt(level, (x) => g.insertOnWire(x, wireId, chart));
    setSelected({ type: 'node', key: [...level.slice(path.length), chart.id].join('/') });
  };
  const sendNotice = useCallback((key) => {
    const place = g.locate(openGraph.current, key);
    setSending(g.placeOf(place.graph, place.id));
  }, []);
  const noticeSent = (level, id) => {
    change((d) => ({ ...d, board: markSent(d.board, level, id) }));
    say('Marked as sent.', true);
  };

  const setFlag = (key, flag) => {
    const place = g.locate(graph, key);
    editAt(g.pathOf(place.graph), (x) => g.setFlag(x, place.id, flag));
  };

  const connect = ({ graph: level, from, to }) => {
    editAt(g.pathOf(level), (x) => g.addWire(x, from, to));
    const shared = level === graph && g.sharedTask(from, to);
    if (shared && !expanded) say(`“${g.labelOf(graph, to)}” now depends on “${g.labelOf(graph, from)}”. Open “${g.labelOf(graph, shared)}” to see the wire.`, true);
  };

  /** Tells which merge nodes lose their source, other than those that go along with it. */
  const lostMerges = (merges, level, id) => {
    const gone = g.placeOf(level, id);
    const count = merges.filter((m) => !`${g.placeOf(m.graph, m.id)}/`.startsWith(`${gone}/`)).length;
    return count ? ` ${count} merge ${count === 1 ? 'node misses' : 'nodes miss'} a task now.` : '';
  };

  /** Deletes a task, or a request when `at` is the main board. */
  const removeTask = (at, id) => {
    const level = g.graphsAlong(board, at).at(-1);
    const task = g.nodeOf(level, id);
    if (!task || g.isEnd(task)) { say('The request and done nodes always stay.'); return; }
    const name = task.kind === 'merge' ? `the merge node for “${g.labelOf(level, id)}”` : task.kind === 'notify' ? 'the notify node' : task.kind === 'chart' ? 'the visualiser' : task.kind === 'combine' ? 'the combine node' : `“${task.name || (at.length ? 'Untitled task' : 'Untitled request')}”`;
    const lost = lostMerges(task.kind === 'work' ? g.mergesOf(level, id) : [], level, id);
    editAt(at, (x) => g.removeTask(x, id));
    // Leave the panel on the task it was in, if it showed the one that is gone.
    const gone = [...at, id];
    const shown = [...path, ...(selected?.key?.split('/') || [])];
    if (gone.every((x, i) => x === shown[i])) {
      const outer = at.slice(path.length);
      setSelected(outer.length ? { type: 'node', key: outer.join('/') } : null);
    }
    say(`Deleted ${name}${g.hasSubTasks(task) ? ` and its ${at.length ? 'sub-tasks' : 'tasks'}` : ''}.${lost}`, true);
  };

  const removeWire = (at, id) => { editAt(at, (x) => g.removeWire(x, id)); setSelected(null); };

  const startRequest = () => {
    const request = newRequest(requestSettings);
    change((d) => ({ board: g.addBelow(d.board, request), path: [request.id] }));
    setSelected({ type: 'node', key: request.inside.nodes[0].id });
    setPane(true);
    focusSoon('node-name');
  };

  const toggleSnap = () => setSetting('snap', snap ? 'off' : 'on');
  const toggleSpread = () => {
    if (!hasNested(graph)) { say('Nothing to show in place: no task here has sub-tasks.'); return; }
    setSetting('all-networks', expanded ? 'off' : 'on');
  };
  const setAlign = (align) => {
    editGraph((x) => ((x.auto || expanded) && alignOf(x) === align ? x : { ...x, auto: x.auto || !expanded, align }));
    setTimeout(() => network.current.frame(), 0);
  };

  // Turning it off keeps every node where auto layout had put it.
  const toggleAuto = () => {
    if (expanded) return; // Networks shown in place are always laid out.
    const placed = network.current.placed();
    editGraph((x) => (x.auto ? { ...x, nodes: placed, auto: false } : { ...x, auto: true }));
    if (!graph.auto) setTimeout(() => network.current.frame(), 0);
  };

  const moveNode = (id, x, y) => {
    const placed = network.current.placed();
    editGraph((v) => g.updateNode(v.auto ? { ...v, nodes: placed, auto: false } : v, id, { x, y }));
    if (graph.auto) say('Auto layout is off, because you moved a task.', true);
  };

  const download = (content, name) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }));
    link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'request'}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  const exportRequest = () => { const request = asRequest(board, path[0]); download(request, g.titleOf(request)); };
  const exportBoard = () => download({ board }, `${APP_NAME} main board`);

  const importFile = async (e) => {
    const picked = e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    try {
      const file = JSON.parse(await picked.text());
      const { board: next, added } = importInto(board, file);
      change((d) => ({ ...d, board: next, path: added.length === 1 ? added : [] }));
      setSelected(null);
      if (added.length !== 1) say(`Added ${added.length} nodes to the main board.`, true);
    } catch {
      say(`“${picked.name}” was not exported from ${APP_NAME}.`);
    }
  };

  const toNotify = notifying && g.graphsAlong(board, notifying.path)[notifying.path.length];
  const chosenKey = selected?.type === 'node' && g.find(graph, selected.key) ? selected.key : null;

  const keys = useRef(null);
  keys.current = (e) => {
    if (e.key === 'Escape') {
      network.current.cancel();
      setMore(false);
      if (isTyping(e.target)) e.target.blur();
      return;
    }
    if (isTyping(e.target)) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if (key === 'y') { e.preventDefault(); redo(); }
      return;
    }
    if (e.altKey) return;
    // As in Houdini, Tab opens the add menu only while the pointer is over the network.
    // Everywhere else it keeps moving the keyboard focus.
    if (key === 'tab' && !e.shiftKey && network.current.isHovered()) { e.preventDefault(); network.current.openMenu(); }
    if ((key === 'delete' || key === 'backspace') && (chosenKey || selected?.type === 'wire')) {
      e.preventDefault();
      if (selected.type === 'wire') network.current.removeSelectedWire();
      else {
        const place = g.locate(graph, chosenKey);
        removeTask(g.pathOf(place.graph), place.id);
      }
    }
    if (key === 'h') network.current.frame();
    if (key === 'f') network.current.frame(chosenKey ? [chosenKey] : null);
    if (key === 'l') toggleAuto();
    if (key === 'g') toggleSnap();
    if (key === 'i' && chosenKey && !g.isEnd(g.find(graph, chosenKey))) enter(chosenKey);
    if (key === 'e') toggleSpread();
    if (key === 'u') goUp(path.length - 1);
    if (key === 'p') setPane((v) => !v);
  };
  useEffect(() => {
    const onKey = (e) => keys.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const tools = [
    ['undo', 'Undo', 'Ctrl+Z', undo, !canUndo],
    ['redo', 'Redo', 'Ctrl+Shift+Z', redo, !canRedo],
    ['frame', 'Show everything', 'H', () => network.current.frame()],
    ['panel', 'Parameters', 'P', () => setPane(!pane)],
  ];

  return (
    <div className={`app${pane ? ' has-pane' : ''}`}>
      <header className="bar">
        <h1>{APP_NAME}</h1>
        <RequestTree board={board} path={path} titles={graphs.map(g.titleOf)} onOpen={show} onGo={goToPlace} onRemove={(row) => removeTask(row.path.slice(0, -1), row.path.at(-1))} />
        <button className="button" onClick={startRequest}><span>New<span className="wide-only"> request</span></span></button>
        {waiting.length > 0 && (
          <button className="button bell-button" title="Updates to send" aria-label={`Updates to send: ${updates}`} onClick={() => setSending('all')}><Icon name="bell" />{updates}</button>
        )}
        <div className="more">
          <button className="icon-button" aria-label="More" aria-expanded={more} onClick={() => setMore(!more)}><Icon name="more" /></button>
          {more && (
            <>
              <div className="scrim" onPointerDown={() => setMore(false)} />
              <div className="menu" onClick={() => setMore(false)}>
                {!onBoard && <button onClick={exportRequest}>Export request</button>}
                {!onBoard && <button onClick={() => removeTask([], path[0])}>Delete request</button>}
                {!onBoard && <hr />}
                <button onClick={exportBoard}>Export everything</button>
                <button onClick={() => file.current.click()}>Import a file</button>
                <hr />
                <button onClick={() => setSettingsOpen(true)}>Settings</button>
              </div>
            </>
          )}
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={importFile} />
        </div>
        {!saved && <p className="unsaved" role="alert">Not saved. This browser blocks storage, so export your work.</p>}
      </header>

      <div className="tools">
        <button className="button is-main" title="Add node (Tab)" onClick={() => network.current.openMenu()}><Icon name="plus" />Add node</button>
        <LayoutMenu auto={graph.auto || expanded} fixed={expanded} spread={expanded} canSpread={hasNested(graph)} onSpread={toggleSpread} align={alignOf(graph)} snap={snap} onAuto={toggleAuto} onAlign={setAlign} onSnap={toggleSnap}
          onSnapAll={() => editGraph((x) => snapAll(x, Number(settings['grid-size'])))} onSettings={() => setSettingsOpen(true)} />
        {tools.map(([icon, label, key, run, disabled]) => (
          <button key={icon} className="icon-button" title={`${label} (${key})`} aria-label={label} disabled={disabled}
            aria-pressed={icon === 'panel' ? pane : undefined} onClick={run}><Icon name={icon} /></button>
        ))}
      </div>

      <main>
        <ListLimit value={settings['list-length'] === 'all' ? Infinity : Number(settings['list-length'])}>
        <NetworkView key={path.join(' ')} ref={network} graph={graph} expanded={expanded} settings={settings} step={step} selected={selected} onSelect={setSelected}
          onMove={moveNode}
          onConnect={connect}
          onAdd={addNode} onRemoveWire={removeWire} onInsertChart={insertChart} onChart={setChart} onFlag={setFlag} onDepartment={setDepartment} onTrigger={setTrigger} onSendNotice={sendNotice} onGo={goToPlace} onAddSubTask={addSubTask} onEnter={enter} onMessage={say} />
        </ListLimit>
        {onBoard && graph.nodes.length === 2 && <p className="empty-board"><span>No requests yet. Press <strong>New request</strong> to start one.</span></p>}
        <Breadcrumbs titles={graphs.map(g.titleOf)} onGo={goUp} />
        {message && (
          <div className="message" role="status">
            {message.text}
            {message.undo && <button onClick={() => { undo(); setMessage(null); }}>Undo</button>}
          </div>
        )}
      </main>

      <ProgressBar key={`progress-${path.join(' ')}`} graph={graph} />

      {pane && (
        <Parameters graph={graph} people={people} contacts={contacts} onSendNotice={(level, id) => setSending(g.placeOf(level, id))} selected={selected} editAt={editAt}
          onGo={(place) => goTo.current(place)} onChangeSource={(at, id) => setMerging({ graph: at, id })} onMessage={say}
          onAdd={addInside} onRemove={removeTask} onOpen={openTask} onNotify={(at, id) => setNotifying({ path: at, id })}
          onEnter={(at) => { dive(() => at); setSelected(null); }} onClose={() => setPane(false)} />
      )}

      {merging && <MergeDialog sources={g.mergeSources(merging.graph, merging)} current={merging.id && g.nodeOf(merging.graph, merging.id).sources} onPick={pickSources} onClose={() => setMerging(null)} />}
      {notices.length > 0 && <NoticeDialog notices={notices} onSent={noticeSent} onClose={() => setSending(null)} onMessage={say} />}
      {settingsOpen && <SettingsDialog settings={settings} onChange={setSetting} onReset={resetSettings} onClose={() => setSettingsOpen(false)} />}
      {toNotify && g.nodeOf(toNotify, notifying.id) && <NotifyDialog graph={toNotify} id={notifying.id} onClose={() => setNotifying(null)} onMessage={say} />}
    </div>
  );
}
