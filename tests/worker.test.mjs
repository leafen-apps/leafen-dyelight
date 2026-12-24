// The built worker, with a stand-in for Leafen around it (tests/host.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "../ui/rules.js";
import { solveNow } from "../ui/solve.js";
import { openHost } from "./host.mjs";

const people = { dana: "Dana", min: "민서", jo: "Jo" };
const start = async () => {
  const host = await openHost({ people });
  const act = async (action, input, person) => { const answer = await host.run(action, input, person); assert.ok(answer.ok, answer.message); return answer.output; };
  return { ...host, act };
};
const wayOf = (puzzle) => solveNow(read(puzzle), { most: 200000 }).found.flat();
// Another way, found in more of a hurry, which takes more pours.
const longerThan = (puzzle, way) => { for (const eager of [2, 3, 5, 8]) { const { found } = solveNow(read(puzzle), { most: 200000, eager }); if (found?.length * 2 > way.length) return found.flat(); } throw new Error("no longer way"); };

test("the day's puzzle is solved, ranked and kept, and pours that can't be are refused", async () => {
  const { act } = await start();
  const now = await act("open", {}, "dana");
  assert.ok(now.screen && now.day.puzzle && now.next > 0 && now.next <= 86400 && now.today.count === 0);
  const { day, puzzle, fewest } = now.day, way = wayOf(puzzle);
  for (const pours of [[], [0, 0], way.slice(0, -2), way.slice(1), [...way, 0, 1], [99, 0], [-1, 0], [0.5, 1], "no", null, Array(5000).fill(0)]) {
    const { ok, output } = await (async () => { try { return { ok: true, output: await act("finish", { screen: now.screen, kind: "day", puzzle: day, pours }, "dana") }; } catch { return { ok: false }; } })();
    assert.ok(!ok || output.kept === false, JSON.stringify(pours));
  }
  assert.equal((await act("look", { screen: now.screen }, "dana")).today.count, 0);
  const long = longerThan(puzzle, way);
  const first = await act("finish", { screen: now.screen, kind: "day", puzzle: day, pours: long }, "dana");
  assert.ok(first.kept);
  assert.deepEqual(first.standing.today.first, [{ place: 1, name: "Dana", score: long.length / 2, mine: true }]);
  assert.equal(first.standing.week.mine.score, Math.max(1, 10 - (long.length / 2 - fewest)));
  assert.equal(first.standing.days[0].pours, long.length / 2);
  // Fewer pours take the place of more, and never the other way.
  assert.equal((await act("finish", { screen: now.screen, kind: "day", puzzle: day, pours: way }, "dana")).standing.today.mine.score, way.length / 2);
  assert.equal((await act("finish", { screen: now.screen, kind: "day", puzzle: day, pours: long }, "dana")).standing.today.mine.score, way.length / 2);
  // The same number shares a place, and the next one's is after both.
  await act("finish", { screen: "x", kind: "day", puzzle: day, pours: way }, "min");
  const last = await act("finish", { screen: "x", kind: "day", puzzle: day, pours: long }, "jo");
  assert.deepEqual(last.standing.today.first.map(({ place, name }) => `${place} ${name}`), ["1 Dana", "1 민서", "3 Jo"]);
  assert.equal(last.standing.today.count, 3);
});

test("only the days a result can still be of are taken", async () => {
  const { act } = await start();
  await act("open", {}, "dana");
  const at = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  for (const puzzle of [at(1), at(-9), "2026-13-01", "yesterday", ""]) assert.equal((await act("finish", { screen: "", kind: "day", puzzle, pours: [0, 1] }, "dana")).kept, false);
});

test("a game goes on where it was left, on the screen opened last", async () => {
  const { act } = await start();
  const phone = await act("open", {}, "dana");
  assert.deepEqual(await act("save", { screen: phone.screen, kind: "way", puzzle: "12", pours: [0, 4], hinted: true }, "dana"), { kept: true, elsewhere: false });
  const desk = await act("open", {}, "dana");
  assert.deepEqual(desk.games, { way: { puzzle: "12", pours: [0, 4], hinted: true } });
  assert.deepEqual(await act("save", { screen: phone.screen, kind: "way", puzzle: "12", pours: [0, 4, 1, 4] }, "dana"), { kept: false, elsewhere: true });
  assert.ok((await act("look", { screen: phone.screen }, "dana")).elsewhere);
  await act("save", { screen: desk.screen, kind: "day", puzzle: desk.day.day, pours: [2, 5] }, "dana");
  const now = await act("look", { screen: desk.screen }, "dana");
  assert.deepEqual(now.games.way.pours, [0, 4]);
  assert.deepEqual(now.games.day.pours, [2, 5]);
  assert.deepEqual((await act("open", {}, "min")).games, {});
  for (const bad of [{ kind: "other", puzzle: "1" }, { kind: "way", puzzle: "0" }, { kind: "way", puzzle: "x" }, { kind: "day", puzzle: "1" }]) assert.equal((await act("save", { screen: desk.screen, pours: [], ...bad }, "dana")).kept, false);
});

test("numbered puzzles keep their fewest pours and their most lights", async () => {
  const { act } = await start();
  const { screen } = await act("open", {}, "dana");
  const finish = (count, more = {}) => act("finish", { screen, kind: "way", puzzle: "20", pours: Array(count * 2).fill(0), fewest: 10, ...more }, "dana");
  assert.deepEqual((await finish(15)).standing.solved, [[20, 15, 1]]);
  assert.deepEqual((await finish(10, { hinted: true })).standing.solved, [[20, 10, 2]]);
  assert.deepEqual((await finish(12)).standing.solved, [[20, 10, 2]]);
  assert.deepEqual((await finish(10)).standing.solved, [[20, 10, 3]]);
  assert.equal((await finish(9)).kept, false);
  assert.equal((await act("look", { screen }, "dana")).week.count, 0);
});

test("a name is left out, records are deleted, and what was set up stays", async () => {
  const { act } = await start();
  const { screen, day } = await act("open", {}, "dana");
  await act("finish", { screen, kind: "day", puzzle: day.day, pours: wayOf(day.puzzle) }, "dana");
  await act("settings", { screen, nameless: true, patterns: true, learned: 9 }, "dana");
  const seen = await act("open", {}, "min");
  assert.deepEqual(seen.today.first.map(({ name, mine }) => [name, mine]), [["", false]]);
  assert.equal((await act("settings", { screen, nameless: true, patterns: true, learned: 2 }, "dana")).learned, 9);
  const now = await act("clear", { screen }, "dana");
  assert.deepEqual([now.days, now.solved, now.games, now.today.count, now.week.count, now.nameless, now.patterns, now.learned], [[], [], {}, 0, 0, true, true, 9]);
});

test("one without an account is refused", async () => {
  const { run } = await start();
  for (const action of ["open", "look", "save", "finish", "settings", "clear"]) assert.equal((await run(action, {}, null)).ok, false);
});
