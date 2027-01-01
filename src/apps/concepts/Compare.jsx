import { useEffect, useRef, useState } from 'react';
import { Choice } from '../../components/Fields.jsx';
import { Icon } from '../../components/Icons.jsx';
import { addressOf } from './store.js';

function Shown({ src, name, style }) {
  const [address, setAddress] = useState(null);
  useEffect(() => { let isGone = false; addressOf(src).then((a) => { if (!isGone) setAddress(a); }); return () => { isGone = true; }; }, [src]);
  return address ? <img src={address} alt={name} style={style} draggable={false} /> : null;
}

/** Two pictures next to each other, or over each other with a line between them that you can move. pictures are [{ src, name }]. */
export default function Compare({ pictures, first, onClose }) {
  const dialog = useRef(null);
  const [pair, setPair] = useState(first);
  const [way, setWay] = useState('side');
  const [at, setAt] = useState(50);
  useEffect(() => { dialog.current.showModal(); }, []);
  const [a, b] = pair.map((src) => pictures.find((p) => p.src === src) || pictures[0]);
  const pick = (k) => (
    <select aria-label={k ? 'Right' : 'Left'} value={pair[k]} onChange={(e) => setPair(pair.map((src, i) => (i === k ? e.target.value : src)))}>
      {pictures.map((p) => <option key={p.src} value={p.src}>{p.name}</option>)}
    </select>
  );
  return (
    <dialog ref={dialog} className="dialog compare-dialog" aria-labelledby="compare-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className="dialog-head"><h2 id="compare-title">Compare</h2><button className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button></div>
        <div className="compare-top">{pick(0)}<Choice name="View" columns={2} options={[['side', 'Side by side'], ['over', 'Slider']]} value={way} onChange={setWay} />{pick(1)}</div>
        {way === 'side' ? <div className="compare-side"><Shown {...a} /><Shown {...b} /></div> : (
          <div className="compare-over" style={{ '--at': `${at}%` }}>
            <Shown {...b} /><Shown {...a} style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} /><i />
            <input type="range" min="0" max="100" value={at} aria-label="How much of the left one shows" onChange={(e) => setAt(Number(e.target.value))} />
          </div>
        )}
      </div>
    </dialog>
  );
}
