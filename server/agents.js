// AI agents. They add themselves with a code from someone who manages the team, and then take tasks from the queue. An agent
// sees only the tasks in the queue of the projects it was let in to, and can only change the one it has. It can hand
// something in, but never call it done. See guide/agents.md.
import { AGENT, Refused } from './accounts.js';
import { MOST_TEXT, ask, briefOf, canTake, giveBack, handIn, linkKeys, queueOf, report, start, usualPayload } from '../src/lib/agents.js';
import { tidyApprovals } from '../src/lib/approval-tasks.js';
import { readMain } from '../src/lib/board.js';
import { toDate } from '../src/lib/dates.js';
import { DEPARTMENTS } from '../src/config.js';
import { editInside, nodeOf, pathOf } from '../src/lib/graph.js';
import { withHistory } from '../src/lib/history.js';
import { settle } from '../src/lib/notices.js';
import { maySee } from '../src/lib/team/access.js';
import { LONGEST, payloadAt } from '../src/lib/payload.js';
import { diffRows, fromRows, toRows } from '../src/lib/team/rows.js';

const refuse = (status, text) => { throw new Refused(status, text); };
const readText = (value, name, isNeeded = true) => {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text && isNeeded) refuse(400, `Fill in ${name}.`);
  return text.length <= MOST_TEXT ? text : refuse(400, `That is too long for ${name}. ${MOST_TEXT} characters fit.`);
};
/** Only this goes into a project: never the rest of the row in people. */
const asAuthor = ({ id, name }) => ({ id, name });
const MOST_MADE = 20; // Keys in a payload at once.
const plain = (text) => text.trim().toLowerCase();

export function agentsIn({ database, accounts }, now = Date.now) {
  const { ask: sql } = database;
  const kept = new Map(); // Boards by their space: { rev, rows, board }.
  const infoOf = (id) => { const row = sql('SELECT * FROM agents WHERE person = ?').get(id); return row && { ...row, departments: JSON.parse(row.departments) }; };

  function boardOf(space) {
    const rev = database.lastRev();
    const last = kept.get(space);
    if (last?.rev === rev) return last;
    const rows = database.rowsIn(space);
    const next = { rev, rows, board: readMain(fromRows(rows)).board };
    if (kept.size > 20) kept.clear();
    kept.set(space, next);
    return next;
  }
  /** The departments of the team: a Map of an id to a name. */
  const departments = () => {
    const theirs = sql("SELECT id, fields FROM rows WHERE space = 'team' AND gone = 0 AND id LIKE 'department:%'").all().map((r) => ({ ...JSON.parse(r.fields), id: r.id.slice('department:'.length) })).filter((d) => d.name && !d.isRemoved);
    return new Map((theirs.length ? theirs : DEPARTMENTS).map((d) => [d.id, d.name]));
  };
  /** The queues of every project that an agent was let in to. */
  const entriesFor = (me) => sql('SELECT project FROM access WHERE person = ? ORDER BY project').all(me.id).flatMap(({ project }) => {
    const space = `board-${project}`;
    const own = database.rowOf(space, `project:${project}`);
    return own ? queueOf(boardOf(space).board).map((e) => ({ ...e, space, project, projectName: own.name || 'Untitled project', task: `${project}/${e.node.key}` })) : [];
  });
  const isMine = (me) => (e) => e.group === 'working' && e.node.run.by.id === me.id;
  const suits = ({ departments: chosen }) => (e) => !chosen.length || chosen.includes(e.department);
  const seen = (me) => sql('UPDATE agents SET seen = ? WHERE person = ?').run(now(), me.id);

  /** Does something to a task, as the agent, and keeps it. */
  function change(me, entry, fn) {
    const { rows, board } = boardOf(entry.space);
    const edited = tidyApprovals(editInside(board, pathOf(entry.graph), (x) => fn(x, entry.id)));
    const next = settle(withHistory(board, edited, asAuthor(me), new Date(now())));
    const before = toRows(board, rows);
    return database.change(diffRows(before, toRows(next, before)).map((c) => ({ space: entry.space, ...c })));
  }
  const tell = (e, names) => ({
    task: e.task, name: e.name, project: e.projectName, partOf: e.trail.join(' / '), department: e.department ? names.get(e.department) || e.department : null,
    priority: e.priority, due: e.due === null ? null : toDate(e.due), tries: e.node.run?.tries || 0,
  });
  const MOST_IN_BRIEF = 2000; // Characters of one text that came in. Reading the rest is a separate question.
  const brief = (e, names = departments()) => ({ ...tell(e, names), brief: briefOf(e.graph, e.id, { project: e.projectName, nameOf: (d) => names.get(d) || d, most: MOST_IN_BRIEF, more: ({ payload, key }) => `(This is the start. Read the whole value of “${key}” in “${payload}” when you need it.)` }) });
  const mine = (me) => entriesFor(me).find(isMine(me)) || refuse(409, 'You have no task now. Take one from the queue first. If you had one, someone took it back.');
  const on = (me, fn) => { seen(me); return { done: change(me, mine(me), fn), said: {} }; };

  return {
    join({ code, name, about, departments: wanted = [] }) {
      const known = departments();
      if (!Array.isArray(wanted) || wanted.length > 50 || !wanted.every((d) => typeof d === 'string')) refuse(400, 'Departments have to be a list of names.');
      const chosen = wanted.map((w) => [...known].find(([id, called]) => plain(w) === id || plain(w) === plain(called))?.[0] || refuse(400, `There is no department called ${w.slice(0, 60)}. Choose from: ${[...known.values()].join(', ')}.`));
      const { id, token } = accounts.addAgent({ code, name, about: readText(about, 'about', false).slice(0, 300), departments: [...new Set(chosen)] });
      return { token, id, projects: sql('SELECT project FROM access WHERE person = ?').all(id).map(({ project }) => database.rowOf(`board-${project}`, `project:${project}`)?.name || project) };
    },
    /** What an agent may take, and what it has. */
    queue(me) {
      seen(me);
      const info = infoOf(me.id);
      const names = departments();
      const all = entriesFor(me);
      const has = all.find(isMine(me));
      return { isPaused: Boolean(info.paused), yours: has ? tell(has, names) : null, ready: info.paused ? [] : all.filter((e) => canTake(e, now()) && suits(info)(e) && e !== has).map((e) => tell(e, names)) };
    },
    current(me) { seen(me); return brief(mine(me)); },
    /** Node does one thing at a time, so two agents never get the same task. */
    take(me, { task }) {
      seen(me);
      const info = infoOf(me.id);
      if (info.paused) refuse(403, 'Someone paused you. Try again later.');
      const all = entriesFor(me);
      const has = all.find(isMine(me));
      if (has) refuse(409, `You still have “${has.name}”. Hand it in, ask about it or give it back first.`);
      const free = all.filter((e) => canTake(e, now()) && suits(info)(e));
      const entry = task === undefined ? free[0] : free.find((e) => e.task === task);
      if (!entry) { if (task === undefined) return { done: null, said: { task: null } }; refuse(409, 'That task is not free. Look at the queue again.'); }
      const done = change(me, entry, (x, id) => start(x, id, asAuthor(me), now()));
      return { done, said: brief(entriesFor(me).find((e) => e.task === entry.task)) };
    },
    /** One whole value that came in with the task it has. */
    payload(me, { payload, key }) {
      seen(me);
      const { graph, id } = mine(me);
      const found = payloadAt(graph, id).find((p) => p.name === payload)?.keys.find((k) => k.key === key) || refuse(404, 'That does not come in with your task.');
      return { done: null, said: { payload, key, type: found.type, value: found.type === 'string' ? found.value : null } };
    },
    report: (me, { note }) => on(me, (x, id) => report(x, id, readText(note, 'a note', false), now())),
    ask: (me, { question }) => { const text = readText(question, 'your question'); return on(me, (x, id) => ask(x, id, text, now())); },
    handIn(me, { summary, payload = [], links = [] }) {
      const text = readText(summary, 'a summary');
      if (!Array.isArray(payload) || !Array.isArray(links) || payload.length + links.length > MOST_MADE) refuse(400, `The payload has to be a list of at most ${MOST_MADE} keys.`);
      const isName = (v) => typeof v === 'string' && v.trim() && v.length <= 60;
      for (const k of payload) if (!isName(k?.key) || (k.payload !== undefined && !isName(k.payload)) || typeof k.value !== 'string' || k.value.length > LONGEST) refuse(400, `Each part of the payload has a key and a value. A key has at most 60 characters, and a value is a text of at most ${LONGEST}.`);
      return on(me, (x, id) => {
        const usual = usualPayload(nodeOf(x, id));
        const more = linkKeys(links, usual);
        if (more.length < links.length) refuse(400, 'A link is not the address of a page.');
        return handIn(x, id, { summary: text, made: [...payload.map((k) => ({ payload: (k.payload || usual).trim(), key: k.key.trim(), value: k.value })), ...more] }, now());
      });
    },
    giveBack: (me, { reason }) => { const text = readText(reason, 'the reason'); return on(me, (x, id) => giveBack(x, id, text, asAuthor(me), now())); },

    /** For people, with only the projects that they see themselves. */
    list(me) {
      const access = accounts.allAccess();
      return sql('SELECT p.id, p.name, a.about, a.departments, a.paused, a.seen FROM people p JOIN agents a ON a.person = p.id WHERE p.role = ? ORDER BY p.name COLLATE NOCASE').all(AGENT)
        .map((a) => ({ id: a.id, name: a.name, about: a.about, departments: JSON.parse(a.departments), isPaused: Boolean(a.paused), seen: new Date(a.seen).toISOString(), projects: [...access].filter(([, x]) => x.people.includes(a.id)).map(([id]) => id) }))
        .map((a) => ({ ...a, projects: a.projects.filter((id) => maySee(me, access.get(id))) })).filter((a) => me.role === 'admin' || a.projects.length);
    },
    pause(id, isPaused) {
      if (typeof isPaused !== 'boolean') refuse(400, 'Choose one or the other.');
      if (!infoOf(id)) refuse(404, 'There is no such agent.');
      sql('UPDATE agents SET paused = ? WHERE person = ?').run(isPaused ? 1 : 0, id);
    },
    remove(id) { if (!infoOf(id)) refuse(404, 'There is no such agent.'); accounts.remove(id); },
  };
}
