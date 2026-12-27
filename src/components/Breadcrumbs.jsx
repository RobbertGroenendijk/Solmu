import { Icon } from './Icons.jsx';

/** Where you are when inside a task: every network on the way there, the open one last. */
export default function Breadcrumbs({ titles, onGo }) {
  if (titles.length < 2) return null;
  return (
    <nav className="crumbs" aria-label="Open network">
      <button className="icon-button" title="Up one level (U)" aria-label="Up one level" onClick={() => onGo(titles.length - 2)}><Icon name="out" /></button>
      <ol>
        {titles.map((title, i) => (
          <li key={i}>
            {i < titles.length - 1
              ? <button onClick={() => onGo(i)}>{title || 'Untitled'}</button>
              : <span aria-current="page">{title || 'Untitled'}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
