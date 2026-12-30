import { useState, useTransition } from 'react';

/**
 * A text field for something on a board. What you type shows right away. Everything that follows from it, such as the cards and
 * the bars, is worked out behind it and doesn't hold up the next letter. Give it a key when it can go to something else.
 */
export default function Typed({ as: Field = 'input', value, onType, ...rest }) {
  const [text, setText] = useState('');
  const [isBehind, startTransition] = useTransition();
  return <Field {...rest} value={isBehind ? text : value} onChange={(e) => { const said = e.target.value; setText(said); startTransition(() => onType(said)); }} />;
}
