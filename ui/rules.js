// The rules, with nothing drawn: a puzzle's glasses, a pour, a mix, the end.
// worker/rules.go has the same ones, and tests/pours.json checks both.
//
// A puzzle is written as its glasses: "4:RYYB 4: 6:KK 3:" — how much each
// holds, then its measures from the bottom up. A glass of 3 is the little cup:
// it takes no stopper and has to be empty at the end.
export const CUP = 3;
export const COLOURS = "RYBOGPKAW";      // red yellow blue, orange green violet, pink aqua pearl
const mixes = { RY: "O", YR: "O", YB: "G", BY: "G", RB: "P", BR: "P" };
export const mixOf = (one, other) => mixes[one + other] ?? "";

export function read(text) {
  return text.split(" ").map((each) => {
    const [holds, water] = each.split(":");
    return { holds: Number(holds), water };
  });
}
export const write = (glasses) => glasses.map(({ holds, water }) => `${holds}:${water}`).join(" ");

/** How many measures on top are of one colour. */
export function topRun({ water }) {
  let run = 0;
  while (run < water.length && water[water.length - 1 - run] === water.at(-1)) run++;
  return run;
}
export const sealed = (glass) => glass.holds !== CUP && glass.water.length === glass.holds && topRun(glass) === glass.holds;
export const solved = (glasses) => glasses.every((glass) => glass.water === "" || sealed(glass));

/** What pouring one glass into another does: how many measures go, and what they mix into (""), or null. */
export function pourOf(glasses, from, to) {
  const a = glasses[from], b = glasses[to];
  if (!a || !b || from === to || a.water === "" || sealed(a)) return null;
  const room = b.holds - b.water.length;
  if (room <= 0) return null;
  const colour = a.water.at(-1), under = b.water.at(-1);
  if (!under || under === colour) return { count: Math.min(topRun(a), room), colour, mix: "" };
  const mix = mixOf(colour, under);
  return mix ? { count: Math.min(topRun(a), room, topRun(b)), colour, mix } : null;
}

/** The glasses after a pour; the ones given stay as they are. */
export function poured(glasses, from, to, pour = pourOf(glasses, from, to)) {
  const { count, colour, mix } = pour;
  const next = glasses.slice(), a = glasses[from], b = glasses[to];
  next[from] = { holds: a.holds, water: a.water.slice(0, -count) };
  next[to] = { holds: b.holds, water: mix ? b.water.slice(0, -count) + mix.repeat(count * 2) : b.water + colour.repeat(count) };
  return next;
}

/** Plays pours [from, to, from, to …] from the start; null where one can't be. */
export function replay(text, pours) {
  let glasses = read(text);
  for (let at = 0; at < pours.length; at += 2) {
    const pour = pourOf(glasses, pours[at], pours[at + 1]);
    if (!pour) return null;
    glasses = poured(glasses, pours[at], pours[at + 1], pour);
  }
  return glasses;
}

export const tally = (glasses) => {
  const counts = {};
  for (const { water } of glasses) for (const colour of water) counts[colour] = (counts[colour] ?? 0) + 1;
  return counts;
};

/** What amounts of a colour fill glasses to the brim. A tall glass counts for the colour at its foot alone, or for any while it is empty. */
export function fillsOf(colour, glasses) {
  let sums = new Set([0]);
  for (const { holds, water } of glasses) if (holds !== CUP && !(holds > 4 && water && water[0] !== colour)) sums = new Set([...sums, ...[...sums].map((each) => each + holds)]);
  return sums;
}
export const fills = (colour, count, glasses) => fillsOf(colour, glasses).has(count);

/** Lights for a solved puzzle: one, two near the fewest pours, three at the fewest. */
export const nearOf = (fewest) => fewest + Math.max(3, Math.ceil(fewest / 4));
export const lightsOf = (pours, fewest) => (pours <= fewest ? 3 : pours <= nearOf(fewest) ? 2 : 1);
/** The day's points for the week: ten at the fewest, one less for each more, one at least. */
export const pointsOf = (pours, fewest) => Math.max(1, 10 - Math.max(0, pours - fewest));
