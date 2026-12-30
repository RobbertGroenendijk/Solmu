import { useEffect, useRef, useState } from 'react';
import { hasSubTasks, leafTasks, boardOf } from '../lib/graph.js';
import { loadTemplates, saveTemplates } from '../lib/templates.js';
import { Icon } from './Icons.jsx';

const sizeOf = (task) => (hasSubTasks(task) ? leafTasks(boardOf({ nodes: [task], wires: [], id: 'template' }, task.id)).length : 0);

/** Picks a template to add, and is where you rename and delete them. */
export default function TemplateDialog({ onPick, onClose }) {
  const dialog = useRef(null);
  const [list, setList] = useState(loadTemplates);
  const [asking, setAsking] = useState(null);
  const change = (next) => { saveTemplates(next); setList(next); };
  useEffect(() => { dialog.current.showModal(); dialog.current.focus(); }, []);
  return (
    <dialog ref={dialog} className="dialog template-dialog" tabIndex={-1} aria-labelledby="template-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className="dialog-head">
          <h2 id="template-title">Templates</h2>
          <button className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        {!list.length && <p className="hint">There are none yet. Select a task and press <b>Save as template</b> at the bottom of Parameters. It keeps everything inside the task, so you can add it again as new.</p>}
        <ul className="templates">
          {list.map((t) => {
            const size = sizeOf(t.task);
            return (
              <li key={t.id}>
                <div>
                  <input aria-label="Name of the template" value={t.name} onChange={(e) => change(list.map((o) => (o.id === t.id ? { ...o, name: e.target.value } : o)))} />
                  <small>{size ? `${size} ${size === 1 ? 'sub-task' : 'sub-tasks'}` : 'One task'}</small>
                </div>
                {asking === t.id ? (
                  <>
                    <button className="button is-danger" onClick={() => { change(list.filter((o) => o.id !== t.id)); setAsking(null); }}>Delete</button>
                    <button className="button is-quiet" onClick={() => setAsking(null)}>Keep</button>
                  </>
                ) : (
                  <>
                    <button className="button is-main" onClick={() => onPick(t)}>Add</button>
                    <button className="icon-button" title="Delete" aria-label={`Delete the template ${t.name}`} onClick={() => setAsking(t.id)}><Icon name="trash" /></button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {list.length > 0 && <p className="hint">All projects share them. Tasks you added from one stay as they are when you change or delete it.</p>}
      </div>
    </dialog>
  );
}
