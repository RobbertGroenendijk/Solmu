// What is on palette, link and video nodes.
import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import { siteOf, titleOf } from './cards.js';
import { lettersOn, playerOf } from './items.js';
import { addressOf } from './store.js';

/** The colours of a palette. Pressing one copies it. */
export const PaletteBody = ({ item, onCopy }) => (item.colors.length ? (
  <div className="palette">
    {item.colors.map(({ color, name }, k) => <button key={k} type="button" className="swatch-tile" data-draw="tint" style={{ background: color, color: lettersOn(color) }} title={`${name ? `${name}, ` : ''}${color}. Press to copy it`} onClick={() => onCopy(color)}><span data-draw="text">{name || color}</span>{name && <small data-draw="text">{color}</small>}</button>)}
  </div>
) : <p className="node-text">No colours yet. Add them in Parameters, or wire an image into this node.</p>);

/** A website opens in a tab of its own. A video on YouTube or Vimeo can also be played here, and only then does that site hear of it. */
export function LinkBody({ item }) {
  const [playing, setPlaying] = useState('');
  const player = playerOf(item.url);
  if (!item.url) return <p className="node-text">No address yet. Type or paste it in Parameters.</p>;
  return (
    <>
      {playing && playing === player && <iframe className="player" src={player} title={titleOf(item)} allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}
      <div className="site-row">
        <a className="link-open" href={item.url} target="_blank" rel="noopener noreferrer" draggable={false} title={item.url}><Icon name="open" /><span data-draw="text">{siteOf(item.url)}</span></a>
        {player && <button type="button" className="link-open" onClick={() => setPlaying(playing === player ? '' : player)}><Icon name={playing === player ? 'close' : 'video'} /><span>{playing === player ? 'Close' : 'Play here'}</span></button>}
      </div>
    </>
  );
}

export function VideoBody({ item }) {
  const [address, setAddress] = useState(undefined);
  useEffect(() => { let isGone = false; addressOf(item.src).then((a) => { if (!isGone) setAddress(a); }); return () => { isGone = true; }; }, [item.src]);
  return (
    <div className="video" data-draw="video" style={{ height: item.h }}>
      {/* The time makes a phone show the first picture of it. */}
      {address === null ? <div className="concept-missing">This video is not in this browser</div> : address && <video src={`${address}#t=0.01`} controls playsInline preload="metadata" aria-label={titleOf(item)} />}
    </div>
  );
}
