import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import LayoutMenu from '../../components/LayoutMenu.jsx';
import Timeline from '../../components/Timeline.jsx';
import MergeDialog from '../../components/MergeDialog.jsx';
import MoveDialog from '../../components/MoveDialog.jsx';
import BoardView from '../../components/BoardView.jsx';
import ProgressBar from '../../components/ProgressBar.jsx';
import { NoticeDialog } from '../../components/Notify.jsx';
import NotifyDialog from '../../components/NotifyDialog.jsx';
import AgentQueue, { QueueButton } from '../../components/Agents.jsx';
import RequestsDialog from '../../components/Requests.jsx';
import Parameters from '../../components/Parameters.jsx';
import { ListLimit } from '../../components/ListLimit.jsx';
import BoardTree from '../../components/BoardTree.jsx';
import Search from '../../components/Search.jsx';
import TimeBar from '../../components/TimeBar.jsx';
import TemplateDialog from '../../components/TemplateDialog.jsx';
import SettingsDialog from '../../components/SettingsDialog.jsx';
import { Icon } from '../../components/Icons.jsx';
import { BackupReminder, MoreMenu, SuiteMenu, useMessage } from '../../components/AppBar.jsx';
import { APP_NAME } from '../../config.js';
import { isBackup } from '../../lib/backups.js';
import { download } from '../../lib/files.js';
import { checked, isRequest, openIn, taskFor } from '../concepts/requests.js';
import { roomForVideos } from '../concepts/store.js';
import { useRequests } from '../concepts/useRequests.js';
import { saveBackup, saveProject } from '../everything.js';
import { fromTemplate, loadTemplates, makeTemplate, saveTemplates } from '../../lib/templates.js';
import { departments, departmentsFor, learnDepartments } from '../../lib/departments.js';
import { decidedBy, fillTimes, withoutTime } from '../../lib/schedule.js';
import { DAY } from '../../lib/time.js';
import { resetExamples } from '../../lib/examples.js';
import { filesOf, putFiles, tidyFiles } from '../../lib/payload-files.js';
import { asFile, importInto, withBoard } from '../../lib/board.js';
import { loadFolds, saveFolds } from '../../lib/folds.js';
import { chartsOf, withCharts } from '../../lib/progress.js';
import * as g from '../../lib/graph.js';
import { alignOf, snapAll, toGrid } from '../../lib/layout.js';
import { markSent, noticeOf, toggleTrigger, waitingNotices } from '../../lib/notices.js';
import { boardsFor, moveTo } from '../../lib/move.js';
import { contactsIn, peopleIn } from '../../lib/people.js';
import { hasNested } from '../../lib/scene.js';
import { litBy, litWith } from '../../lib/search.js';
import { resetSettings, useSettings } from '../../lib/useSettings.js';
import { addBox, boxOf, groupOf, makeBox, putIn, removeBox, updateBox, withBoxes, boxesOf } from '../../lib/boxes.js';
import { toggled, youIn } from '../../lib/approval.js';
import { canChange } from '../../lib/shared.js';
import { useDocument } from '../../lib/useDocument.js';
import { TeamState } from '../../components/Team.jsx';

const isTyping = (el) => el?.closest?.('input, textarea, select');
const focusSoon = (id) => setTimeout(() => {
  const el = document.getElementById(id);
  el?.focus();
  el?.select();
}, 30);

export default function TaskApp({ app, onApp, project, projects, onOpenProject, onManage, startOnTimeline = false, goal }) {
  const { doc, graphs, path, change, editAt, undo, redo, dive, canUndo, canRedo, saved, unreadable } = useDocument(project.id, () => setTimeout(() => say('You can view this, but not change it.'), 0));
  const { board } = doc;
  const graph = graphs.at(-1); // The open graph: the main board, or that of a task
  const onMain = !path.length;
  const editGraph = (fn, group) => editAt(path, fn, group);
  const [selected, setSelected] = useState(null);
  const [settings, setAnySetting] = useSettings();
  const [pane, setPane] = useState(() => window.innerWidth > 760 && settings.panel === 'on');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [folds, setFolds] = useState(loadFolds); // Cards you collapsed or opened yourself, by the key of their task.
  useEffect(() => saveFolds(folds), [folds]);
  const setFold = useCallback((key, isFolded) => setFolds((all) => ({ ...all, [key]: isFolded })), []);
  const setSetting = (id, value) => {
    setAnySetting(id, value);
    if (id === 'cards') setFolds({});
  };
  const snap = settings.snap === 'on';
  const step = snap ? Number(settings['grid-size']) : 0; // What cards snap to.
  const land = step ? (v) => toGrid(v, step) : Math.round;
  const inSequence = settings['sub-tasks'] === 'sequence';
  // Whether boards are shown in place. Normally a card lists its sub-tasks, at every level.
  const expanded = settings['all-networks'] === 'on' && hasNested(graph);
  const [query, setQuery] = useState(''); // What is in the search bar.
  const said = useDeferredValue(query);
  const [traced, setTraced] = useState(null); // The key of the task or milestone whose deciding tasks light up, while it is selected.
  const isTraced = Boolean(traced) && selected?.type === 'node' && selected.key === traced;
  const lit = useMemo(() => {
    if (isTraced && g.find(graph, traced)) {
      const place = g.locate(graph, traced);
      return litWith([...decidedBy(place.graph, place.id), place], graph);
    }
    return said.trim() ? litBy(board, said, graph) : null;
  }, [board, said, graph, isTraced, traced]);
  const [onTimeline, setOnTimeline] = useState(startOnTimeline);
  const [barsOpen, setBarsOpen] = useState(false); // On a phone the bars at the bottom are thin lines until you tap them.
  const [toMove, setToMove] = useState(null); // { path, id } of the task that goes to another board
  const [picking, setPicking] = useState(null); // { at, wire } for the template that is chosen
  const [merging, setMerging] = useState(null); // { graph, id } to change a merge node, or { graph, before, at, wire } for a new one
  const [notifying, setNotifying] = useState(null); // { path, id } of the task whose downstream gets a message
  const [sending, setSending] = useState(null); // 'all', or the place of one notify node
  const waiting = useMemo(() => waitingNotices(board), [board]);
  const people = useMemo(() => peopleIn([board]), [board]);
  const contacts = useMemo(() => contactsIn([board]), [board]);
  // What the concept graph asks for. Its tasks are only looked up when there are any.
  const { items: concepts, link } = useRequests(project.id);
  const [asking, setAsking] = useState(false); // Whether the window with requests is open.
  const [onQueue, setOnQueue] = useState(false); // Whether the agent queue is open.
  const hasRequests = concepts.some(isRequest);
  const requests = useMemo(() => (hasRequests ? checked(concepts, g.tasksByKey(board)) : concepts), [concepts, hasRequests, board]);
  const openRequests = useMemo(() => openIn(requests).length, [requests]);
  const updates = waiting.reduce((sum, n) => sum + noticeOf(n.graph, n.id).changes.length, 0);
  const notices = sending ? waiting.filter((n) => sending === 'all' || sending === g.placeOf(n.graph, n.id)) : [];
  useEffect(() => { if (sending && !notices.length) setSending(null); }, [sending, notices.length]);
  const [message, setMessage] = useMessage(() => (unreadable ? { text: 'Part of your saved work could not be read. A copy is kept in this browser.' } : null)); // { text, undo }
  const canvas = useRef(null);
  const file = useRef(null);
  const search = useRef(null);

  useEffect(() => { const timer = setTimeout(() => tidyFiles().catch(() => {}), 5000); return () => clearTimeout(timer); }, []);
  const say = useCallback((text, canBeUndone = false) => setMessage({ text, undo: canBeUndone }), []);

  // "Undo" in a message belongs to the edit it reports, so the message goes once something else changes.
  const messageDoc = useRef(null);
  useEffect(() => { messageDoc.current = doc; }, [message]);
  useEffect(() => { if (messageDoc.current !== doc) setMessage((m) => (m?.undo ? null : m)); }, [doc]);

  /** Opens the board at a path. */
  const show = (at) => { dive(() => at); setSelected(null); };

  // `enter` and `addSubTask` go to every card, so they stay the same while you work.
  const here = useRef(path);
  here.current = path;
  const openGraph = useRef(graph);
  openGraph.current = graph;
  /** Opens the board of the task at a key in the open graph. */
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
  /** Selects a task anywhere, and goes to its board if it is not on screen. A sub-task can stay a row on its card. */
  const openTask = (at, id, asRow = true) => {
    const inside = path.every((x, i) => x === at[i]);
    const ids = [...at.slice(path.length), id];
    // A card lists its sub-tasks, but no other nodes that are inside.
    const isListed = ids.length === 1 || (asRow && ids.length === 2 && g.find(graph, ids.join('/'))?.kind === 'work');
    // The timeline lists every level, so there is no need to leave for another board.
    const isRow = onTimeline && ['work', 'milestone'].includes(g.find(graph, ids.join('/'))?.kind);
    if (inside && (expanded || isListed || isRow)) {
      setSelected({ type: 'node', key: ids.join('/') });
      canvas.current.frame([ids.join('/')]);
    } else {
      dive(() => at);
      setSelected({ type: 'node', key: id });
    }
  };

  /** Goes to a task that was searched for, and brings it close. Another board first has to be drawn. */
  const goToFound = ({ graph: there, id, at = g.pathOf(there) }) => {
    openTask(at, id);
    if (at.join('/') !== path.join('/')) setTimeout(() => canvas.current.frame([[...at, id].join('/'), id]), 80);
  };

  useEffect(() => { if (goal) goToFound(goal); }, []); // Coming from the concept graph to see a task.

  const goTo = useRef(null);
  goTo.current = ({ graph: there, id }) => openTask(g.pathOf(there), id, false);

  const goToPlace = useCallback((place) => goTo.current(place), []);

  const { auto, align, department } = settings;
  const newTask = useCallback(() => withBoard(g.makeTask(), { auto: auto === 'on', align: align === 'same' ? null : align }), [auto, align]);
  /** Gives a new task the usual department, unless it already takes over that of the task it is in. */
  const dressed = useCallback((task, level) => (task.kind !== 'work' || department === 'none' || level.context?.department || !departments().some((d) => d.id === department) ? task : { ...task, department }), [department]);

  const addNode = (type, at, wire) => {
    if (!canChange()) { say('You can view this, but not change it.'); return; }
    if (type === 'group' || type === 'note') { placeBox(type, at); return; }
    if (type === 'template') { setPicking({ at, wire }); return; }
    if (type === 'merge') {
      const place = wire && expanded ? g.locate(graph, wire.key) : { graph, id: wire?.key };
      setMerging({ graph: place.graph, before: place.id, at, wire });
      return;
    }
    placeNew({
      notify: () => g.makeNotify(settings.trigger),
      chart: () => g.makeChart(settings.chart),
      combine: g.makeCombine,
      split: g.makeSplit,
      milestone: g.makeMilestone,
      approval: g.makeApproval,
      task: newTask,
    }[type](), at, wire);
    if (pane && window.innerWidth > 760) focusSoon('node-name');
  };

  /** A new group box or comment box. A group box can start around a node. */
  const placeBox = (kind, at, nodes = []) => {
    if (expanded) { say('Boxes can only be added while sub-task boards are not shown in place.'); return; }
    const made = makeBox(kind, land(at.x), land(at.y), nodes);
    editGraph((x) => addBox(x, made));
    setSelected({ type: 'box', id: made.id });
    if (pane && window.innerWidth > 760) focusSoon('box-title');
  };
  const editBox = (id) => { setSelected({ type: 'box', id }); setPane(true); focusSoon('box-title'); };
  /** Without auto layout, with everything where it is on screen now. */
  const asPlaced = () => {
    const [placed, rects] = [canvas.current.placed(), canvas.current.boxes()];
    return (x) => (x.auto ? withBoxes({ ...x, nodes: placed, auto: false }, boxesOf(x).map((b) => ({ ...b, ...rects[b.id] }))) : x);
  };
  const moveBox = (id, { x, y, dx, dy }) => {
    const rect = canvas.current.boxes()[id];
    const inside = new Set(boxOf(graph, id).nodes);
    const holds = graph.nodes.some((n) => inside.has(n.id));
    const free = holds ? asPlaced() : (v) => v; // Auto layout has no say in a box without nodes.
    editGraph((v) => {
      const next = free(v);
      return updateBox({ ...next, nodes: holds ? next.nodes.map((n) => (inside.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)) : next.nodes }, id, { x, y, w: rect.w, h: rect.h });
    });
    if (holds && graph.auto) say('Auto layout is off, because you moved a group box.', true);
  };
  const resizeBox = (id, rect, around) => editGraph((x) => putIn(updateBox(x, id, rect), around.filter((n) => !groupOf(x, n)), id));
  const deleteBox = (id) => {
    const { kind, nodes } = boxOf(graph, id);
    editGraph((x) => removeBox(x, id));
    setSelected(null);
    say(kind === 'note' ? 'Deleted the comment box.' : `Deleted the group box.${nodes.length ? ' The nodes in it are still there.' : ''}`, true);
  };

  const pickSources = (sources) => {
    const { graph: level, id, at, wire } = merging;
    setMerging(null);
    if (id) editAt(g.pathOf(level), (x) => g.setSources(x, id, sources));
    else placeNew(g.makeMerge(sources), at, wire);
  };

  const linkRequest = (id, key) => link(id, key).catch(() => say('The concept graph could not be saved.'));
  /** Makes the task that a request asks for on the open board. Undo takes the task away, and then the request is open again. */
  const fulfil = (request, department) => {
    const task = { ...newTask(), ...taskFor(request, requests, department) };
    editAt(path, (x) => g.addBelow(x, task));
    linkRequest(request.id, task.key);
    setAsking(false);
    setOnTimeline(false);
    setSelected({ type: 'node', key: task.id });
    setTimeout(() => canvas.current.frame([task.id]), 80);
    say(`Made “${task.name || 'Untitled task'}”. The request is fulfilled.`, true);
  };
  /** Changes a task from the agent queue. */
  const actOnQueue = ({ graph: at, id }, fn) => editAt(g.pathOf(at), (x) => fn(x, id));
  const describe = ({ graph: at, id }) => { setPane(true); goToFound({ graph: at, id }); focusSoon('description'); };
  const showRequest = (id) => onApp('concepts', { id });

  const pickTemplate = (template) => {
    const { at, wire } = picking;
    setPicking(null);
    const task = fromTemplate(template);
    if (at) placeNew(task, at, wire);
    else { editAt(path, (x) => g.addBelow(x, task)); startOn(path, task.id); }
    say(`Added “${task.name || template.name}” from a template.`, true);
  };
  const saveTemplate = (at, id) => {
    const template = makeTemplate(g.nodeOf(g.graphsAlong(board, at).at(-1), id));
    say(saveTemplates([...loadTemplates(), template]) ? `Saved “${template.name}” as a template. Find it under Add node.` : 'There is no room left in this browser for a template.');
  };
  const backUp = async () => { const lacks = await saveBackup({ id: project.id, board }); if (lacks) say(lacks); };

  const placeNew = (made, at, wire) => {
    const [x0, y0] = [wire?.side === 'in' ? at.x - 270 : at.x, at.y - 22].map(land);
    // Pulled from a task in a frame, the new one goes in the same frame.
    const from = wire && expanded ? g.locate(graph, wire.key) : { graph, id: wire?.key };
    const into = g.pathOf(from.graph).slice(path.length);
    const source = from.id;
    const task = { ...made, x: x0, y: y0 };
    const link = g.linkAt(graph, wire?.pin);
    if (link) {
      // The wire to what is outside goes in the board around this one.
      editAt(g.pathOf(link.graph), (outer) => {
        const next = g.editInside(outer, link.self.split('/'), (x) => (expanded ? g.addBelow : g.addTask)(x, dressed(task, x)));
        const near = g.subKey(link.self, task.id);
        return wire.side === 'out' ? g.addWire(next, link.key, near) : g.addWire(next, near, link.key);
      });
      setSelected({ type: 'node', key: task.id });
      return;
    }
    const group = !into.length && !expanded && canvas.current.groupAt(at); // Added on a group box, it goes in there.
    editAt([...path, ...into], (x) => {
      // The spot on screen says nothing about the cards' own spots while boards are shown in place.
      const added = (expanded ? g.addBelow : g.addTask)(x, dressed(task, x));
      const next = group ? putIn(added, [task.id], group) : added;
      if (!wire) return inSequence && task.kind === 'work' ? g.afterPrevious(next, task.id) : next;
      return wire.side === 'out' ? g.addWire(next, source, task.id) : g.addWire(next, task.id, source);
    });
    setSelected({ type: 'node', key: [...into, task.id].join('/') });
  };

  /** Adds a task inside the one at the end of a path, and puts the cursor in its name. */
  const addInside = useCallback((at) => {
    const task = newTask();
    editAt(at, (x) => {
      const next = g.addBelow(x, dressed(task, x));
      return inSequence ? g.afterPrevious(next, task.id) : next;
    });
    setPane(true);
    focusSoon(`sub-${task.id}`);
  }, [editAt, inSequence, newTask, dressed]);
  const addSubTask = useCallback((key) => {
    setSelected({ type: 'node', key });
    setFold(g.find(openGraph.current, key).key, false);
    addInside([...here.current, ...key.split('/')]);
  }, [addInside, setFold]);

  /** From here on the new task is what you work on, so its name is ready to type. */
  const startOn = (at, id) => {
    setSelected({ type: 'node', key: [...at, id].slice(path.length).join('/') });
    setPane(true);
    focusSoon('node-name');
  };
  // On the timeline there is no spot to choose. A new task goes inside the one that is selected, if that still shows there.
  const chosenRow = (key) => {
    const place = key && g.find(graph, key) && g.locate(graph, key);
    const kind = place && g.nodeOf(place.graph, place.id).kind;
    return ['work', 'milestone'].includes(kind) && !(kind === 'work' && ['done', 'cut'].includes(g.flagOf(place.graph, place.id))) ? { ...place, kind } : null;
  };
  const addOnTimeline = (key) => {
    const row = chosenRow(key);
    const at = !row ? path : [...g.pathOf(row.graph), ...(row.kind === 'work' ? [row.id] : [])];
    const task = newTask();
    editAt(at, (x) => {
      const next = g.addBelow(x, dressed(task, x));
      return inSequence ? g.afterPrevious(next, task.id) : next;
    });
    startOn(at, task.id);
  };
  const addAfter = (key) => {
    const { graph: level, id } = g.locate(graph, key);
    const at = g.pathOf(level);
    const task = newTask();
    editAt(at, (x) => g.addWire(g.addBelow(x, dressed(task, x)), id, task.id));
    startOn(at, task.id);
  };
  /** The options behind a row of the timeline. */
  const actOnRow = (action, key) => {
    const { graph: level, id } = g.locate(graph, key);
    const at = g.pathOf(level);
    ({
      details: () => { setSelected({ type: 'node', key }); setPane(true); },
      open: () => enter(key),
      show: () => { setOnTimeline(false); setTimeout(() => goToFound({ at, id }), 0); },
      inside: () => addOnTimeline(key),
      after: () => addAfter(key),
      move: () => askMove(at, id),
      delete: () => removeTask(at, id),
    })[action]();
  };

  const setDepartment = (key, department) => {
    const place = g.locate(graph, key);
    editAt(g.pathOf(place.graph), (x) => g.updateNode(x, place.id, { department }));
  };

  const setTrigger = (key, trigger) => {
    const place = g.locate(graph, key);
    editAt(g.pathOf(place.graph), (x) => g.updateNode(x, place.id, { when: toggleTrigger(g.nodeOf(x, place.id).when, trigger) }));
  };
  /** Changes one of the charts on a node. */
  const setChart = (key, view, at) => {
    const place = g.locate(graph, key);
    editAt(g.pathOf(place.graph), (x) => {
      const node = g.nodeOf(x, place.id);
      return g.updateNode(x, place.id, withCharts(node, chartsOf(node).map((c, i) => (i === at ? { ...c, view } : c))));
    });
  };
  const insertChart = (level, wireId, at) => {
    const chart = { ...g.makeChart(settings.chart), x: land(at.x), y: land(at.y) };
    editAt(level, (x) => g.insertOnWire(x, wireId, chart));
    setSelected({ type: 'node', key: [...level.slice(path.length), chart.id].join('/') });
  };
  /** Approves a task as you, by its key, or takes that back. Nobody can do it for someone else. */
  const approve = useCallback((level, id, key, whyNot) => {
    if (whyNot) { say(whyNot); return; }
    const node = g.nodeOf(level, id);
    const you = youIn(node);
    if (!you) return;
    editAt(g.pathOf(level), (x) => g.updateNode(x, id, toggled(g.nodeOf(x, id), you.id, key)), null, { isApproval: true });
  }, [editAt, say]);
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

  /** Deletes what is on the board at a path. */
  const removeTask = (at, id) => {
    const level = g.graphsAlong(board, at).at(-1);
    const task = g.nodeOf(level, id);
    if (!task || g.isEnd(task)) { say('The start and done nodes always stay.'); return; }
    const name = task.kind === 'merge' ? `the merge node for “${g.labelOf(level, id)}”` : task.kind === 'notify' ? 'the notify node' : task.kind === 'chart' ? 'the visualiser' : task.kind === 'combine' ? 'the combine node' : task.kind === 'split' ? 'the split node' : task.kind === 'approval' ? `the approval node${task.name ? ` “${task.name}”` : ''}` : task.kind === 'milestone' ? `the milestone${task.name ? ` “${task.name}”` : ''}` : `“${task.name || 'Untitled task'}”`;
    const lost = lostMerges(task.kind === 'work' ? g.mergesOf(level, id).filter((m) => m.kind === 'merge') : [], level, id);
    editAt(at, (x) => g.removeTask(x, id));
    // Leave the panel on the task it was in, if it showed the one that is gone.
    const gone = [...at, id];
    const shown = [...path, ...(selected?.key?.split('/') || [])];
    if (gone.every((x, i) => x === shown[i])) {
      const outer = at.slice(path.length);
      setSelected(outer.length ? { type: 'node', key: outer.join('/') } : null);
    }
    say(`Deleted ${name}${g.hasSubTasks(task) ? ' and its sub-tasks' : ''}.${lost}`, true);
  };

  const askMove = (at, id) => setToMove({ path: at, id });
  const moveTask = (to) => {
    const { path: at, id } = toMove;
    setToMove(null);
    const name = g.labelOf(g.graphsAlong(board, at).at(-1), id);
    const { board: next, path: place, lost, problem } = moveTo(board, at, id, to);
    if (problem) { say(problem); return; }
    // Whoever is inside the task, or on its board, stays where they are.
    const old = [...at, id];
    const isInside = old.every((x, i) => path[i] === x);
    change((d) => ({ ...d, board: next, path: isInside ? [...place, ...path.slice(old.length)] : d.path }));
    if (!isInside) setSelected(null);
    setMessage({
      text: `Moved “${name}” to “${g.titleOf(g.graphsAlong(next, to).at(-1))}”.${lost ? ` ${lost} ${lost === 1 ? 'wire makes' : 'wires make'} no sense there and ${lost === 1 ? 'was' : 'were'} removed.` : ''}`,
      undo: true,
      go: isInside ? null : place,
    });
  };

  const removeWire = (at, id) => { editAt(at, (x) => g.removeWire(x, id)); setSelected(null); };

  const toggleSnap = () => setSetting('snap', snap ? 'off' : 'on');
  const toggleSpread = () => {
    if (!hasNested(graph)) { say('Nothing to show in place: no task here has sub-tasks.'); return; }
    setSetting('all-networks', expanded ? 'off' : 'on');
  };
  const setAlign = (align) => {
    editGraph((x) => ((x.auto || expanded) && alignOf(x) === align ? x : { ...x, auto: x.auto || !expanded, align }));
    setTimeout(() => canvas.current.frame(), 0);
  };

  // Turning it off keeps every node where auto layout had put it.
  const toggleAuto = () => {
    if (expanded) return; // Boards shown in place are always laid out.
    const free = asPlaced();
    editGraph((x) => (x.auto ? free(x) : { ...x, auto: true }));
    if (!graph.auto) setTimeout(() => canvas.current.frame(), 0);
  };

  /** `group` is the id of the group box where it was let go, or null. */
  const moveNode = (id, x, y, group) => {
    const isSame = (groupOf(graph, id)?.id || null) === group;
    // With auto layout, going into a group box or out of it is all that a move has to say.
    if (graph.auto && !isSame) { editGraph((v) => putIn(v, [id], group)); return; }
    const free = asPlaced();
    editGraph((v) => { const next = g.updateNode(free(v), id, { x, y }); return isSame ? next : putIn(next, [id], group); });
    if (graph.auto) say('Auto layout is off, because you moved a task.', true);
  };

  const exportTask = async () => {
    const file = asFile(graphs.at(-2), path.at(-1));
    const room = roomForVideos();
    const files = await filesOf([g.nodeOf(graphs.at(-2), path.at(-1))], room).catch(() => null);
    download({ ...file, departments: departmentsFor(file), ...(files ? { files } : {}) }, g.titleOf(file));
    if (room.isLacking) say('There was no room in the file for all payload files. Keep the originals of those yourself.');
  };
  const exportAll = async () => { const lacks = await saveProject(project, board); if (lacks) say(lacks); };

  const fillEstimates = () => {
    const count = withoutTime(graph).length;
    editGraph((x) => fillTimes(x, DAY));
    say(`${count} ${count === 1 ? 'task now takes' : 'tasks now take'} 1 day. Change it in Parameters.`, true);
  };

  const newExamples = () => {
    editAt([], resetExamples, null, { isQuiet: true });
    setSelected(null);
    say('The examples on the main board are new again. Your other tasks stay as they are.', true);
  };

  const importFile = async (e) => {
    const picked = e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    try {
      const said = JSON.parse(await picked.text());
      if (isBackup(said)) { say('That is a backup of everything. Restore it with Manage projects in this menu.'); return; }
      const { graph: next, added } = importInto(graph, said, board);
      learnDepartments(said.departments);
      await putFiles(said.files).catch(() => {});
      editGraph(() => next);
      setSelected(added.length === 1 ? { type: 'node', key: added[0] } : null);
      say(`Added ${added.length === 1 ? `“${g.labelOf(next, added[0])}”` : `${added.length} nodes`} to this board.`, true);
      setTimeout(() => canvas.current.frame(), 0);
    } catch {
      say(`“${picked.name}” was not exported from ${APP_NAME}.`);
    }
  };

  const toNotify = notifying && g.graphsAlong(board, notifying.path)[notifying.path.length];
  const chosenKey = selected?.type === 'node' && g.find(graph, selected.key) ? selected.key : null;

  /** On the board you choose what to add and where. On the timeline it is always a task. */
  const askNode = () => (onTimeline ? addOnTimeline(chosenKey) : canvas.current.openMenu());
  const under = onTimeline ? chosenRow(chosenKey) : null;
  const isUnder = under?.kind === 'work';

  const keys = useRef(null);
  keys.current = (e) => {
    if (e.key === 'Escape') {
      canvas.current.cancel();
      if (isTyping(e.target)) e.target.blur();
      return;
    }
    if (isTyping(e.target)) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if (key === 'y') { e.preventDefault(); redo(); }
      if (key === 'k') { e.preventDefault(); search.current.focus(); }
      return;
    }
    if (e.altKey) return;
    if (key === '/') { e.preventDefault(); search.current.focus(); }
    // As in Houdini, Tab opens the add menu only while the pointer is over the board.
    // Everywhere else it keeps moving the keyboard focus.
    if (key === 't') { setOnTimeline(!onTimeline); return; }
    if (key === 'tab' && !onTimeline && !e.shiftKey && canvas.current.isHovered()) { e.preventDefault(); canvas.current.openMenu(); }
    if ((key === 'delete' || key === 'backspace') && (chosenKey || ['wire', 'box'].includes(selected?.type))) {
      e.preventDefault();
      if (selected.type === 'wire') canvas.current.removeSelectedWire();
      else if (selected.type === 'box') { if (boxOf(graph, selected.id)) deleteBox(selected.id); }
      else {
        const place = g.locate(graph, chosenKey);
        removeTask(g.pathOf(place.graph), place.id);
      }
    }
    if (key === 'i' && chosenKey && !g.isEnd(g.find(graph, chosenKey))) enter(chosenKey);
    if (key === 'u') goUp(path.length - 1);
    if (key === 'p' && !e.shiftKey) setPane((v) => !v);
    if (onTimeline) return; // The others are for the canvas.
    // As in Houdini, with the selected node in the group box.
    if (e.shiftKey && (key === 'o' || key === 'p')) {
      e.preventDefault();
      placeBox(key === 'o' ? 'group' : 'note', canvas.current.spot(), key === 'o' && chosenKey && !chosenKey.includes('/') ? [chosenKey] : []);
      return;
    }
    if (key === 'h') canvas.current.frame();
    if (key === 'f') canvas.current.frame(chosenKey ? [chosenKey] : selected?.type === 'box' ? [`box:${selected.id}`] : null);
    if (key === 'l') toggleAuto();
    if (key === 'g') toggleSnap();
    if (key === 'e') toggleSpread();
  };
  useEffect(() => {
    const onKey = (e) => keys.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const tools = [
    ['undo', 'Undo', 'Ctrl+Z', undo, !canUndo],
    ['redo', 'Redo', 'Ctrl+Shift+Z', redo, !canRedo],
    ['frame', 'Show everything', 'H', () => canvas.current.frame(), onTimeline],
    ['panel', 'Parameters', 'P', () => setPane(!pane)],
  ];

  return (
    <div className={`app${pane ? ' has-pane' : ''}`}>
      <header className="bar">
        <SuiteMenu app={app} onApp={onApp} />
        <BoardTree board={board} path={path} titles={graphs.map(g.titleOf)} project={project} projects={projects} onOpenProject={onOpenProject} onManage={onManage} onOpen={show} onGo={goToPlace} onRemove={(row) => removeTask(row.path.slice(0, -1), row.path.at(-1))} />
        {waiting.length > 0 && (
          <button className="button bell-button" title="Updates to send" aria-label={`Updates to send: ${updates}`} onClick={() => setSending('all')}><Icon name="bell" />{updates}</button>
        )}
        {openRequests > 0 && <button className="button requests-button" title="Task requests from the concept graph" aria-label={`Open task requests: ${openRequests}`} onClick={() => setAsking(true)}><Icon name="request" /><span className="wide-only">Requests</span>{openRequests}</button>}
        <QueueButton board={board} onOpen={() => setOnQueue(true)} />
        <MoreMenu onManage={onManage} onSettings={() => setSettingsOpen(true)}>
          {!onMain && <button onClick={exportTask}>Export this task</button>}
          {!onMain && <button onClick={() => askMove(path.slice(0, -1), path.at(-1))}>Move this task</button>}
          {!onMain && <button onClick={() => removeTask(path.slice(0, -1), path.at(-1))}>Delete this task</button>}
          {!onMain && <hr />}
          <button onClick={backUp}>Back up everything</button>
          <button onClick={exportAll}>Export this project</button>
          <button onClick={() => file.current.click()}>Import a file</button>
          <hr />
          <button onClick={() => setAsking(true)}>Task requests</button>
          <button onClick={() => setOnQueue(true)}>Agent queue</button>
          <button onClick={() => setPicking({})}>Templates</button>
          <button onClick={newExamples}>Reset the examples</button>
        </MoreMenu>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={importFile} />
        <TeamState />
        {!saved && canChange() && <p className="unsaved" role="alert">Not saved. This browser is full or blocks storage. Choose Back up everything to keep your work.</p>}
      </header>

      <div className="tools">
        <button className="button is-main" title={onTimeline ? (isUnder ? `Add a sub-task to “${g.labelOf(under.graph, under.id)}”` : 'Add a task to this board') : 'Add node (Tab)'} onClick={askNode}><Icon name="plus" />{!onTimeline ? 'Add node' : isUnder ? 'Sub-task' : 'Add task'}</button>
        <button className={`button auto-layout${onTimeline ? ' is-on' : ''}`} title="Timeline (T)" aria-label="Timeline" aria-pressed={onTimeline} onClick={() => setOnTimeline(!onTimeline)}><Icon name="timeline" /><span className="wide-only">Timeline</span></button>
        <LayoutMenu disabled={onTimeline} auto={graph.auto || expanded} fixed={expanded} spread={expanded} canSpread={hasNested(graph)} onSpread={toggleSpread} align={alignOf(graph)} snap={snap} onAuto={toggleAuto} onAlign={setAlign} onSnap={toggleSnap}
          onSnapAll={() => editGraph((x) => snapAll(x, Number(settings['grid-size'])))} onSettings={() => setSettingsOpen(true)} />
        {tools.map(([icon, label, key, run, disabled]) => (
          <button key={icon} className="icon-button" title={`${label} (${key})`} aria-label={label} disabled={disabled}
            aria-pressed={icon === 'panel' ? pane : undefined} onClick={run}><Icon name={icon} /></button>
        ))}
      </div>

      <main>
        <div className={onTimeline ? 'behind' : 'in-front'} inert={onTimeline}>
        <ListLimit value={settings['list-length'] === 'all' ? Infinity : Number(settings['list-length'])}>
        <BoardView key={path.join(' ')} ref={canvas} graph={graph} expanded={expanded} settings={settings} step={step} selected={onTimeline ? null : selected} folds={folds} lit={lit} onFold={setFold} onSelect={setSelected}
          onMove={moveNode} onMoveBox={moveBox} onResizeBox={resizeBox} onEditBox={editBox}
          onConnect={connect}
          onAdd={addNode} onRemoveWire={removeWire} onInsertChart={insertChart} onChart={setChart} onFlag={setFlag} onDepartment={setDepartment} onTrigger={setTrigger} onSendNotice={sendNotice} onApprove={approve} onGo={goToPlace} onAddSubTask={addSubTask} onEnter={enter} onMessage={say} />
        </ListLimit>
        </div>
        {onTimeline && <Timeline key={`timeline ${path.join(' ')}`} graph={graph} withTime={settings.time === 'on'} selected={selected?.type === 'node' ? selected.key : null} lit={lit} onSelect={(key) => { setSelected(key && { type: 'node', key }); if (key) setPane(true); }} onEnter={enter} onAct={actOnRow} onFill={fillEstimates} hasOvertime={doc.board.overtime === true} onOvertime={(isOn) => editAt([], (b) => { const { overtime, ...rest } = b; return isOn ? { ...rest, overtime: true } : rest; })} onHours={() => onManage('departments', true)} />}
        {onMain && !onTimeline && graph.nodes.length === 2 && <p className="empty-board"><span>Press <strong>Add node</strong> to add your first task between the start and the end.</span></p>}
        <Breadcrumbs titles={graphs.map(g.titleOf)} onGo={goUp} />
        <Search board={board} graph={graph} text={query} onText={setQuery} inputRef={search} onPick={goToFound} />
        <BackupReminder every={settings.remind} work={doc} isHidden={Boolean(message)} onBackUp={backUp} />
        {message && (
          <div className="message" role="status">
            {message.text}
            {message.go && <button onClick={() => { const at = message.go; setMessage(null); goToFound({ at: at.slice(0, -1), id: at.at(-1) }); }}>Show</button>}
            {message.undo && <button onClick={() => { undo(); setMessage(null); }}>Undo</button>}
          </div>
        )}
      </main>

      <div className={`bars${barsOpen ? ' is-open' : ''}`} onClick={() => { if (window.innerWidth <= 760) setBarsOpen(!barsOpen); }}>
        <button className="bars-toggle" aria-expanded={barsOpen} aria-label={barsOpen ? 'Make the bars thin' : 'Show progress and time in full'}><Icon name="down" /></button>
        <ProgressBar key={`progress-${path.join(' ')}`} graph={graph} />
        {settings.time === 'on' && <TimeBar key={`time-${path.join(' ')}`} graph={graph} />}
      </div>

      {pane && (
        <Parameters board={board} onQueue={() => setOnQueue(true)} requests={requests} onShowRequest={showRequest} onUnlinkRequest={(id) => linkRequest(id, null)} onRemoveBox={deleteBox} onApprove={approve} graph={graph} withTime={settings.time === 'on'} people={people} contacts={contacts} onSendNotice={(level, id) => setSending(g.placeOf(level, id))} selected={selected} isTraced={isTraced} onTrace={() => setTraced(isTraced ? null : selected.key)} onTemplate={saveTemplate} editAt={editAt}
          onGo={(place) => goTo.current(place)} onChangeSource={(at, id) => setMerging({ graph: at, id })} onMessage={say}
          onAdd={addInside} onRemove={removeTask} onMove={askMove} onOpen={openTask} onNotify={(at, id) => setNotifying({ path: at, id })}
          onEnter={(at) => { dive(() => at); setSelected(null); }} onClose={() => setPane(false)} />
      )}

      {asking && <RequestsDialog items={requests} tasks={g.tasksByKey(board)} boardName={onMain ? 'Main board' : g.titleOf(graph)} canMake={canChange()} onMake={fulfil} onLink={linkRequest} onShow={showRequest} onClose={() => setAsking(false)} />}
      {onQueue && <AgentQueue board={board} project={project} canEdit={canChange()} onAct={actOnQueue} onDescribe={describe} onGo={goToFound} onClose={() => setOnQueue(false)}
        doneWhen={(key) => requests.filter((r) => isRequest(r) && r.task === key && r.doneWhen).map((r) => r.doneWhen)} />}
      {picking && <TemplateDialog onPick={pickTemplate} onClose={() => setPicking(null)} />}
      {merging && <MergeDialog sources={g.mergeSources(merging.graph, merging)} current={merging.id && g.nodeOf(merging.graph, merging.id).sources} onPick={pickSources} onClose={() => setMerging(null)} />}
      {toMove && <MoveDialog name={g.labelOf(g.graphsAlong(board, toMove.path).at(-1), toMove.id)} boards={boardsFor(board, toMove.path, toMove.id)} onPick={moveTask} onClose={() => setToMove(null)} />}
      {notices.length > 0 && <NoticeDialog notices={notices} onSent={noticeSent} onClose={() => setSending(null)} onMessage={say} />}
      {settingsOpen && <SettingsDialog settings={settings} onChange={setSetting} onReset={() => resetSettings(setSetting)} onClose={() => setSettingsOpen(false)} />}
      {toNotify && g.nodeOf(toNotify, notifying.id) && <NotifyDialog graph={toNotify} id={notifying.id} onClose={() => setNotifying(null)} onMessage={say} />}
    </div>
  );
}
