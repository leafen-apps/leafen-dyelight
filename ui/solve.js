// Looks ahead from any place in a puzzle: can it still be solved, and by which
// pour next. A best-first search over the glasses, in slices, so that the screen
// goes on meanwhile.
import { CUP, poured, pourOf, sealed, solved, topRun } from "./rules.js";

const nameOf = (glasses) => glasses.map(({ holds, water }) => holds + water).sort().join(" ");
const blends = { O: "RY", G: "YB", P: "RB" };

// How many pours it takes at least: each does away with one border between two
// colours at most, but for a mix that meets its own colour below.
function atLeast(glasses, full) {
  let runs = 0, meets = 0;
  for (const { water } of glasses) for (let at = 0; at < water.length; at++) {
    if (at > 0 && water[at] === water[at - 1]) continue;
    runs++;
    if (at > 0 && blends[water[at - 1]]?.includes(water[at])) meets++;
  }
  return Math.max(0, runs - full - meets);
}

// The most glasses that can stand full at the end.
function mostFull(glasses) {
  const water = glasses.reduce((sum, each) => sum + each.water.length, 0);
  let left = water, full = 0;
  for (const holds of glasses.filter((each) => each.holds !== CUP).map((each) => each.holds).sort((a, b) => a - b)) {
    if (left < holds) break;
    left -= holds; full++;
  }
  return full;
}

function* search(start, most, eager) {
  if (solved(start)) return { found: [] };
  const full = mostFull(start), best = new Map([[nameOf(start), 0]]), waiting = [];
  const put = (rank, each) => { (waiting[rank] ??= []).push(each); };
  put(0, { glasses: start, far: 0, by: null, before: null });
  let looked = 0;
  for (let rank = 0; rank < waiting.length; rank++) {
    while (waiting[rank]?.length) {
      const here = waiting[rank].pop();
      if (++looked > most) return { unsure: true };
      if (looked % 250 === 0) yield;
      const { glasses } = here, seenTo = new Set();
      for (let from = 0; from < glasses.length; from++) {
        const a = glasses[from];
        if (a.water === "" || sealed(a)) continue;
        const whole = topRun(a) === a.water.length;
        for (let to = 0; to < glasses.length; to++) {
          const pour = pourOf(glasses, from, to);
          if (!pour) continue;
          const b = glasses[to];
          if (b.water === "" && whole && a.holds === b.holds) continue;
          const twin = `${a.holds}${a.water}>${b.holds}${b.water}`;
          if (seenTo.has(twin)) continue;
          seenTo.add(twin);
          const next = poured(glasses, from, to, pour), far = here.far + 1, name = nameOf(next);
          if ((best.get(name) ?? Infinity) <= far) continue;
          best.set(name, far);
          const each = { glasses: next, far, by: [from, to], before: here };
          if (solved(next)) {
            const found = [];
            for (let at = each; at.by; at = at.before) found.unshift(at.by);
            return { found };
          }
          put(Math.max(rank, far + Math.round(Math.round(Math.round(eager * atLeast(next, full))))), each);
        }
      }
    }
    waiting[rank] = undefined;
  }
  return { dead: true };
}

/** Searches at once: { found: [[from, to] …] }, { dead: true } or { unsure: true }. */
export function solveNow(glasses, { most = 30000, eager = 1.4 } = {}) {
  const steps = search(glasses, most, eager);
  for (;;) { const { value, done } = steps.next(); if (done) return value; }
}

/** The same in slices of a few milliseconds; null where `stopped()` says so. */
export async function solve(glasses, { most = 30000, eager = 1.4, stopped = () => false } = {}) {
  const steps = search(glasses, most, eager);
  for (;;) {
    const until = performance.now() + 5;
    while (performance.now() < until) { const { value, done } = steps.next(); if (done) return value; }
    await new Promise((on) => setTimeout(on, 0));
    if (stopped()) return null;
  }
}
