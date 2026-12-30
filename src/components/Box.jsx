import { memo, useEffect, useRef } from 'react';
import { inkOn } from '../lib/boxes.js';

/**
 * A group box or comment box on the board. You drag a comment box anywhere, and a group box by the title above its
 * outline. Within the outline, a group box is like the board itself, so you can still move the view and double-click to add a node there.
 */
export default memo(function Box({ item, isSelected, isTarget, canResize, onMeasure }) {
  const { box, key } = item;
  const head = useRef(null);
  const isGroup = box.kind === 'group';
  useEffect(() => {
    if (!isGroup) return undefined;
    const measure = () => { if (head.current) onMeasure(`box:${key}`, { w: head.current.offsetWidth, h: head.current.offsetHeight, ports: {} }); };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(head.current);
    return () => seen.disconnect();
  }, [isGroup, key, onMeasure]);
  const name = isGroup ? 'Group box' : 'Comment box';
  const title = <h3 className={`box-title${box.title ? '' : ' is-empty'}`}>{box.title || (isGroup || !box.text ? name : '')}</h3>;
  return (
    <section className={`box box-${box.kind}${isSelected ? ' is-selected' : ''}${isTarget ? ' is-target' : ''}`} data-box={key} aria-label={`${name}${box.title ? ` “${box.title}”` : ''}`}
      style={{ left: item.x, top: item.y, width: item.w, [isGroup ? 'height' : 'minHeight']: item.h, fontSize: box.size, '--box': box.color, '--box-fill': `${box.opacity}%`, '--box-line': `${box.line}px`, '--box-ink': inkOn(box.color, box.opacity) }}>
      {isGroup ? (
        <>
          <div className="box-head" data-grab="move" style={{ minHeight: item.head, textAlign: box.align }}><div ref={head}>{title}</div></div>
          <div className="box-frame" />
        </>
      ) : (
        <div className="box-frame" data-grab="move">
          {title}
          {box.text && <p className="box-text">{box.text}</p>}
        </div>
      )}
      {canResize && <i className="box-resize" data-grab="resize" aria-hidden="true" />}
    </section>
  );
});
