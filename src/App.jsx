import { useCallback, useEffect, useRef, useState } from 'react';
import NetworkView from './components/NetworkView.jsx';
import ProgressBar from './components/ProgressBar.jsx';
import NotifyDialog from './components/NotifyDialog.jsx';
import Parameters from './components/Parameters.jsx';
import { Icon } from './components/Icons.jsx';
import { APP_NAME } from './config.js';
import * as g from './lib/graph.js';
import { peopleIn } from './lib/people.js';
import { useDocument } from './lib/useDocument.js';

const isTyping = (el) => el?.closest?.('input, textarea, select');
const focusSoon = (id) => setTimeout(() => {
  const el = document.getElementById(id);
  el?.focus();
  el?.select();
}, 30);

export default function App() {
  const { doc, graph, change, editGraph, undo, redo, open, canUndo, canRedo, saved } = useDocument();
  const [selected, setSelected] = useState(null);
  const [pane, setPane] = useState(() => window.innerWidth > 760);
  const [more, setMore] = useState(false);
  const [notifying, setNotifying] = useState(null); // The node whose downstream gets a message
  const [message, setMessage] = useState(null); // { text, undo }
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

  const show = (id) => { open(id); setSelected(null); };

  const addNode = (department, at, wire) => {
    const node = g.makeNode(department.id, department.name, wire?.side === 'in' ? at.x - 270 : at.x, at.y - 22);
    editGraph((x) => {
      const next = g.addNode(x, node);
      if (!wire) return next;
      return wire.side === 'out' ? g.addWire(next, wire.key, node.id) : g.addWire(next, node.id, wire.key);
    });
    setSelected({ type: 'node', id: node.id });
    if (pane && window.innerWidth > 760) focusSoon('node-name');
  };

  const addTask = useCallback((nodeId) => {
    const task = g.makeTask();
    editGraph((x) => g.addTask(x, nodeId, task));
    setSelected({ type: 'node', id: nodeId, taskId: task.id });
    setPane(true);
    focusSoon(`task-${task.id}`);
  }, [editGraph]);

  const setFlag = useCallback((nodeId, taskId, flag) => editGraph((x) => g.setFlag(x, nodeId, taskId, flag)), [editGraph]);

  const removeNode = (id) => {
    if (g.find(graph, id).node?.kind !== 'work') { say('Every request keeps its request and done nodes.'); return; }
    const name = g.labelOf(graph, id);
    editGraph((x) => g.removeNode(x, id));
    setSelected(null);
    say(`Deleted “${name}”.`, true);
  };

  const removeWire = (id) => { editGraph((x) => g.removeWire(x, id)); setSelected(null); };

  const newRequest = () => {
    const next = g.emptyGraph();
    change((d) => ({ graphs: [...d.graphs, next], current: next.id }));
    setSelected({ type: 'node', id: next.nodes[0].id });
    setPane(true);
    focusSoon('node-name');
  };

  const deleteRequest = () => {
    const title = g.titleOf(graph);
    change((d) => {
      const rest = d.graphs.filter((x) => x.id !== d.current);
      const graphs = rest.length ? rest : [g.emptyGraph()];
      return { graphs, current: graphs[0].id };
    });
    setSelected(null);
    say(`Deleted “${title}”.`, true);
  };

  // Turning it off keeps every node where auto layout had put it.
  const toggleAuto = () => {
    const placed = network.current.placed();
    editGraph((x) => (x.auto ? { ...x, nodes: placed.nodes, auto: false } : { ...x, auto: true }));
    if (!graph.auto) setTimeout(() => network.current.frame(), 0);
  };

  const moveNode = (id, x, y) => {
    const placed = network.current.placed();
    editGraph((v) => g.updateNode(v.auto ? { ...v, nodes: placed.nodes, auto: false } : v, id, { x, y }));
    if (graph.auto) say('Auto layout is off, because you moved a node.', true);
  };

  const exportFile = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(graph, null, 2)], { type: 'application/json' }));
    link.download = `${g.titleOf(graph).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'request'}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const importFile = async (e) => {
    const picked = e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    try {
      const next = { ...g.readGraph(JSON.parse(await picked.text())), id: g.newId() };
      change((d) => ({ graphs: [...d.graphs, next], current: next.id }));
      setSelected(null);
    } catch {
      say(`“${picked.name}” is not a request exported from ${APP_NAME}.`);
    }
  };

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
    if ((key === 'delete' || key === 'backspace') && selected) {
      e.preventDefault();
      if (selected.type === 'wire') removeWire(selected.id);
      else removeNode(selected.id);
    }
    if (key === 'h') network.current.frame();
    if (key === 'f') network.current.frame(selected?.type === 'node' ? [selected.id] : null);
    if (key === 'l') toggleAuto();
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
    ['frame', 'Show all nodes', 'H', () => network.current.frame()],
    ['panel', 'Parameters', 'P', () => setPane(!pane)],
  ];

  return (
    <div className={`app${pane ? ' has-pane' : ''}`}>
      <header className="bar">
        <h1>{APP_NAME}</h1>
        <select className="request-select" aria-label="Request" value={graph.id} onChange={(e) => show(e.target.value)}>
          {doc.graphs.map((x) => <option key={x.id} value={x.id}>{g.titleOf(x)}</option>)}
        </select>
        <button className="button" onClick={newRequest}><span>New<span className="wide-only"> request</span></span></button>
        <div className="more">
          <button className="icon-button" aria-label="Request options" aria-expanded={more} onClick={() => setMore(!more)}><Icon name="more" /></button>
          {more && (
            <>
              <div className="scrim" onPointerDown={() => setMore(false)} />
              <div className="menu" onClick={() => setMore(false)}>
                <button onClick={exportFile}>Export request</button>
                <button onClick={() => file.current.click()}>Import request</button>
                <button onClick={deleteRequest}>Delete request</button>
              </div>
            </>
          )}
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={importFile} />
        </div>
        {!saved && <p className="unsaved" role="alert">Not saved. This browser blocks storage, so export your request.</p>}
      </header>

      <div className="tools">
        <button className="button is-main" title="Add node (Tab)" onClick={() => network.current.openMenu()}><Icon name="plus" />Add node</button>
        <button className="button auto-layout" title="Auto layout (L)" aria-label="Auto layout" aria-pressed={graph.auto} onClick={toggleAuto}><Icon name="arrange" /><span className="wide-only">Auto layout</span></button>
        {tools.map(([icon, label, key, run, disabled]) => (
          <button key={icon} className="icon-button" title={`${label} (${key})`} aria-label={label} disabled={disabled}
            aria-pressed={icon === 'panel' ? pane : undefined} onClick={run}><Icon name={icon} /></button>
        ))}
      </div>

      <main>
        <NetworkView key={graph.id} ref={network} graph={graph} selected={selected} onSelect={setSelected}
          onMove={moveNode}
          onConnect={(from, to) => editGraph((v) => g.addWire(v, from, to))}
          onAdd={addNode} onRemoveWire={removeWire} onFlag={setFlag} onAddTask={addTask}
          onEdit={() => setPane(true)} onMessage={say} />
        {message && (
          <div className="message" role="status">
            {message.text}
            {message.undo && <button onClick={() => { undo(); setMessage(null); }}>Undo</button>}
          </div>
        )}
      </main>

      <ProgressBar key={`progress-${graph.id}`} graph={graph} />

      {pane && (
        <Parameters graph={graph} people={peopleIn(doc.graphs)} selected={selected} edit={editGraph} onAddTask={addTask} onRemoveNode={removeNode} onNotify={setNotifying}
          onOpenNode={(id, taskId) => { setSelected({ type: 'node', id, taskId }); network.current.frame([id]); }}
          onClose={() => setPane(false)} />
      )}

      {notifying && <NotifyDialog graph={graph} nodeId={notifying} onClose={() => setNotifying(null)} onMessage={say} />}
    </div>
  );
}
