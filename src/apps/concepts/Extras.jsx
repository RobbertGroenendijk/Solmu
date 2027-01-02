// What is on palette, link and video nodes.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import { siteOf, titleOf } from './cards.js';
import { lettersOn, playerOf, sayTime } from './items.js';
import { addressOf } from './store.js';

/** The moment that a video is at, in seconds. */
export const momentOf = (video) => Math.round((video?.currentTime || 0) * 10) / 10;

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

/**
 * A video with its list. Items are linked to moments: they are on a strip below the video, and pressing one goes there. rowOf gives the
 * row of an item with more about it, onMoment links an item to a moment, and children goes below the list.
 */
export function VideoBody({ item, parts, partNumbers, rowOf, onMoment, children }) {
  const [address, setAddress] = useState(undefined);
  const [now, setNow] = useState(0);
  const [long, setLong] = useState(0);
  const video = useRef(null);
  useEffect(() => { let isGone = false; addressOf(item.src).then((a) => { if (!isGone) setAddress(a); }); return () => { isGone = true; }; }, [item.src]);
  const go = (time) => { const el = video.current; if (!el) return; const at = Math.min(time, Math.max(0, (el.duration || Infinity) - 0.05)); el.currentTime = at; setNow(at); };
  const onTime = (part) => { if (part.time === undefined) onMoment(part.id, momentOf(video.current)); else go(part.time); };
  const timed = parts.filter((p) => p.time !== undefined);
  const current = now > 0.05 ? timed.findLast((p) => p.time <= now + 0.05) : null;
  const look = (e) => setNow(e.currentTarget.currentTime);
  return (
    <div className="concept-body">
      <div className="concept-picture is-video" style={{ width: item.w }}>
        <div className="video" data-draw="video" style={{ height: item.h }}>
          {/* The time makes a phone show the first picture of it. */}
          {address === null ? <div className="concept-missing">This video is not in this browser</div> : address && <video ref={video} src={`${address}#t=0.01`} controls playsInline preload="metadata" aria-label={titleOf(item)} onLoadedMetadata={(e) => setLong(e.currentTarget.duration)} onTimeUpdate={look} onSeeked={look} />}
        </div>
        {timed.length > 0 && (
          <div className="time-strip" data-draw="tint">
            {long > 0 && <><i style={{ left: `${(now / long) * 100}%` }} />{timed.map((p) => <button key={p.id} type="button" className={`number-badge${p === current ? ' is-now' : ''}`} data-draw="badge" style={{ left: `${Math.min(1, p.time / long) * 100}%`, background: p.color, color: lettersOn(p.color) }} title={`${titleOf(p)}, ${sayTime(p.time)}`} onClick={() => go(p.time)}>{partNumbers[parts.indexOf(p)]}</button>)}</>}
          </div>
        )}
      </div>
      <div className="concept-side">
        {parts.length > 0 && <ol className="concept-list" onClick={(e) => { const id = e.target.closest('[data-number]')?.dataset.number; const part = id && timed.find((p) => p.id === id); if (part) go(part.time); }}>{parts.map((p, i) => rowOf(p, i, { onTime, isNow: p === current }))}</ol>}
        {children}
      </div>
    </div>
  );
}
