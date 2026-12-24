// Where water stands in a leaning glass. Lengths are in glass widths: a tube is
// 1 wide, and a measure takes MEASURE of its height. Every layer keeps its
// amount however the glass leans, and every border stays level.
import { CUP } from "../rules.js";

export const MEASURE = 0.84, WALL = 0.075, HEAD = 0.5;

/** The shape of a glass by what it holds: half its width, its height, the radius of its bottom. */
export const shapeOf = (holds) => shapes[holds] ??= makeShape(holds);
const shapes = {};
function makeShape(holds) {
  const small = holds === CUP;
  const half = small ? 0.68 : 0.5, round = small ? 0.42 : 0.5;
  const inner = half - WALL, bend = round - WALL;
  const shape = { half, round, inner, bend, holds };
  // The round bottom holds less than a straight one would; the lowest measure stands higher for it.
  const lost = (2 - Math.PI / 2) * bend * bend;
  const amount = (1 - 2 * WALL) * MEASURE;      // the area of a measure, the same in every glass
  shape.amount = amount;
  shape.height = (holds * amount + lost) / (2 * inner) + WALL + (small ? 0.3 : HEAD);
  return shape;
}

const slices = 36;
// The area of a glass's inside below a level line, `level` along its up.
function areaBelow({ inner, bend, height }, sin, cos, level) {
  let area = 0;
  const step = (height - WALL) / slices;
  for (let at = 0; at < slices; at++) {
    const y = WALL + (at + 0.5) * step, deep = bend - (y - WALL);
    const half = deep > 0 ? inner - bend + Math.sqrt(Math.max(0, bend * bend - deep * deep)) : inner;
    if (Math.abs(sin) < 1e-4) { if (y * cos < level) area += 2 * half * Math.min(1, (level - (y - step / 2) * cos) / step); continue; }
    const edge = (level - y * cos) / sin;       // x * sin + y * cos = level
    area += step * Math.max(0, sin > 0 ? Math.min(half, edge) + half : half - Math.max(-half, edge));
  }
  return Math.abs(sin) < 1e-4 ? area * step : area;
}

/** The level, along the glass's up, below which it holds `amount` measures. */
export function levelOf(shape, amount, angle) {
  if (amount <= 0) return -9;
  const sin = Math.sin(angle), cos = Math.cos(angle), wanted = amount * shape.amount;
  let low = -2, high = shape.height + 2;
  for (let turn = 0; turn < 18; turn++) {
    const middle = (low + high) / 2;
    if (areaBelow(shape, sin, cos, middle) < wanted) low = middle; else high = middle;
  }
  return (low + high) / 2;
}

/** The same for a border between two colours: it leans less than the surface
 * does, so that what is on top runs to the lip first, and stays below it. */
export function borderOf(shape, amount, angle, lean, surface) {
  const sin = Math.sin(angle), cos = Math.cos(angle), s2 = Math.sin(lean), c2 = Math.cos(lean), wanted = amount * shape.amount, step = (shape.height - WALL) / slices;
  const { inner, bend } = shape;
  let low = -2, high = shape.height + 2;
  for (let turn = 0; turn < 14; turn++) {
    const middle = (low + high) / 2;
    let area = 0;
    for (let at = 0; at < slices; at++) {
      const y = WALL + (at + 0.5) * step, deep = bend - (y - WALL), half = deep > 0 ? inner - bend + Math.sqrt(Math.max(0, bend * bend - deep * deep)) : inner;
      let from = -half, to = half;
      for (const [s, c, level] of [[sin, cos, surface], [s2, c2, middle]]) {
        if (Math.abs(s) < 1e-4) { if (y * c > level) to = from; } else if (s > 0) to = Math.min(to, (level - y * c) / s); else from = Math.max(from, (level - y * c) / s);
      }
      if (to > from) area += step * (to - from);
    }
    if (area < wanted) low = middle; else high = middle;
  }
  return (low + high) / 2;
}

/** How far a glass leans when that much water just reaches its lip. */
export function leanOf(shape, amount) {
  const key = Math.round(amount * 40);
  const known = shape.leans ??= new Map();
  if (known.has(key)) return known.get(key);
  let low = 0.05, high = 1.9;
  for (let turn = 0; turn < 16; turn++) {
    const angle = (low + high) / 2, sin = Math.sin(angle), cos = Math.cos(angle);
    // Water runs over the lower lip, at (inner, height), as up leans away from it.
    if (areaBelow(shape, -sin, cos, -shape.inner * sin + shape.height * cos) > amount * shape.amount) low = angle; else high = angle;
  }
  known.set(key, (low + high) / 2);
  return known.get(key);
}
