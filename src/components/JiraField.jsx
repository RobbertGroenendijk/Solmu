import { useState } from 'react';
import { issueKey, readIssue, siteOf } from '../lib/jira.js';
import { Icon } from './Icons.jsx';

export default function JiraField({ graph, task, onChange }) {
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState(false);
  const site = siteOf(graph);

  const link = (value) => {
    if (!value.trim()) { setWrong(false); return; }
    const issue = readIssue(value, site);
    setWrong(!issue);
    if (issue) { onChange(issue); setText(''); }
  };

  if (task.jira) {
    return (
      <div className="jira">
        <a href={task.jira} target="_blank" rel="noreferrer">{issueKey(task.jira)}</a>
        <span>in Jira</span>
        <button className="icon-button" aria-label={`Unlink ${issueKey(task.jira)}`} onClick={() => onChange(null)}><Icon name="close" /></button>
      </div>
    );
  }
  return (
    <div className="jira-add">
      <input id={`jira-${task.id}`} value={text} aria-label="Jira issue" aria-invalid={wrong}
        placeholder={site ? 'Jira link or key' : 'Paste a Jira link'}
        onChange={(e) => { setText(e.target.value); setWrong(false); }}
        onPaste={(e) => {
          const pasted = e.clipboardData.getData('text');
          if (!text && readIssue(pasted, site)) { e.preventDefault(); link(pasted); }
        }}
        onKeyDown={(e) => { if (e.key === 'Enter') link(text); }} onBlur={() => link(text)} />
      {wrong && <p className="waiting" role="alert">{site ? 'Use a link to a Jira issue, or its key, such as KEY-123.' : 'Use the full link to a Jira issue, ending in its key, such as KEY-123.'}</p>}
    </div>
  );
}
