import { memo, useEffect, useRef } from 'react';
import { inkOn } from '../lib/boxes.js';

/**
 * A group box or comment box on the board. You drag it by its title and text. Below those, a group box is like the board
 * itself, so you can still move the view and double-click to add a node there.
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
  return (
    <section className={`box box-${box.kind}${box.isFilled ? ' is-filled' : ''}${isSelected ? ' is-selected' : ''}${isTarget ? ' is-target' : ''}`} data-box={key} aria-label={`${name}${box.title ? ` “${box.title}”` : ''}`}
      style={{ left: item.x, top: item.y, width: item.w, [isGroup ? 'height' : 'minHeight']: item.h, '--box': box.color, '--box-ink': inkOn(box.color) }}>
      <div ref={head} className="box-head" data-grab="move" style={isGroup ? undefined : { minHeight: item.h - 4 }}>
        <h3 className={`box-title${box.title ? '' : ' is-empty'}`}>{box.title || (isGroup || !box.text ? name : '')}</h3>
        {box.text && <p className="box-text">{box.text}</p>}
      </div>
      {canResize && <i className="box-resize" data-grab="resize" aria-hidden="true" />}
    </section>
  );
});
