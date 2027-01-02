import { arrange } from './collage.js';
import { badgeAt, lettersOn } from './items.js';
import { Live, Mark, Picture, PictureHead, PictureNumber, Port, Remark, Row } from './pieces.jsx';

/** One picture of an image node somewhere else, with what is marked on it there. Everything is drawn in the numbers of that node. w and h are how large it is here. */
function Tile({ tile, x, y, w, h, z, focused, chosen, live, pen, isOff }) {
  const { picture: { owner, src, name, n }, marks, remarks, rows } = tile;
  const rowOf = (m) => rows.find((r) => r.part.id === m.of);
  const f = w / owner.w;
  return (
    <div className={`concept-tile${isOff ? ' is-off' : ''}`} data-picture={owner.id} data-tile data-draw="tile" data-src={src} data-owner={owner.id} style={{ left: x, top: y, width: w, height: h, zIndex: z }}>
      <Picture item={{ src, name, kind: 'image' }} />
      <svg className="concept-marks" viewBox={`${owner.x} ${owner.y} ${owner.w} ${owner.h}`} aria-hidden="true">
        {marks.map((m) => rowOf(m) && <Mark key={m.id} item={m} part={rowOf(m).part} isDim={Boolean(focused) && m.of !== focused} />)}
        {live && <Live live={live} pen={pen} />}
      </svg>
      {marks.map((m) => { const r = rowOf(m); return r && <b key={m.id} className={`part-number${focused && m.of !== focused ? ' is-dim' : ''}`} data-draw="badge" style={{ left: (badgeAt(m)[0] - owner.x) * f, top: (badgeAt(m)[1] - owner.y) * f, background: r.part.color, color: lettersOn(r.part.color) }}>{r.number}</b>; })}
      {marks.map((m) => m.id === chosen && <div key={m.id} className="concept-chosen" style={{ left: (m.x - owner.x) * f, top: (m.y - owner.y) * f, width: m.w * f, height: m.h * f }} />)}
      {remarks.map((m) => <Remark key={m.id} item={m} x={(m.x - owner.x) * f} y={(m.y - owner.y) * f} isChosen={chosen === m.id} isDim={Boolean(focused)} />)}
      <PictureNumber on={owner.id} n={n} name={name} />
    </div>
  );
}

/**
 * What a collage, collage combine or collage split node shows. view: { tiles: [{ picture, marks, rows, flag }], collage }, where rows are the
 * items of a picture as { part, number, flag, dot, department }. The last of these nodes shows each picture with a list and a pin of its
 * own. The others have them arranged with one list, in which everything in a collage has a pin. children goes below that list.
 * drawingOn is the id of the image that you draw on, if any.
 */
export default function Tiles({ item, view, focused, chosen, live, pen, drawingOn, onFlag, onDraw, children }) {
  const { tiles } = view;
  const isCollage = item.kind === 'collage';
  if (!tiles.length && !isCollage) return <p className="node-text">{item.kind === 'gather' ? 'Wire images, collages or images from a collage into this node.' : 'Wire a collage into this node.'}</p>;
  const isHere = tiles.some((t) => t.picture.id === drawingOn);
  const more = (t) => ({ tile: t, focused, chosen, live: live && live.on === t.picture.id ? live : null, pen, isOff: isHere && t.picture.id !== drawingOn });
  const pinFor = (id) => (isCollage ? `${item.id}/${id}` : null);
  const listOf = (t) => [
    <PictureHead key={t.picture.id} image={t.picture.owner} n={t.picture.n} name={t.picture.name} flag={t.flag} pin={pinFor(t.picture.id)} isSelected={chosen === t.picture.id} isDim={Boolean(focused) && !t.rows.some((r) => r.part.id === focused)} onFlag={onFlag} />,
    ...t.rows.map((r) => <Row key={r.part.id} part={r.part} n={r.number} flag={r.flag} dot={r.dot} department={r.department} isFocused={focused === r.part.id} isSelected={chosen === r.part.id || t.marks.some((m) => m.id === chosen && m.of === r.part.id)} isDim={(Boolean(focused) && focused !== r.part.id) || r.isMissed} isWithin pin={pinFor(r.part.id)} onFlag={onFlag} onDraw={(id) => onDraw(id, item.id)} />),
  ];
  if (item.kind === 'spread') {
    return tiles.map((t) => {
      const h = (item.w * t.picture.h) / t.picture.w;
      return (
        <div key={t.picture.id} className="concept-body tile">
          <div className="concept-picture" style={{ width: item.w, height: h }}><Tile {...more(t)} x={0} y={0} w={item.w} h={h} /></div>
          <div className="concept-side"><ol className="concept-list">{listOf(t)}</ol></div>
          <Port id={`${item.id}/${t.picture.id}`} />
        </div>
      );
    });
  }
  const { rects, h } = arrange(view.collage);
  // In a stack, the one that you draw on or that has the item that is lit comes on top.
  const [top] = item.layout === 'pile' ? tiles.filter((t) => t.picture.id === drawingOn || t.rows.some((r) => r.part.id === focused)).concat(tiles[0] || []) : [];
  return (
    <div className="concept-body">
      <div className="concept-picture is-collage" style={{ width: item.w, height: h }}>
        {tiles.length ? <div className={`collage-pictures ${item.layout === 'pile' ? 'is-pile' : 'is-flush'}`}>{tiles.map((t, i) => <Tile key={t.picture.id} {...more(t)} x={rects[i].x} y={rects[i].y} w={rects[i].w} h={rects[i].h} z={top && (t === top ? tiles.length : tiles.length - 1 - i)} />)}</div> : <div className="concept-missing">Add pictures, or drop them here</div>}
      </div>
      <div className="concept-side">
        {tiles.length > 0 && <ol className="concept-list">{[...tiles].sort((a, b) => a.picture.n - b.picture.n).flatMap(listOf)}</ol>}
        {children}
      </div>
    </div>
  );
}
