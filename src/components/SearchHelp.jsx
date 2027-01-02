import { FLAGS } from '../config.js';
import { departments } from '../lib/departments.js';

// Each example can be pressed to try it.
const PARTS = [
  ['Text and patterns', [
    ['jump', 'Text anywhere in a name, department, owner, key or description'],
    ['"final sheet"', 'Words that belong together'],
    ['final*', 'Names that start with “final”. The * is any text'],
    ['*sheet', 'Names that end with “sheet”'],
    ['?ace', 'The ? is exactly one character'],
  ]],
  ['Where it is', [
    ['depth:1', 'Only tasks on the main board'],
    ['depth:2-3', 'From two to three levels deep'],
    ['depth:3+', 'Three levels or deeper. Also depth:<3'],
    ['in:*attack', 'Everything inside a task, however deep'],
    ['*attack/*', 'Directly inside a task, as a path from the main board'],
    ['*attack/**', 'The same, at any depth'],
    ['**/final*', 'Names that start with “final”, anywhere'],
  ]],
  ['What it is', [
    ['dept:audio', `Department: ${departments().map((d) => d.name).join(', ')}`],
    ['status:blocked', `Status: ${FLAGS.map((f) => f.name).join(', ')}`],
    ['priority:urgent,high', 'Priority: urgent, high, normal or low'],
    ['due:late', 'Will not make its due date, or is past it'],
    ['due:week', 'Due within a week. Also due:none and due:<2027-03-01'],
    ['owner:anna', 'Owner. Use owner:none for tasks without one'],
    ['payload:quest', 'Adds to a payload with that name or key, or gets it'],
    ['by:agent', 'For AI agents. Also by:person, or the name of an agent'],
    ['jira:none', 'Jira issue, such as jira:GAME-12, or none'],
    ['has:subtasks', 'Also has:owner, has:jira, has:estimate, has:due, has:spent, has:comments, has:payload, has:department and has:description'],
    ['name:jump', 'Only in the name. Also key: and desc:'],
  ]],
  ['Putting it together', [
    ['dept:audio,vfx', 'A comma means one or the other'],
    ['depth:2 dept:code', 'A space means both'],
    ['depth:1 -status:done', 'A minus means not'],
    ['dept:"game design"', 'Quotes for a value with a space'],
  ]],
];

const CONCEPTS = [
  ['Text and patterns', [
    ['tower', 'Text anywhere in a name, description, text or department'],
    ['"low sun"', 'Words that belong together'],
    ['night*', 'Names that start with “night”. The * is any text'],
    ['?ight', 'The ? is exactly one character'],
  ]],
  ['Where it is', [
    ['depth:1', 'Only on the main board'],
    ['depth:2+', 'In lists of items and inside collages'],
    ['in:moods', 'Everything in a collage or list, however deep'],
  ]],
  ['What it is', [
    ['dept:concept', `Department: ${departments().map((d) => d.name).join(', ')}`],
    ['status:review', `Status: ${FLAGS.map((f) => f.name).join(', ')}`],
    ['has:comments', 'Something was said about it. Also has:description, has:department and has:items'],
    ['desc:river', 'Only in the description or text. Also name:'],
  ]],
  ['Putting it together', [
    ['dept:concept,vfx', 'A comma means one or the other'],
    ['depth:2 status:done', 'A space means both'],
    ['depth:1 -status:done', 'A minus means not'],
  ]],
];

/** Explains what can be typed in the search bar. The rules themselves are in lib/search.js. */
export default function SearchHelp({ one, onTry }) {
  return (
    <div className="search-results search-help" role="region" aria-label="How to search">
      <p>Press an example to try it. Matching {one}s stay bright on the board while the rest fades. Press outside the list to see it, and the cross to stop.</p>
      {(one === 'concept' ? CONCEPTS : PARTS).map(([title, examples]) => (
        <section key={title}>
          <h3>{title}</h3>
          <ul>
            {examples.map(([example, meaning]) => (
              <li key={example}><button type="button" title="Try it" onClick={() => onTry(example)}><code>{example}</code><span>{meaning}</span></button></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
