// Makes tests/pours.json, by which both sides of the rules are checked:
//   node tests/record.mjs
import { writeFileSync } from "node:fs";
import { numbered } from "../ui/levels.js";
import { pourOf, poured, read, write } from "../ui/rules.js";
import { solveNow } from "../ui/solve.js";

let at = 7;
const chance = () => { at = Math.imul(at ^ at >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0; return (at >>> 0) / 4294967296; };
const lines = [];
for (let number = 1; number <= 600; number += 13) {
  const { start } = numbered(number);
  let glasses = read(start);
  const pours = [];
  for (let turn = 0; turn < 400 && pours.length < 40; turn++) {
    const from = Math.floor(chance() * glasses.length), to = Math.floor(chance() * glasses.length), pour = pourOf(glasses, from, to);
    if (pour) { glasses = poured(glasses, from, to, pour); pours.push(from, to); }
  }
  lines.push({ start, pours, end: write(glasses) });
  let bad = null;
  for (let from = 0; from < glasses.length && !bad; from++) for (let to = 0; to < glasses.length; to++) if (!pourOf(glasses, from, to)) { bad = [from, to]; break; }
  if (bad) lines.push({ start, pours: [...pours, ...bad], end: null });
}
for (const number of [3, 6, 9, 40]) { const { start } = numbered(number), pours = solveNow(read(start)).found.flat(); let glasses = read(start); for (let step = 0; step < pours.length; step += 2) glasses = poured(glasses, pours[step], pours[step + 1]); lines.push({ start, pours, end: write(glasses) }); }
writeFileSync(new URL("pours.json", import.meta.url), `[\n${lines.map((each) => JSON.stringify(each)).join(",\n")}\n]\n`);
console.log(lines.length, "recorded");
