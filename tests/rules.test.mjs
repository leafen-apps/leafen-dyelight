// The rules and the way finder, with nothing drawn.   node --test tests/
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { LESSONS, SHOWN, numbered } from "../ui/levels.js";
import { fills, lightsOf, pointsOf, poured, pourOf, read, replay, sealed, solved, tally, write } from "../ui/rules.js";
import { solveNow } from "../ui/solve.js";

const after = (text, from, to) => { const glasses = read(text), pour = pourOf(glasses, from, to); return pour && write(poured(glasses, from, to, pour)); };

test("water goes on its own colour or into an empty glass, as much as there is room for", () => {
  assert.equal(after("4:RYY 4:KY", 0, 1), "4:R 4:KYYY");
  assert.equal(after("4:RYY 4:KKY", 0, 1), "4:RY 4:KKYY");
  assert.equal(after("4:RYY 4:", 0, 1), "4:R 4:YY");
  assert.equal(after("4:RYY 4:KKKY", 0, 1), null);
  assert.equal(after("4:K 4:A", 0, 1), null);
  assert.equal(after("4: 4:A", 0, 1), null);
  assert.equal(after("4:A 4:", 0, 0), null);
});

test("two of red, yellow and blue mix, one measure with one", () => {
  assert.equal(after("4:B 4:YYY", 0, 1), "4: 4:YYGG");
  assert.equal(after("4:BB 4:YY", 0, 1), "4: 4:GGGG");
  assert.equal(after("4:RR 4:KY", 0, 1), "4:R 4:KOO");
  assert.equal(after("4:BBB 4:KRR", 0, 1), "4:BB 4:KRPP");      // no room for more
  assert.equal(after("4:G 4:Y", 0, 1), null);
  assert.equal(after("4:B 4:G", 0, 1), null);
});

test("a full glass of one colour is done; the little cup never is", () => {
  const [tube, cup, tall] = read("4:KKKK 3:KKK 6:KKKKKK");
  assert.ok(sealed(tube) && !sealed(cup) && sealed(tall));
  assert.equal(after("4:KKKK 4:", 0, 1), null);
  assert.equal(after("3:KKK 4:", 0, 1), "3: 4:KKK");
  assert.ok(solved(read("4:KKKK 4: 3:")) && !solved(read("4: 3:KKK")) && !solved(read("4:KKK 4:K")));
});

test("the beads know what fills glasses", () => {
  const plain = read("4: 4: 4: 3:"), tall = read("4: 4: 6:KK 3:");
  assert.ok(fills("R", 8, plain) && !fills("R", 6, plain) && fills("K", 6, tall) && fills("K", 10, tall) && !fills("K", 5, tall) && !fills("R", 6, tall));
});

test("lights and points", () => {
  assert.deepEqual([10, 11, 13, 14].map((pours) => lightsOf(pours, 10)), [3, 2, 2, 1]);
  assert.deepEqual([24, 30, 31].map((pours) => lightsOf(pours, 24)), [3, 2, 1]);
  assert.deepEqual([10, 11, 18, 19, 40].map((pours) => pointsOf(pours, 10)), [10, 9, 2, 1, 1]);
});

test("water is neither made nor lost, however it is poured", () => {
  for (let number = 1; number <= 700; number += 7) {
    let glasses = read(numbered(number).start);
    const all = glasses.reduce((sum, each) => sum + each.water.length, 0);
    for (let turn = 0; turn < 60; turn++) {
      const from = (turn * 7 + number) % glasses.length, to = (turn * 5 + 3) % glasses.length, pour = pourOf(glasses, from, to);
      if (pour) glasses = poured(glasses, from, to, pour);
    }
    assert.equal(glasses.reduce((sum, each) => sum + each.water.length, 0), all);
    assert.ok(glasses.every((each) => each.water.length <= each.holds));
  }
});

test("every numbered puzzle is well made, and none is solved in fewer than it says", () => {
  const seen = new Set();
  for (let number = 1; number <= 640; number++) {
    const { start, fewest, lesson } = numbered(number), glasses = read(start);
    assert.ok(glasses.length >= 3 && glasses.length <= 12 && fewest > 0, start);
    assert.ok(!glasses.some(sealed), `${number} starts with one done`);
    assert.equal(lesson, number <= LESSONS.length ? number : null);
    if (number <= 600) { assert.ok(!seen.has(start), `${number} is there twice`); seen.add(start); }
    if (number > 12 && number % 9) continue;
    const { found } = solveNow(glasses, { most: 60000 });
    assert.ok(found, `${number} has no way`);
    assert.ok(found.length >= fewest, `${number}: ${found.length} is fewer than ${fewest}`);
    assert.ok(solved(replay(start, found.flat())));
  }
});

test("past the last one they go on, in other colours, and as they were at each opening", () => {
  assert.deepEqual(numbered(1234), numbered(1234));
  assert.notEqual(numbered(1234).start, numbered(1235).start);
  assert.deepEqual(Object.values(tally(read(numbered(5000).start))).length > 2, true);
});

test("the way finder tells a place with no way left from one with", () => {
  assert.deepEqual(solveNow(read("4:KKKK 4:")), { found: [] });
  assert.equal(solveNow(read("4:KAKA 4:AKAK")).dead, true);
  assert.equal(solveNow(read("4:GG 4:YYY 4:B")).dead, true);    // too little green can ever come
  assert.equal(solveNow(read("4:GG 4:YYYY 4:Y 4:B")).found.length, 2);
});

test("recorded pours come out as recorded", { skip: !existsSync(new URL("pours.json", import.meta.url)) }, () => {
  for (const { start, pours, end } of JSON.parse(readFileSync(new URL("pours.json", import.meta.url)))) {
    const glasses = replay(start, pours);
    assert.equal(glasses && write(glasses), end);
  }
});

test("every pour the first screen shows can be made, and fills a glass", () => {
  let glasses = read(SHOWN.start);
  for (const [from, to] of SHOWN.steps) {
    const pour = pourOf(glasses, from, to);
    assert.ok(pour, `${from} to ${to}`);
    glasses = poured(glasses, from, to, pour);
    assert.ok(sealed(glasses[to]));
  }
});
