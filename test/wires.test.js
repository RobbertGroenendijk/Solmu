import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS } from '../src/lib/settings.js';
import { WIDTHS, arrowSize, drawArrow, drawWire } from '../src/lib/wires.js';

const SHAPES = SETTINGS.find((s) => s.id === 'wires').options.map((o) => o.id);
const numbers = (d) => (d.match(/-?[\d.]+/g) || []).map(Number);
const a = { x: 0, y: 0 };

test('every shape starts and ends at the pins, also when the end is to the left or right above', () => {
  for (const shape of SHAPES) {
    for (const b of [{ x: 300, y: 120 }, { x: 300, y: 0 }, { x: -200, y: 90 }, { x: 10, y: -80 }, { x: 0, y: 0 }]) {
      const all = numbers(drawWire(a, b, shape));
      assert.deepEqual([...all.slice(0, 2), ...all.slice(-2)], [0, 0, b.x, b.y], `${shape} ${b.x}`);
      assert.ok(all.every(Number.isFinite));
    }
  }
  assert.equal(new Set(SHAPES.map((s) => drawWire(a, { x: 300, y: 120 }, s))).size, SHAPES.length);
});

test('arrows point the way a wire flows', () => {
  const b = { x: 300, y: 120 };
  for (const shape of SHAPES) {
    const [tip, , left, , right] = numbers(drawArrow(a, b, shape, 'end', 14));
    assert.ok(tip > left && tip > right && tip < b.x && tip > b.x - 16, shape);
  }
  // Sharp corners go down in the middle.
  const [x, y, , back] = numbers(drawArrow(a, b, 'stepped', 'middle', 14));
  assert.ok(x === 150 && y > back && Math.abs(y - 67) < 0.1);
  // With hardly any height the arrow is on one of the level parts instead.
  const flat = numbers(drawArrow(a, { x: 300, y: 6 }, 'stepped', 'middle', 14));
  assert.ok(flat[0] > flat[2] && flat[0] > flat[4]);
});

test('an arrow only shows where there is room, at any width', () => {
  for (const width of Object.values(WIDTHS)) {
    assert.equal(drawArrow(a, { x: 12, y: 0 }, 'straight', 'end', arrowSize(width)), '');
    assert.ok(numbers(drawArrow(a, { x: 200, y: 40 }, 'curved', 'middle', arrowSize(width))).every(Number.isFinite));
  }
  assert.deepEqual(Object.keys(WIDTHS), SETTINGS.find((s) => s.id === 'wire-width').options.map((o) => o.id));
});
