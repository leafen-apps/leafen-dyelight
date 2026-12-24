// The screen: what is pressed and what follows. The rules are in rules.js, the
// room and the water in scene/, what is kept in shared/keep.js.
import { go, on, recall, remember, words } from "./leafen.js";
import { drawBottle } from "./bottle.js";
import { LESSONS, SHOWN, numbered } from "./levels.js";
import { CUP, fills, fillsOf, lightsOf, poured, pourOf, read, sealed, solved, tally, topRun } from "./rules.js";
import { HUES, openScene } from "./scene/scene.js";
import { drawRanking } from "./shared/ranking.js";
import { openKeep } from "./shared/keep.js";
import { solve, solveNow } from "./solve.js";
import { openSound } from "./sound.js";

const $ = (id) => document.getElementById(id);
const root = document.documentElement, body = document.body;
const sound = openSound();
const scene = openScene($("scene"), { onSound: sound.play });
let say = (key) => key, language = "en";

// ————— light and dark
const night = matchMedia("(prefers-color-scheme: dark)");
let theme, dressed = false;
const dress = () => { const dark = (theme ?? (night.matches ? "dark" : "light")) === "dark"; root.dataset.theme = dark ? "dark" : "light"; scene.theme(dark, !dressed); dressed = true; };
night.addEventListener("change", dress);
on("context", (told) => { theme = told.theme; dress(); });

// ————— how things stand
const all = LESSONS.length;             // who learned this much has all of it
let game = null;                        // { kind, puzzle, start, fewest, sort, glasses, pours, held, wrong … }
let learned = 0;
const keep = openKeep({ changed: () => show() });
const standing = () => keep.told.standing;
const state = () => body.dataset.state;
const lightsBy = () => new Map((standing()?.solved ?? []).map(([number, pours, lights]) => [number, { pours, lights }]));
const full = () => learned >= all;

function learn(step) {
  if (step <= learned) return;
  learned = step;
  const now = standing();
  if (now) now.learned = Math.max(now.learned, step);
  settle();
}
const settings = () => ({ nameless: standing()?.nameless ?? false, patterns: standing()?.patterns ?? false, learned });
const settle = () => keep.settings(settings()).catch(() => { unsettled = true; });
let unsettled = false;

const nextNumber = () => {
  const going = standing()?.games?.way;
  const done = lightsBy();
  if (going && !(done.has(Number(going.puzzle)) && (going.pours.length === 0 || !full()))) return Number(going.puzzle);
  let number = all + 1;
  if (!full()) return learned + 1;
  while (done.has(number)) number++;
  return number;
};

// What a puzzle asks for, read from its glasses alone.
function sortOf(glasses) {
  const holds = glasses.map((each) => each.holds), counts = tally(glasses);
  const short = ["R", "Y", "B"].filter((colour) => counts[colour] && !fills(colour, counts[colour], glasses)).length;
  const water = glasses.filter((each) => each.water).length;
  if (holds.includes(6)) return water >= 8 ? "F" : "E";
  if (holds.includes(CUP)) return water >= 7 && short ? "F" : "D";
  return short ? "B" : "A";
}

// ————— the places of the app
function place(open) {
  const [what, which] = (open || "").split("/");
  $("sheet").hidden = true;
  if (what === "day" && standing()?.day) return play("day");
  if (what === "way" && Number(which) >= 1 && Number(which) <= 99999) return play("way", Math.floor(Number(which)));
  home();
  if (["shelf", "ranks", "settings", "puzzles"].includes(what)) sheet(what);
}
let opened = "";
on("open", ({ open }) => { opened = open ?? ""; if (ready) place(opened); });
const visit = (open) => { opened = open; void go(open); };

// On the first screen five glasses pour by themselves now and then.
const showing = { ...SHOWN, at: 0, timer: 0 };
function idle() {
  clearTimeout(showing.timer);
  if (state() !== "home") return;
  showing.timer = setTimeout(() => {
    if (state() !== "home" || document.hidden) return idle();
    const { trail } = showing;
    if (showing.at < showing.steps.length) {
      const [from, to] = showing.steps[showing.at++], before = trail.at(-1), pour = pourOf(before, from, to);
      if (pour) { const after = poured(before, from, to, pour); trail.push(after); scene.pour({ from, to, ...pour, after: { to: after[to], sealed: sealed(after[to]) } }); }
      else trail.push(before);
    } else if (trail.length > 1) {
      const after = trail.pop(), before = trail.at(-1), [from, to] = showing.steps[trail.length - 1];
      if (after !== before) scene.unpour({ from, to, before: { from: before[from], to: before[to] }, colour: before[from].water.at(-1) });
      if (trail.length === 1) showing.at = 0;
    }
    idle();
  }, showing.at < showing.steps.length ? 2600 : 1700);
}

function home() {
  scene.title(true);
  body.dataset.state = "home";
  game = null;
  stopLooking();
  showing.trail = [read(showing.start)]; showing.at = 0;
  $("glasses").replaceChildren(); $("beads").hidden = true; $("end").hidden = true; $("tools").hidden = true;
  show();
  layout();
  scene.set(showing.trail[0]);
  idle();
  void keep.look();
}

function layout() {
  // Where a language's words are too long to stand beside their drawings, they go under them.
  const tools = $("tools");
  if (!tools.hidden) { tools.classList.remove("tight"); if (tools.scrollWidth > tools.clientWidth + 1) tools.classList.add("tight"); }
  const high = innerHeight, wide = innerWidth;
  const foot = $("foot").getBoundingClientRect();
  let top;
  if (state() === "play" || state() === "end") top = (state() === "end" || $("beads").hidden || high <= 560 ? $("bar") : $("beads")).getBoundingClientRect().bottom + 6;
  else top = $("title").getBoundingClientRect().bottom + 4;
  const side = Math.max(8, (wide - 1180) / 2);
  scene.room({ left: side, top, width: wide - side * 2, height: Math.max(120, foot.top - top - 8), most: state() === "home" ? Math.min(62, wide / 7) : wide > 760 ? 92 : Math.min(66, wide / 6.2) });
  spots();
}
const spots = () => {
  const made = $("glasses").children;
  scene.spots().forEach(({ x, y, wide, high, unit }, index) => {
    const button = made[index]; if (!button) return;
    const w = Math.max(44, wide + unit * 0.34), h = high + unit * 0.75;
    Object.assign(button.style, { left: `${x - w / 2}px`, top: `${y - h + unit * 0.25}px`, width: `${w}px`, height: `${h}px` });
  });
};

// ————— a puzzle
function play(kind, number) {
  clearTimeout(showing.timer);
  let puzzle, start, fewest, lesson = null;
  if (kind === "day") ({ day: puzzle, puzzle: start, fewest } = standing().day);
  else { puzzle = String(number); ({ start, fewest, lesson } = numbered(number)); }
  const kept = standing()?.games?.[kind];
  const pours = [];
  let glasses = read(start);
  const trail = [glasses];
  if (kept?.puzzle === puzzle) for (let at = 0; at < kept.pours.length; at += 2) {
    const [from, to] = kept.pours.slice(at, at + 2), pour = pourOf(glasses, from, to);
    if (!pour) break;
    pours.push(from, to); trail.push(glasses = poured(glasses, from, to, pour));
  }
  game = { kind, puzzle, number, start, fewest, lesson, glasses, pours, trail, sort: sortOf(trail[0]), held: -1, moves: 0, told: new Set(), quick: 1, hinted: kept?.puzzle === puzzle && Boolean(kept.hinted) };
  body.dataset.state = "play"; scene.title(false);
  $("end").hidden = true; $("start").hidden = true; $("menu").hidden = true; $("tools").hidden = false;
  $("name").textContent = kind === "day" ? say("today_name") : say("way_name", { number });
  $("sort").textContent = lesson && !full() ? "" : say(`sort.${game.sort}`);
  // Only what has been met is on the screen.
  game.beads = full() || learned >= 6 || number >= 6;
  $("count").hidden = !(full() || number >= 7);
  $("beads").hidden = !game.beads;
  const made = glasses.map((each, index) => {
    const button = document.createElement("button"), key = document.createElement("span");
    key.textContent = "1234567890-="[index] ?? ""; key.ariaHidden = "true"; button.append(key);
    hand(button, index);
    return button;
  });
  $("glasses").replaceChildren(...made); $("beads").replaceChildren(); $("beads").classList.remove("away");
  scene.mood(kind === "day" ? [4, 0, 1, 3, 2, 4, 3][weekdayOf(puzzle)] : number <= LESSONS.length ? 0 : Math.floor(number / 5) % 5);
  write("");
  draw();
  layout();
  scene.set(glasses);
  layout();
  scene.calmDown();
  lessonBegins();
  look();
}

const steps = () => game.pours.length / 2;
let countShown = "";
function draw() {
  const { glasses } = game;
  const count = String(steps());
  if (count !== countShown) { $("pours").textContent = countShown = count; $("pours").classList.remove("tick"); void $("pours").offsetWidth; $("pours").classList.add("tick"); }
  $("undo").hidden = !(full() || learned >= 2 || game.number >= 2) || (!full() && game.number === 2 && steps() === 0 && learned < 2 && !game.undoMet);
  if (!$("undo").hidden) game.undoMet = true;
  $("undo").disabled = steps() === 0;
  $("again").hidden = !(full() || game.number >= 3); $("again").disabled = steps() === 0;
  $("lamp").hidden = !(full() || learned >= 7 || game.lampMet);
  [...$("glasses").children].forEach((button, index) => {
    const { holds, water } = glasses[index], kind = holds === CUP ? "cup_says" : holds > 4 ? "tall_says" : "glass_says";
    button.ariaLabel = say(kind, { number: index + 1, water: sealed(glasses[index]) ? `${say(`color.${water[0]}`)}, ${say("full")}` : water ? [...water].map((colour) => say(`color.${colour}`)).join(", ") : say("empty") });
    button.setAttribute("aria-pressed", String(index === game.held));
  });
  if (game.beads && !$("beads").children.length) drawBeads();
}
// The beads follow the water, not the press.
const beadsAt = (now, glasses) => () => { if (game === now && now.beads) drawBeads(glasses); };

const markOf = {
  R: ["repeating-linear-gradient(45deg, #fff9 0 2px, #0000 2px 6px)"], Y: ["radial-gradient(circle, #0009 0 1.5px, #0000 2px)", "6px 6px"], B: ["repeating-linear-gradient(0deg, #fff9 0 2px, #0000 2px 6px)"],
  K: ["radial-gradient(circle, #0000 0 2px, #0008 2.4px 3.6px, #0000 4px)", "9px 9px"], A: ["conic-gradient(from 150deg at 50% 20%, #0007 0 60deg, #0000 0)", "8px 8px"], W: ["conic-gradient(#0000 0 25%, #0006 0 50%, #0000 0 75%, #0006 0)", "7px 7px"],
};
function drawBeads(glasses = game.glasses) {
  const counts = tally(glasses), list = $("beads");
  const shown = "RYBOGPKAW".split("").filter((colour) => counts[colour]);
  if ([...list.children].map((each) => each.dataset.colour).join("") !== shown.join("")) list.replaceChildren(...shown.map((colour) => {
    const line = document.createElement("li"), bead = document.createElement("i"), count = document.createElement("span");
    line.dataset.colour = colour; line.style.setProperty("--c", `#${HUES[colour].toString(16).padStart(6, "0")}`);
    line.append(bead, count); return line;
  }));
  for (const line of list.children) {
    // A closed ring fills its glasses. Red, yellow and blue only ever grow less:
    // what is over stands beside the ring, to be mixed away. Blends only grow:
    // their ring is as far as the next glass.
    const colour = line.dataset.colour, count = counts[colour], full = fillsOf(colour, glasses), whole = full.has(count);
    const most = Math.max(...[...full].filter((each) => each <= count)), next = Math.min(...[...full].filter((each) => each >= count));
    const over = "RYB".includes(colour) ? count - most : 0, part = whole ? 100 : "RYB".includes(colour) ? (most > 0 ? 100 : 0) : next < Infinity ? Math.max(12, 100 - (next - count) * 25) : 50;
    const done = glasses.every((each) => !each.water.includes(colour) || sealed(each));
    line.style.setProperty("--part", part);
    line.className = done ? "whole done" : whole ? "whole" : over ? "short over" : "short";
    // What has to go is a minus; a blend has its count, and its ring how near the next glass is.
    line.lastChild.textContent = whole ? count : "RYB".includes(colour) ? `−${over}` : count;
    line.ariaLabel = `${say(`color.${colour}`)}: ${count}${whole ? "" : `, ${line.lastChild.textContent}`}`;
    const parts = standing()?.patterns ? { O: "RY", G: "YB", P: "RB" }[colour]?.split("") ?? [colour] : [];
    line.style.setProperty("--mark", parts.length ? parts.map((each) => markOf[each][0]).join(", ") : "none");
    if (parts.length === 1 && markOf[parts[0]][1]) line.style.setProperty("--mark-size", markOf[parts[0]][1]); else line.style.removeProperty("--mark-size");
  }
}

// ————— words, one line at a time, where they are needed
let lineTimer = 0, saidAt = 0;
function write(text, { press, does, stays = 0 } = {}) {
  clearTimeout(lineTimer);
  const line = $("line");
  if (line.dataset.text === text && !press) return;
  line.dataset.text = text; saidAt = performance.now();
  const words = document.createElement("span"); words.textContent = text;
  line.replaceChildren(...(text ? [words] : []));
  if (press) { const button = document.createElement("button"); button.textContent = press; button.addEventListener("click", does); line.append(button); }
  if (stays) lineTimer = setTimeout(() => write(""), stays);
}
// A line stays long enough to be read, however quick the hands.
const hush = () => { const left = 2600 - (performance.now() - saidAt); clearTimeout(lineTimer); if (left <= 0) write(""); else lineTimer = setTimeout(() => write(""), left); };
const tell = (key, more) => { if (game.told.has(key)) return false; game.told.add(key); write(say(`line.${key}`), more); return true; };

function lessonBegins() {
  const { number, lesson } = game;
  if (steps() > 0) return;
  if (lesson && !full()) {
    if (number === 1) point();
    if (number === 3) point();
    if (number === 4) tell("mix_try");
    if (number === 6) tell("beads_short");
  }
  if (game.glasses.some((each) => each.holds === CUP) && !met("cup")) { tell("cup"); meet("cup"); }
  else if (game.glasses.some((each) => each.holds > 4) && !met("tall")) { tell("tall"); meet("tall"); }
  else if (game.beads && full() && !met("beads") && game.sort !== "A") { tell("beads"); meet("beads"); }
}
// What has been met once isn't told again. It is a help alone, so it may be forgotten.
let metBefore = new Set();
const met = (what) => metBefore.has(what);
const meet = (what) => { metBefore.add(what); void remember("met", [...metBefore]); };

// The first puzzle needs no words, nor does the first mix: the glass to press glows.
function point() {
  if (!game || !["1", "3"].includes(game.puzzle) || game.kind !== "way" || full() || state() !== "play" || game.held >= 0) return;
  const { found } = solveNow(game.glasses, { most: 3000 });
  if (found?.length) scene.cue([{ index: found[0][0], colour: "W" }]);
}

// ————— pressing
function hand(button, index) {
  let from = null;
  button.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button > 0) return;
    button.releasePointerCapture?.(event.pointerId);
    from = { x: event.clientX, y: event.clientY, held: game.held };
    drag = { index, x: event.clientX, y: event.clientY, far: false, was: game.held };
    press(index);
  });
  // A key, or a screen reader's press, comes as a click alone.
  button.addEventListener("click", (event) => { if (event.detail === 0) press(index); });
}
let drag = null;
// Whoever has seen enough of the end presses anywhere.
addEventListener("pointerdown", () => game?.ending?.(), true);
addEventListener("pointermove", (event) => {
  if (!drag || !event.isPrimary || !game || state() !== "play") return;
  const x = event.clientX - drag.x, y = event.clientY - drag.y;
  if (!drag.far && Math.hypot(x, y) < 16) return;
  if (game.held !== drag.index) { if (drag.far) return; if (sealed(game.glasses[drag.index]) || !game.glasses[drag.index].water || drag.poured) return; hold(drag.index); }
  drag.far = true;
  scene.pull(drag.index, x, y);
});
for (const over of ["pointerup", "pointercancel"]) addEventListener(over, (event) => {
  if (!drag || !event.isPrimary) return;
  const { far, index } = drag; drag = null;
  if (!far || !game) return;
  scene.pull(index, 0, 0);
  const under = over === "pointerup" ? document.elementsFromPoint(event.clientX, event.clientY).map((each) => [...$("glasses").children].indexOf(each)).find((each) => each >= 0) : undefined;
  if (game.held !== index) return;
  if (under !== undefined && under !== index) press(under, true); else letGo();
});

function letGo(quiet) { if (game.held < 0) return; scene.drop(game.held, quiet); game.held = -1; scene.cue([]); draw(); point(); }
function hold(index) {
  if (game.held >= 0) scene.drop(game.held, true);
  game.held = index;
  scene.lift(index);
  const cues = [];
  let mix = "", empty = false;
  game.glasses.forEach((each, to) => {
    const pour = pourOf(game.glasses, index, to);
    if (!pour) return;
    if (each.water === "") { if (empty || topRun(game.glasses[index]) === game.glasses[index].water.length && each.holds !== CUP) return; empty = true; cues.push({ index: to, colour: "W", soft: true }); return; }
    if (pour.mix) mix ||= pour.mix;
    cues.push({ index: to, colour: pour.mix || pour.colour, mix: Boolean(pour.mix), from: pour.colour, under: each.water.at(-1) });
  });
  if (cues.length === 0) game.glasses.forEach((each, to) => { if (cues.length === 0 && pourOf(game.glasses, index, to)) cues.push({ index: to, colour: "W", soft: true }); });
  scene.cue(cues);
  if (mix && !met(`mix_${mix}`)) tell(`mix_${mix}`);
  draw();
}

function press(index, dropped = false) {
  if (!game || state() !== "play") return;
  const { glasses, held } = game;
  if (looking?.shown) write("");
  if (held === index) return letGo();
  if (held < 0) {
    if (glasses[index].water === "" || sealed(glasses[index])) return scene.hop(index);
    return hold(index);
  }
  const pour = pourOf(glasses, held, index);
  if (pour) { if (drag) drag.poured = true; return make(held, index, pour); }
  scene.refuse(index);
  const room = glasses[index].holds - glasses[index].water.length;
  const top = glasses[held].water.at(-1), under = glasses[index].water.at(-1), blended = "RYB".includes(top) !== "RYB".includes(under) && ["O", "G", "P"].find((each) => each === top || each === under);
  const why = sealed(glasses[index]) ? "sealed" : room === 0 ? "no_room" : blended ? "blended" : "same";
  if (game.kind === "way" && game.number <= 5 && !full() || !met(`not_${why}`)) { write(say(`line.${why}`, { color: say(`color.${blended}`) }), { stays: 5000 }); meet(`not_${why}`); }
  if (dropped) return letGo();
  if (sealed(glasses[index])) return;          // what is held stays held

  hold(index);        // most who press another glass mean to take that one instead
}

function make(from, to, pour) {
  const after = poured(game.glasses, from, to, pour);
  game.held = -1;
  game.glasses = after; game.trail.push(after); game.pours.push(from, to); game.moves++;
  scene.cue([]);
  scene.pour({ from, to, ...pour, after: { to: after[to], sealed: sealed(after[to]) }, landed: beadsAt(game, after) });
  if (pour.mix) { meet(`mix_${pour.mix}`); if ($("line").dataset.text) lineTimer = setTimeout(() => { if ($("line").dataset.text === say(`line.mix_${pour.mix}`)) write(""); }, 3500); }
  else if (!["beads", "beads_short", "cup", "tall"].some((each) => $("line").dataset.text === say(`line.${each}`)) || game.moves > 3) hush();
  const over = solved(after);
  if (over) finish(); else { keep.save(game.kind, game.puzzle, [...game.pours], game.hinted); draw(); look(); point(); }
}

function undo() {
  if (!game || state() !== "play" || steps() === 0) return;
  if (game.held >= 0) letGo(true);
  const to = game.pours.pop(), from = game.pours.pop();
  game.trail.pop();
  const before = game.glasses = game.trail.at(-1);
  scene.unpour({ from, to, before: { from: before[from], to: before[to] }, colour: before[from].water.at(-1), quick: game.quick, landed: beadsAt(game, before), inTurn: game.quick > 1 });
  keep.save(game.kind, game.puzzle, [...game.pours], game.hinted);
  write(""); draw(); look(); point();
}
function again() {
  if (!game || state() !== "play" || steps() === 0) return;
  game.pours = []; game.trail.length = 1; game.glasses = game.trail[0]; game.held = -1;
  scene.cue([]); scene.set(game.glasses); beadsAt(game, game.glasses)();
  keep.save(game.kind, game.puzzle, [], game.hinted);
  write(""); draw(); look(); point();
}

// ————— the lantern: is there still a way from here?
let looking = null, calls = 0;
const stopLooking = () => { if (looking) looking.over = true; looking = null; clearTimeout(calls); $("lamp").classList.remove("calls"); };
const anyPour = (glasses) => glasses.some((a, from) => glasses.some((b, to) => pourOf(glasses, from, to) && !(b.water === "" && a.holds === b.holds && topRun(a) === a.water.length)));
function look() {
  stopLooking();
  const here = looking = { over: false }, now = game;
  const call = () => {
    if (here.over || game !== now) return;
    if (!full() && learned < 5 && now.number < 5) return;
    if ($("lamp").hidden) { now.lampMet = true; draw(); layout(); tell("lamp"); }
    $("lamp").classList.add("calls");
  };
  const stuck = !anyPour(now.glasses);
  if (stuck) write(say("line.stuck"));
  if (stuck) calls = setTimeout(call, 500);
  else calls = setTimeout(async () => {
    const wait = now.kind === "way" && now.number === 5 && !full() ? 28000 : 0;
    const found = await solve(now.glasses, { stopped: () => here.over });
    if (!found || here.over) return;
    here.found = found;
    // Whoever stays, or goes on for four pours more, is told that there is no way left.
    if (!found.dead) now.deadAt = undefined; else now.deadAt = Math.min(now.deadAt ?? Infinity, now.trail.length);
    // Later on, seeing that is a part of the puzzle: the lantern waits to be asked.
    if (found.dead && now.kind === "way" && now.number <= 30) calls = setTimeout(call, now.trail.length - now.deadAt >= 4 ? 200 : 11000); else if (wait) calls = setTimeout(call, wait);
  }, 350);
}
async function lamp() {
  if (!game || state() !== "play") return;
  if (game.held >= 0) letGo(true);
  $("lamp").classList.remove("calls");
  const now = game, here = looking ?? { over: false };
  learn(Math.max(learned, Math.min(5, learned)));
  if (!here.found) write(say("line.looking"));
  here.found ??= await solve(now.glasses, { stopped: () => here.over });
  if (here.over || game !== now) return;
  here.shown = true;
  if (here.found?.found) {
    if (now.kind === "day") return write(say("line.alive"), { stays: 5000 });
    now.hinted = true; keep.save(now.kind, now.puzzle, [...now.pours], true);
    const [from, to] = here.found.found[0];
    scene.cue([{ index: from, colour: now.glasses[from].water.at(-1) }, { index: to, colour: now.glasses[from].water.at(-1) }]);
    return write(say(full() || now.number >= 8 ? "line.hint" : "line.hint_plain"), { stays: 7000 });
  }
  if (!here.found?.dead) return write(say("line.unsure"), { stays: 5000 });
  // The last place there was a way from: once it is lost, it is lost for good.
  let low = 0, high = now.trail.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1, found = await solve(now.trail[middle], { stopped: () => here.over });
    if (here.over || game !== now) return;
    if (found?.dead) high = middle; else low = middle;
  }
  const count = now.trail.length - 1 - low;
  for (const line of $("beads").children) line.classList.toggle("missed", line.classList.contains("short"));
  write(say("line.dead", { count }), { press: say("line.go_back"), does: () => { if (game === now && !here.over) goBack(count); } });
}
function goBack(count) {
  game.quick = Math.max(1.01, count * 0.33);          // however far back, in a second
  for (let turn = 0; turn < count; turn++) undo();
  game.quick = 1;
}

// ————— the end of one
function finish() {
  const now = game, count = steps(), lights = Math.min(now.hinted ? 2 : 3, lightsOf(count, now.fewest));      // the third light is one's own
  stopLooking();
  const before = now.kind === "way" ? lightsBy().get(now.number) : standing()?.days?.find((each) => each.day === now.puzzle);
  keep.finish({ kind: now.kind, puzzle: now.puzzle, pours: [...now.pours], ...(now.kind === "way" ? { fewest: now.fewest, hinted: now.hinted } : {}) });
  if (now.kind === "way" && standing()) {
    const others = standing().solved.filter(([number]) => number !== now.number);
    standing().solved = [[now.number, Math.min(count, before?.pours ?? count), Math.max(lights, before?.lights ?? 0)], ...others];
  }
  const taught = now.lesson && !full();
  if (now.kind === "way" && now.number <= all) learn(Math.max(learned, now.number));
  draw(); write("");
  $("lamp").classList.remove("calls"); $("beads").classList.add("away"); if (lights === 3) scene.expect("rose");
  const wait = () => { if (game !== now) return; if (scene.busy()) return void setTimeout(wait, 60); scene.finale({ lights, day: now.kind === "day" }); now.ending = () => { now.ending = null; if (game === now) showEnd(now, count, lights, before, taught); }; setTimeout(() => now.ending?.(), taught && now.number < 7 ? (lights === 3 ? 2200 : 800) : [0, 900, 1400, 3000][lights]); };
  setTimeout(wait, 200);
}
function showEnd(now, count, lights, before, taught) {
  body.dataset.state = "end";
  const plain = taught && now.number < 7;
  $("lights").hidden = plain; $("fewest").hidden = plain;
  [...$("lights").children].forEach((each, index) => { each.style.setProperty("--at", index); each.classList.remove("on"); void each.offsetWidth; each.classList.toggle("on", index < lights); });
  $("result").textContent = plain ? say(`solved_plain_${(now.number - 1) % 3 + 1}`) : say("solved", { pours: count });
  $("fewest").textContent = count <= now.fewest ? say(now.hinted ? "fewest_hinted" : "fewest_yes") : before && before.pours < count ? say("fewest_before", { pours: before.pours, fewest: now.fewest }) : say("fewest_is", { fewest: now.fewest });
  if (now.kind === "way" && now.number === all && taught) $("fewest").textContent += ` ${say("line.today")}`;
  $("better").hidden = plain || count <= now.fewest; $("better").textContent = say("better");
  $("next").textContent = say(now.kind === "day" ? "to_home" : now.number === all && taught ? "see_today" : "next");
  $("places").replaceChildren();
  $("end").hidden = false; $("tools").hidden = true;
  show();
  layout();
  $("next").focus({ preventScroll: true });
  // Each light comes from a glass that was filled.
  if (!plain) setTimeout(() => [...$("lights").children].slice(0, lights).forEach((each, index) => { const { left, top, width, height } = each.getBoundingClientRect(); scene.send(index * 2, left + width / 2, top + height / 2, 220 * index); }), 160);
}
function onward() {
  if (game.kind === "day" || game.number === all && learned === all && !met("today")) { if (game.kind !== "day") meet("today"); return visit(""); }
  let number = game.number + 1;
  if (full()) { const done = lightsBy(); while (done.has(number)) number++; }
  visit(`way/${number}`);
}

// ————— the sheets
const dateOf = (day) => new Date(`${day}T00:00:00Z`);
const written = (day, how) => new Intl.DateTimeFormat(language, { ...how, timeZone: "UTC" }).format(dateOf(day));
const weekdayOf = (day) => (dateOf(day).getUTCDay() + 6) % 7;
const lightOf = (each) => lightsOf(each.pours, each.fewest);
let sheetNow = "", monthBack = 0, chosen = "", tab = "today", page = 0;
function sheet(which) {
  sheetNow = which;
  for (const each of ["shelf", "ranks", "settings", "puzzles"]) $(`sheet-${each}`).hidden = each !== which;
  $("sheet-name").textContent = say(which);
  $("sheet").hidden = false; $("sheet").scrollTop = 0;
  monthBack = 0; chosen = ""; page = Math.floor((nextNumber() - 1) / 50);
  drawSheet();
}
function drawSheet() {
  if ($("sheet").hidden || !standing()) return;
  ({ shelf: drawShelf, ranks: drawRanks, settings: drawSettings, puzzles: drawNumbers })[sheetNow]();
}
function drawShelf() {
  const { days, day, solved: numbers } = standing(), today = dateOf(day.day);
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - monthBack, 1)), long = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const name = (at) => `${first.toISOString().slice(0, 8)}${String(at).padStart(2, "0")}`;
  $("month").textContent = written(name(1), { year: "numeric", month: "long" });
  $("later").disabled = monthBack === 0;
  $("earlier").disabled = !days.some((each) => each.day < name(1));
  const by = new Map(days.map((each) => [each.day, each]));
  const boxes = [];
  for (let at = 0; at < 7; at++) { const head = document.createElement("div"); head.className = "week"; head.textContent = written(`2026-12-${21 + at}`, { weekday: "narrow" }); boxes.push(head); }
  for (let at = 0; at < weekdayOf(name(1)); at++) boxes.push(document.createElement("div"));
  for (let at = 1; at <= long; at++) {
    const which = name(at), had = by.get(which), box = document.createElement("button"), small = document.createElement("small");
    small.textContent = at; box.className = `${which === day.day ? "today " : ""}${which === chosen ? "chosen" : ""}`;
    if (had) { const bottle = document.createElement("i"); bottle.className = "bottle"; box.append(bottle); requestAnimationFrame(() => drawBottle(bottle, { weekday: weekdayOf(which), colour: had.colour, lights: lightOf(had) })); box.addEventListener("click", () => { chosen = which; drawShelf(); }); }
    else if (which === day.day) box.addEventListener("click", () => visit("day")); else box.tabIndex = -1;
    box.ariaLabel = `${written(which, { month: "long", day: "numeric" })}${had ? `, ${say("mon", had)}` : ""}`;
    box.append(small); boxes.push(box);
  }
  $("days").replaceChildren(...boxes);
  const had = by.get(chosen);
  $("day-note").textContent = had ? say(had.pours <= had.fewest ? "day_best" : "day_pours", { date: written(chosen, { month: "long", day: "numeric" }), ...had }) : days.length ? "" : say("day_none");
  $("own").replaceChildren(...[["own_days", days.length], ["own_best", days.filter((each) => each.pours <= each.fewest).length], ["own_solved", numbers.length]].map(([key, count]) => {
    const box = document.createElement("div"), term = document.createElement("dt"), value = document.createElement("dd"); term.textContent = say(key); value.textContent = count; box.append(value, term); return box;
  }));
}
const untilNext = () => { const left = Math.max(60, now24 - performance.now() / 1000); return left >= 3600 ? say("hours", { count: Math.round(left / 3600) }) : say("minutes", { count: Math.ceil(left / 60) }); };
let now24 = 0, nextOf = null;        // when the next day's puzzle comes, by this screen's own clock
function drawRanks() {
  const now = standing(), list = now[tab], { yesterday, days, day } = now;
  for (const each of ["today", "week"]) $(`tab-${each}`).ariaSelected = String(each === tab);
  $("rank-note").textContent = say(`${tab}_rank_note`);
  drawRanking($("ranking"), list, say);
  $("next-in").textContent = say("next_in", { time: untilNext() });
  $("rank-few").textContent = list.count === 0 ? say("rank_empty") : list.count === 1 && list.mine ? say("rank_alone") : "";
  const before = days.find((each) => each.day === new Date(dateOf(day.day) - 864e5).toISOString().slice(0, 10));
  $("yesterday").textContent = before ? say("yesterday_mine", { pours: before.pours, best: yesterday.best, fewest: yesterday.fewest }) : yesterday.count ? say("yesterday_least", yesterday) : "";
}
function drawSettings() {
  $("patterns").checked = standing().patterns; $("nameless").checked = standing().nameless;
  if ($("how").children.length) return;
  const tube = (x, water, top = 8) => `<path d="M${x} ${top}v32a7 7 0 0 0 14 0v-32"/>${water.map(([colour, from, to]) => `<path d="M${x + 7} ${from}v${to - from}" stroke="#${HUES[colour].toString(16).padStart(6, "0")}" stroke-width="9" stroke-linecap="butt"/>`).join("")}`;
  const drawings = [tube(6, [["A", 24, 43]]) + tube(54, []) + '<path d="M28 14c8-7 14-7 20-1M48 8v6h-6"/>', tube(6, [["K", 24, 43]]) + tube(31, [["K", 32, 43], ["K", 20, 30]]) + tube(56, []), tube(6, [["B", 30, 43]]) + tube(30, [["Y", 30, 43]]) + tube(56, [["G", 18, 43]]) + '<path d="M22 28h6M25 25v6M47 26h6M47 30h6"/>', tube(18, [["P", 11, 43]]) + tube(46, []) + '<path d="M20 5h10"/>', `<circle cx="20" cy="22" r="11" stroke="#1f5cff" stroke-width="4"/><circle cx="20" cy="22" r="5" fill="#1f5cff" stroke="none"/><path d="M16 43h8"/><circle cx="54" cy="22" r="11" opacity=".3" stroke-width="4"/><path d="M54 11a11 11 0 0 1 0 22" stroke="#1fc46a" stroke-width="4"/><circle cx="54" cy="22" r="5" fill="#1fc46a" stroke="none"/>`];
  $("how").replaceChildren(...["how_pour", "how_same", "how_mix", "how_end", "how_beads"].map((key, index) => { const line = document.createElement("li"), text = document.createElement("span"); line.innerHTML = `<svg viewBox="0 0 76 54">${drawings[index]}</svg>`; text.textContent = say(key); line.append(text); return line; }));
  if (matchMedia("(hover: hover)").matches) { const line = document.createElement("li"); line.textContent = say("how_keys"); $("how").append(line); }
}
function drawNumbers() {
  const done = lightsBy(), now = nextNumber();
  $("numbers-before").disabled = page === 0;
  $("numbers").replaceChildren(...Array.from({ length: 50 }, (_, index) => {
    const number = page * 50 + index + 1, had = done.get(number), box = document.createElement("button"), small = document.createElement("small");
    small.textContent = "●".repeat(had?.lights ?? 0); box.append(String(number), small); box.classList.toggle("now", number === now);
    // A solved one is a piece of stained glass.
    if (had) { box.classList.add("glass"); box.style.setProperty("--c", `#${Object.values(HUES)[number * 5 % 8].toString(16).padStart(6, "0")}`); box.style.setProperty("--lit", `${26 + had.lights * 16}%`); }
    box.ariaLabel = `${say("way_name", { number })}${had ? `, ${had.lights}/3` : ""}`; box.addEventListener("click", () => visit(`way/${number}`)); return box;
  }));
}

// ————— all that follows what the worker told
function show() {
  const now = standing(), { waiting, trouble, refused } = keep.told;
  $("note").textContent = !scene.works ? say("too_old") : refused ? say("refused") : trouble && (waiting.length || game) ? say("waiting") : trouble && !now ? say("unreached") : "";
  if (now) {
    if (nextOf !== now) { nextOf = now; now24 = performance.now() / 1000 + (now.next ?? 0); }
    learned = Math.max(learned, now.learned);
    scene.patterns(now.patterns);
    $("elsewhere").hidden = !now.elsewhere;
    if (unsettled && !trouble) { unsettled = false; settle(); }
  }
  if (state() === "home") {
    const newcomer = !full();
    $("start").hidden = !newcomer || !now && !trouble; $("menu").hidden = newcomer || !now;
    $("know").hidden = learned > 0; $("begin").firstChild.textContent = say(learned > 0 ? "go_on" : "begin");
    // Whoever has just learned it goes on with the numbered ones first; the day's can be hard.
    $("menu").classList.toggle("fresh", Boolean(now) && now.days.length === 0 && nextNumber() <= 25 && learned < 100);
    // Once the day's is solved, what is left to do is the other one.
    $("menu").classList.toggle("done", Boolean(now) && now.days[0]?.day === now.day.day && !now.games.day?.pours.length);
    if (now && !newcomer) {
      const had = now.days.find((each) => each.day === now.day.day), going = now.games.day?.puzzle === now.day.day && now.games.day.pours.length > 0;
      $("today-note").textContent = going ? say("today_going") : had ? say(had.pours <= had.fewest ? "today_best" : "today_done", had) : say("today_new");
      drawBottle($("today-bottle"), { weekday: weekdayOf(now.day.day), colour: had?.colour ?? "W", lights: had ? lightOf(had) : 0 });
      const number = nextNumber();
      $("way-number").textContent = number; $("way-name").textContent = say("way_name", { number });
      $("way-note").textContent = now.games.way?.pours.length ? say("way_going") : say(`sort.${sortOf(read(numbered(number).start))}`);
    }
  }
  if (state() === "end" && game?.kind === "day" && now && !waiting.length) {
    const { today } = now;
    if (today.mine) {
      $("fewest").textContent = today.count > 1 ? say("place", { place: today.mine.place, count: today.count }) : $("fewest").textContent;
      if (today.count > 1) { const had = $("places").children.length; drawRanking($("places"), today, say, { most: 3 }); if (!had) layout(); }
    }
  }
  drawSheet();
}

// ————— buttons and keys
$("begin").addEventListener("click", () => visit(`way/${nextNumber()}`));
$("know").addEventListener("click", () => { learn(100); show(); layout(); });
$("home").addEventListener("click", () => visit(""));
$("which").addEventListener("click", () => { if (game?.kind === "way" && full()) visit("puzzles"); });
$("today").addEventListener("click", () => visit("day"));
$("way").addEventListener("click", () => visit(`way/${nextNumber()}`));
for (const each of document.querySelectorAll("[data-go]")) each.addEventListener("click", () => visit(each.dataset.go));
$("close").addEventListener("click", () => visit(""));
$("undo").addEventListener("click", undo); $("again").addEventListener("click", again); $("lamp").addEventListener("click", lamp);
$("next").addEventListener("click", onward);
$("better").addEventListener("click", () => { if (game) { const { kind, number } = game; play(kind, number); } });
$("earlier").addEventListener("click", () => { monthBack++; chosen = ""; drawShelf(); }); $("later").addEventListener("click", () => { monthBack--; chosen = ""; drawShelf(); });
$("numbers-before").addEventListener("click", () => { page--; drawNumbers(); }); $("numbers-after").addEventListener("click", () => { page++; drawNumbers(); });
for (const each of ["today", "week"]) $(`tab-${each}`).addEventListener("click", () => { tab = each; drawRanks(); });
const hear = (yes) => { $("sound").checked = yes; $("hear").setAttribute("aria-pressed", String(yes)); sound.turn(yes); if (yes) sound.play("seal", { colour: "G", order: 1 }); void remember("sound", yes); };
$("sound").addEventListener("change", ({ target }) => hear(target.checked));
$("hear").addEventListener("click", () => hear(!$("sound").checked));
for (const each of ["patterns", "nameless"]) $(each).addEventListener("change", async ({ target }) => {
  const now = standing(), was = now[each]; now[each] = target.checked; scene.patterns(now.patterns);
  try { await keep.settings(settings()); } catch { standing()[each] = was; show(); }
});
let sure = 0;
const unsure = () => { clearTimeout(sure); sure = 0; $("clear").classList.remove("sure"); $("clear").textContent = say("clear"); };
$("clear").addEventListener("click", async () => {
  if (!sure) { sure = setTimeout(unsure, 4000); $("clear").classList.add("sure"); $("clear").textContent = say("clear_sure"); return; }
  unsure();
  try { await keep.clear(); } catch { $("note").textContent = say("unreached"); }
});
$("here").addEventListener("click", async () => { try { await keep.open(); place(opened); } catch { show(); } });

let focusAt = -1;
addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === "Escape") {
    if (!$("sheet").hidden) return visit("");
    if (game?.held >= 0) return letGo();
    if (state() !== "home") visit("");
    return;
  }
  if (!$("sheet").hidden || state() !== "play") return;
  const buttons = [...$("glasses").children];
  const index = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"].indexOf(event.code);
  if (index >= 0 && index < buttons.length) { body.classList.add("keys"); event.preventDefault(); if (!event.repeat) press(index); return; }
  if (event.code.startsWith("Arrow")) {
    body.classList.add("keys"); event.preventDefault();
    focusAt = buttons.indexOf(document.activeElement); const half = scene.rows() === 1 ? buttons.length : Math.ceil(buttons.length / 2);
    const to = focusAt < 0 ? 0 : { ArrowLeft: focusAt - 1, ArrowRight: focusAt + 1, ArrowUp: focusAt - half, ArrowDown: focusAt + half }[event.code];
    buttons[Math.max(0, Math.min(buttons.length - 1, to))]?.focus(); return;
  }
  if (event.repeat && event.code !== "KeyZ") return;
  if (event.code === "KeyZ" || event.code === "Backspace") { event.preventDefault(); undo(); } else if (event.code === "KeyR") again(); else if (event.code === "KeyH") void lamp();
});
$("line").setAttribute("aria-live", "polite");
document.addEventListener("visibilitychange", () => { sound.hush(document.hidden); if (!document.hidden) { if (state() !== "play") void keep.look(); } });
addEventListener("resize", () => layout());

// ————— opening
let ready = false;
dress();
say = await words();
language = root.lang || "en";
for (const each of document.querySelectorAll("[data-say]")) each.textContent = say(each.dataset.say);
for (const each of document.querySelectorAll("[data-say-label]")) each.ariaLabel = say(each.dataset.sayLabel);
unsure();
scene.start();
new ResizeObserver(() => layout()).observe($("foot"));
metBefore = new Set((await recall("met")) ?? []);
if (await recall("sound")) { $("sound").checked = true; $("hear").setAttribute("aria-pressed", "true"); addEventListener("pointerdown", () => sound.turn(true), { once: true }); }
if (!opened) home();      // who comes to a place in it goes straight there
const began = keep.begin().catch(() => {});
const begun = () => { if (!ready) { ready = true; if (opened || state() === "opening") place(opened); else { show(); layout(); } } };
void Promise.all([began, scene.works ? scene.ready(4000) : null]).then(begun);
void scene.ready(1500).then(() => { root.dataset.ready = ""; });
