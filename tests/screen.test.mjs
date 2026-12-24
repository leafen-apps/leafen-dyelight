// The screen in a browser, with tests/page.html around it and the built worker behind.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { numbered } from "../ui/levels.js";
import { launch, openApp, pourOf, poured, read, solveNow } from "./play.mjs";
import { serve } from "./serve.mjs";

let here, browser;
before(async () => { here = await serve(0, { people: Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`p${index}`, `P${index}`])) }); browser = await launch(); });
after(async () => { await browser?.close(); here?.server.close(); });
const open = (person, more) => openApp(browser, here.address, { person, ...more });
const kept = async (person) => (await here.run("look", {}, person)).output;
const knows = (person) => here.run("settings", { learned: 100 }, person);
const soon = async (does, what) => { for (let turn = 0; turn < 160; turn++) { if (await does()) return; await new Promise((on) => setTimeout(on, 150)); } assert.fail(what); };

test("someone new presses once, and has the first two puzzles solved without a word to read", async () => {
  const app = await open("p0");
  assert.equal(await app.frame.locator("button:visible").count(), 2);      // begin, and the small one for who knows
  await app.press("#begin"); await app.until("play");
  assert.equal(await app.frame.textContent("#line"), "");
  assert.equal(await app.frame.locator("#tools button:visible, #beads:visible, #count:visible").count(), 0);
  await app.finish(); await app.until("end"); await app.press("#next");
  await app.frame.waitForFunction(() => seen().number === 2);
  await app.finish(); await app.until("end");
  await soon(async () => (await kept("p0")).learned === 2, "what was learned is kept");
  assert.deepEqual(app.problems, []);
  await app.close();
});

test("a puzzle half done on a phone goes on at a desk, and the phone stops", async () => {
  await knows("p1");
  const phone = await open("p1", { open: "day" });
  await phone.finish({ upTo: 4 });
  const { pours } = await phone.seen();
  await soon(async () => (await kept("p1")).games.day?.pours.length === pours.length, "the pours are kept");
  const desk = await open("p1", { phone: false, open: "day" });
  assert.deepEqual((await desk.seen()).pours, pours);
  await desk.finish({ pause: 250 }); await desk.until("end");
  await soon(async () => (await kept("p1")).today.count >= 1, "ranked");
  await phone.pour(0, 1).catch(() => {}); await phone.press("#undo").catch(() => {});
  await phone.frame.waitForSelector("#elsewhere:not([hidden])");
  await phone.press("#here");
  await phone.frame.waitForSelector("#elsewhere", { state: "hidden" });
  assert.deepEqual([...phone.problems, ...desk.problems], []);
  await phone.close(); await desk.close();
});

test("a game goes on while the connection is gone, and is saved when it is back", async () => {
  await knows("p2");
  const app = await open("p2", { open: "way/12" });
  await app.page.evaluate(() => { window.cut = true; });
  await app.finish({ pause: 250 }); await app.until("end");
  await app.frame.waitForFunction(() => document.getElementById("note").textContent.includes("No connection"));
  assert.equal((await kept("p2")).solved.length, 0);
  await app.page.evaluate(() => { window.cut = false; });
  await soon(async () => (await kept("p2")).solved.length === 1, "saved when it is back");
  await app.close();
});

test("pours made while cut off are there at the next opening", async () => {
  await knows("p3");
  const app = await open("p3", { open: "way/30" });
  await app.page.evaluate(() => { window.cut = true; });
  await app.finish({ upTo: 3 });
  const { pours } = await app.seen();
  await app.page.waitForTimeout(900);
  await app.page.reload();
  const frame = app.page.frames()[1];
  await frame.waitForFunction(() => globalThis.seen?.().state === "play");
  assert.deepEqual((await frame.evaluate(() => seen())).pours, pours);
  await soon(async () => (await kept("p3")).games.way?.pours.length === pours.length, "and on the server");
  await app.close();
});

test("the lantern takes one back to where there was a way", async () => {
  await knows("p4");
  // A puzzle that two careless pours are enough to spoil.
  const spoil = (glasses, deep) => { for (let from = 0; from < glasses.length; from++) for (let to = 0; to < glasses.length; to++) { const pour = pourOf(glasses, from, to); if (!pour) continue; const next = poured(glasses, from, to, pour); if (solveNow(next, { most: 2000 }).dead) return [[from, to]]; if (deep > 0) { const more = spoil(next, deep - 1); if (more) return [[from, to], ...more]; } } return null; };
  let number = 111, wrong;
  while (!(wrong = spoil(read(numbered(number).start), 1))) number++;
  const app = await open("p4", { open: `way/${number}` });
  for (const [from, to] of wrong) { await app.pour(from, to); await app.page.waitForTimeout(250); }
  const { glasses } = await app.seen();
  assert.equal(solveNow(glasses).dead, true);
  await app.press("#lamp");
  await app.frame.waitForSelector("#line button"); await app.press("#line button");
  await app.page.waitForTimeout(300);
  assert.ok(solveNow((await app.seen()).glasses).found);
  await app.finish({ pause: 200 }); await app.until("end");
  assert.deepEqual(app.problems, []);
  await app.close();
});

test("at a desk it is played by keys alone, undone and begun again", async () => {
  await knows("p5");
  const app = await open("p5", { phone: false, open: "way/11" });
  await app.frame.focus("#home");
  const [[from, to]] = solveNow((await app.seen()).glasses).found, keys = "1234567890-=";
  await app.page.keyboard.press(keys[from]); await app.page.keyboard.press(keys[to]);
  assert.deepEqual((await app.seen()).pours, [from, to]);
  await app.page.keyboard.press("z"); assert.deepEqual((await app.seen()).pours, []);
  await app.page.keyboard.press(keys[from]); await app.page.keyboard.press(keys[to]); await app.page.keyboard.press("r");
  assert.deepEqual((await app.seen()).pours, []);
  await app.page.keyboard.press("Escape"); await app.until("home");
  await app.close();
});

test("a glass is dragged onto another", async () => {
  await knows("p6");
  const app = await open("p6", { phone: false, open: "way/14" });
  const [[from, to]] = solveNow((await app.seen()).glasses).found;
  const at = async (index) => { const box = await app.frame.locator("#glasses button").nth(index).boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  await app.page.mouse.move(...await at(from)); await app.page.mouse.down(); await app.page.mouse.move(...await at(to), { steps: 8 }); await app.page.mouse.up();
  assert.deepEqual((await app.seen()).pours, [from, to]);
  await app.close();
});

test("a name is left out, and records are deleted by a second press", async () => {
  await knows("p7");
  const app = await open("p7", { open: "way/10" });
  await app.finish({ pause: 200 }); await app.until("end");
  await soon(async () => (await kept("p7")).solved.length === 1, "solved");
  await app.press("#home"); await app.press("[data-go=settings]");
  await app.press("#nameless"); await soon(async () => (await kept("p7")).nameless, "nameless");
  await app.press("#clear"); assert.equal((await kept("p7")).solved.length, 1);
  await app.press("#clear"); await soon(async () => (await kept("p7")).solved.length === 0, "deleted");
  await app.close();
});

for (const viewport of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 844, height: 390 }, { width: 1280, height: 800 }, { width: 1920, height: 1080 }]) test(`at ${viewport.width} by ${viewport.height} nothing is wider than the screen or over another, and what is pressed is 44 pixels or more`, async () => {
  await knows("p8");
  for (const place of ["", "day", "way/600", "shelf", "ranks", "settings", "puzzles"]) {
    const app = await open("p8", { phone: false, viewport, open: place });
    await app.page.waitForTimeout(250);
    const found = await app.frame.evaluate(() => {
      const shown = [...document.querySelectorAll("button")].filter((each) => each.checkVisibility() && (document.getElementById("sheet").hidden || each.closest("#sheet"))).map((each) => ({ name: each.id || each.ariaLabel || each.textContent, box: each.getBoundingClientRect() }));
      const foot = document.getElementById("foot").getBoundingClientRect(), glasses = [...document.querySelectorAll("#glasses button")].map((each) => each.getBoundingClientRect());
      return { wide: document.documentElement.scrollWidth - innerWidth, small: shown.filter(({ box }) => Math.min(box.width, box.height) < 43.5).map(({ name, box }) => `${name} ${box.width}x${box.height}`),
        out: shown.filter(({ box }) => box.right > innerWidth + 1 || box.left < -1).map(({ name }) => name), over: glasses.filter((box) => box.bottom > foot.top + 24 || box.top < 30).length };
    });
    assert.deepEqual(found, { wide: Math.min(0, found.wide), small: [], out: [], over: 0 }, place);
    await app.close();
  }
});
