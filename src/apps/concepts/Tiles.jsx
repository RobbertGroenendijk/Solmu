import { FlagMark } from '../../components/Icons.jsx';
import { flagName } from '../../config.js';
import { arrange } from './collage.js';
import { lettersOn } from './items.js';
import { Live, Mark, Picture, PictureHead, PictureNumber, Port, Row } from './pieces.jsx';

/**
 * One picture of another node, with what is marked on it there. area is where it is in the numbers of that node, so everything that is
 * marked on it can be drawn as it is, and w and h are how large it is here.
 */
function Tile({ tile, x, y, w, h, z, focused, chosen, live, pen }) {
  const { picture: { owner, pic, src, name, n }, area, marks, rows } = tile;
  const rowOf = (m) => rows.find((r) => r.part.id === m.of);
  const f = w / area.w;
  return (
    <div className="concept-tile" data-picture={owner} data-tile={pic || ''} data-draw="tile" data-src={src} data-owner={owner} data-pic={pic || undefined} style={{ left: x, top: y, width: w, height: h, zIndex: z }}>
      <Picture item={{ src, name, kind: 'image' }} />
      <svg className="concept-marks" viewBox={`${area.x} ${area.y} ${area.w} ${area.h}`} aria-hidden="true">
        {marks.map((m) => rowOf(m) && <Mark key={m.id} item={m} part={rowOf(m).part} isDim={Boolean(focused) && m.of !== focused} />)}
        {live && <Live live={live} pen={pen} />}
      </svg>
      {marks.map((m) => { const r = rowOf(m); return r && <b key={m.id} className={`part-number${focused && m.of !== focused ? ' is-dim' : ''}`} data-draw="badge" style={{ left: (m.x - area.x) * f, top: (m.y - area.y) * f, background: r.part.color, color: lettersOn(r.part.color) }}>{r.number}</b>; })}
      {marks.map((m) => m.id === chosen && <div key={m.id} className="concept-chosen" style={{ left: (m.x - area.x) * f, top: (m.y - area.y) * f, width: m.w * f, height: m.h * f }} />)}
      <PictureNumber on={owner} pic={pic} n={n} name={name} />
    </div>
  );
}

/**
 * What a collage combine or split node shows. view: { tiles: [{ picture, area, marks, rows, flag }], order }, where rows are the items of
 * a picture as { part, number, flag, dot, department }. The first has all pictures arranged with one list, and the other each of them
 * with a list and a pin of its own.
 */
export default function Tiles({ item, view, focused, chosen, live, pen, onFlag, onDraw }) {
  const { tiles } = view;
  if (!tiles.length) return <p className="node-text">{item.kind === 'gather' ? 'Wire images, collages or images from a collage split node into this node.' : 'Wire a collage into this node.'}</p>;
  const liveOn = (t) => (live && live.on === t.picture.owner && (live.pic || null) === t.picture.pic ? live : null);
  const more = (t) => ({ tile: t, focused, chosen, live: liveOn(t), pen });
  const rowsOf = (t) => t.rows.map((r) => <Row key={r.part.id} part={r.part} n={r.number} flag={r.flag} dot={r.dot} department={r.department} isFocused={focused === r.part.id} isSelected={chosen === r.part.id || t.marks.some((m) => m.id === chosen && m.of === r.part.id)} isDim={Boolean(focused) && focused !== r.part.id} isElsewhere onFlag={onFlag} onDraw={(id) => onDraw(id, item.id)} />);
  if (item.kind === 'spread') {
    return tiles.map((t) => {
      const h = (item.w * t.picture.h) / t.picture.w;
      return (
        <div key={t.picture.id} className="concept-body tile">
          <div className="concept-picture" style={{ width: item.w, height: h }}><Tile {...more(t)} x={0} y={0} w={item.w} h={h} /></div>
          <div className="concept-side">
            <ol className="concept-list"><PictureHead on={t.picture.owner} pic={t.picture.pic} n={t.picture.n} name={t.picture.name} />{rowsOf(t)}</ol>
            {t.rows.length > 0 && <p className="tile-state"><i className={`dot flag-${t.flag}`}><FlagMark status={t.flag} /></i>{flagName(t.flag)}</p>}
          </div>
          <Port id={`${item.id}/${t.picture.id}`} />
        </div>
      );
    });
  }
  const { rects, h } = arrange(view.collage);
  const [top] = item.layout === 'pile' ? tiles.filter((t) => t.rows.some((r) => r.part.id === focused) || liveOn(t)).concat(tiles[0]) : [];
  const shown = tiles.map((t, i) => <Tile key={t.picture.id} {...more(t)} x={rects[i].x} y={rects[i].y} w={rects[i].w} h={rects[i].h} z={top && (t === top ? tiles.length : tiles.length - 1 - i)} />);
  const listed = [...tiles].sort((a, b) => a.picture.n - b.picture.n).filter((t) => t.rows.length);
  return (
    <div className="concept-body">
      <div className="concept-picture is-collage" style={{ width: item.w, height: h }}><div className="collage-pictures">{shown}</div></div>
      <div className="concept-side">
        {listed.length > 0 && <ol className="concept-list">{listed.flatMap((t) => [<PictureHead key={t.picture.id} on={t.picture.owner} pic={t.picture.pic} n={t.picture.n} name={t.picture.name} />, ...rowsOf(t)])}</ol>}
        {!listed.length && <p className="node-text">Press the number of an image to add an item for it.</p>}
      </div>
    </div>
  );
}
