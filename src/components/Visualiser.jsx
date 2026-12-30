import { CHARTS, flagName } from '../config.js';
import { placeOf } from '../lib/graph.js';
import { ORDER, chartOf, progressOf, scopeOf, scopesOf, tasksAt } from '../lib/progress.js';
import { FlagMark } from './Icons.jsx';
import PopMenu from './PopMenu.jsx';

const label = (part) => `${part.name}: ${part.count}`;
const shown = (parts) => parts.filter((p) => p.count);

function Stack({ parts, tall }) {
  return (
    <div className={`chart-stack${tall ? ' is-tall' : ''}`} role="img" aria-label={shown(parts).map(label).join(', ')}>
      {shown(parts).map((p) => <i key={p.id} className={`flag-${p.id}`} style={{ flexGrow: p.count }} title={label(p)} />)}
    </div>
  );
}

function Legend({ parts }) {
  return (
    <ul className="chart-legend">
      {shown(parts).map((p) => <li key={p.id}><i className={`dot flag-${p.id}`}><FlagMark status={p.id} /></i>{p.count} {p.name.toLowerCase()}</li>)}
    </ul>
  );
}

const Percent = ({ progress }) => <p className="chart-percent"><strong>{progress.percent}%</strong> {progress.done} of {progress.total} done</p>;

function Ring({ progress }) {
  const R = 40;
  const round = 2 * Math.PI * R;
  const parts = shown(progress.flags);
  const all = parts.reduce((sum, p) => sum + p.count, 0);
  const gap = parts.length > 1 ? 2.5 : 0;
  let start = 0;
  return (
    <div className="chart-ring">
      <svg viewBox="0 0 100 100" role="img" aria-label={`${progress.percent}% done. ${parts.map(label).join(', ')}`}>
        {parts.map((p) => {
          const length = (p.count / all) * round;
          const at = start;
          start += length;
          return (
            <circle key={p.id} className={`stroke-${p.id}`} cx="50" cy="50" r={R} strokeDasharray={`${Math.max(1, length - gap)} ${round}`} strokeDashoffset={-at} transform="rotate(-90 50 50)">
              <title>{label(p)}</title>
            </circle>
          );
        })}
        <text x="50" y="57">{progress.percent}%</text>
      </svg>
      <Legend parts={progress.flags} />
    </div>
  );
}

function StatusBars({ progress }) {
  const most = Math.max(...progress.flags.map((p) => p.count));
  return (
    <ul className="chart-rows">
      {shown(progress.flags).map((p) => (
        <li key={p.id}>
          <span><i className={`dot flag-${p.id}`}><FlagMark status={p.id} /></i>{p.name}</span>
          <div><i className={`flag-${p.id}`} style={{ width: `${(p.count / most) * 100}%` }} title={label(p)} /></div>
          <b>{p.count}</b>
        </li>
      ))}
    </ul>
  );
}

function DepartmentBars({ progress }) {
  return (
    <>
      <ul className="chart-rows is-departments">
        {progress.departments.map((d) => (
          <li key={d.id}>
            <span><i className="department-dot" style={{ background: d.color || '#8a8a8a' }} />{d.name}</span>
            <Stack parts={d.flags} />
            <b title={`${d.done} of ${d.tasks} done`}>{d.done}/{d.tasks}</b>
          </li>
        ))}
      </ul>
      <Legend parts={progress.flags} />
    </>
  );
}

function Tiles({ tasks, progress }) {
  const sorted = ORDER.flatMap(({ id }) => tasks.filter((t) => t.flag === id));
  return (
    <>
      <ul className="chart-tiles">
        {sorted.map((t) => (
          <li key={placeOf(t.graph, t.id)} className={`flag-${t.flag}`} title={`${t.name}: ${flagName(t.flag).toLowerCase()}`} aria-label={`${t.name}: ${flagName(t.flag).toLowerCase()}`}><FlagMark status={t.flag} /></li>
        ))}
      </ul>
      <Percent progress={progress} />
    </>
  );
}

const VIEWS = {
  ring: Ring,
  bar: ({ progress }) => <><Percent progress={progress} /><Stack parts={progress.flags} tall /><Legend parts={progress.flags} /></>,
  status: StatusBars,
  departments: DepartmentBars,
  tiles: Tiles,
  number: ({ progress }) => <p className="chart-number"><strong>{progress.percent}%</strong><span>{progress.done} of {progress.total} done</span></p>,
};

/** The chart on a card, for every node that shows one. */
export function Chart({ graph, node }) {
  const chart = chartOf(node);
  if (!chart) return null;
  const tasks = tasksAt(graph, node.id);
  if (!tasks.length) return <p className="node-text">{['chart', 'notify', 'combine', 'split', 'milestone'].includes(node.kind) ? 'Wire in a task to see how it is going.' : 'No tasks to show progress of yet.'}</p>;
  const View = VIEWS[chart.view];
  return <div className="chart"><View tasks={tasks} progress={progressOf(tasks)} /></div>;
}

export function ViewLabel({ view, onOpen }) {
  const { name } = CHARTS.find((c) => c.id === view);
  return <button className="label is-plain" aria-haspopup="menu" title="Change the chart" aria-label={`Chart: ${name}. Change.`} onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())}>{name}</button>;
}

/** A small drawing of a chart, for choosing one. */
const SKETCH = {
  ring: <><circle cx="12" cy="12" r="8" className="faint" /><path d="M12 4a8 8 0 1 1-8 8" /></>,
  bar: <><path d="M3 12h18" className="faint" /><path d="M3 12h11" /></>,
  status: <path d="M3 6h17M3 12h11M3 18h6" />,
  departments: <><path d="M3 6h18M3 12h18M3 18h18" className="faint" /><path d="M3 6h12M3 12h6M3 18h15" /></>,
  tiles: <><path d="M5 7h.01M12 7h.01M19 7h.01M5 16h.01" className="dots" /><path d="M12 16h.01M19 16h.01" className="dots faint" /></>,
  number: <text x="12" y="17">%</text>,
};

export const ChartChoices = ({ view, role = 'radio', onPick }) => CHARTS.map(({ id, name, hint }) => (
  <button key={id} role={role} aria-checked={view === id} className={view === id ? 'is-current is-picked' : ''} onClick={() => onPick(id)}>
    <svg className="sketch" viewBox="0 0 24 24" aria-hidden="true">{SKETCH[id]}</svg><span>{name}<small>{hint}</small></span>
  </button>
));

export const ChartMenu = ({ view, onPick, ...place }) => (
  <PopMenu {...place} label="Chart" className="trigger-menu"><ChartChoices view={view} role="menuitemradio" onPick={onPick} /></PopMenu>
);

function ChartOptions({ node, set }) {
  const scopes = scopesOf(node);
  return (
    <>
      <div className="field"><span>Chart</span>
        <div className="trigger-list" role="radiogroup" aria-label="Chart"><ChartChoices view={chartOf(node).view} onPick={(view) => set({ view })} /></div>
      </div>
      {scopes.length > 0 && (
        <div className="field"><span>Counts</span>
          <div className="segments is-two" role="group" aria-label="Counts">
            {scopes.map((s) => <button key={s.id} aria-pressed={scopeOf(node) === s.id} onClick={() => set({ scope: s.id })}>{s.name}</button>)}
          </div>
        </div>
      )}
    </>
  );
}

/** Turns a chart on the card of any other node on or off. `onChange` gets the new chart, or null. */
export function ChartSwitch({ node, onChange }) {
  const { chart } = node;
  return (
    <div className="chart-switch">
      <button className="switch" role="switch" aria-checked={Boolean(chart)} onClick={() => onChange(chart ? null : { view: 'bar', scope: 'inside' })}>
        <span>Show visualiser</span><i aria-hidden="true" />
      </button>
      {chart && <ChartOptions node={node} set={(patch) => onChange({ ...chart, ...patch })} />}
    </div>
  );
}

/** The options of a visualiser, and the tasks behind the chart. */
export function VisualiserFields({ graph, node, set, onGo }) {
  const tasks = tasksAt(graph, node.id);
  return (
    <>
      <ChartOptions node={node} set={set} />
      <h3>{tasks.length ? `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}` : 'No tasks yet'}</h3>
      <ul className="counted">
        {ORDER.flatMap(({ id }) => tasks.filter((t) => t.flag === id)).map((t) => (
          <li key={placeOf(t.graph, t.id)}><button onClick={() => onGo(t)}><i className={`dot flag-${t.flag}`} title={flagName(t.flag)}><FlagMark status={t.flag} /></i>{t.name}</button></li>
        ))}
      </ul>
    </>
  );
}
