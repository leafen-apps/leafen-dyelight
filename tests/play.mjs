// Plays the app in a browser as a person would, for the tests and for looking:
// it presses the glasses, by the solver's way or by a way of its own.
import { createRequire } from "node:module";
import { pourOf, poured, read, solved } from "../ui/rules.js";
import { solveNow } from "../ui/solve.js";

export const { chromium } = createRequire(import.meta.url)("playwright");
export const launch = () => chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

export async function openApp(browser, address, { person = "dana", language = "en", theme = "dark", phone = true, open = "", viewport, scale = 1, video } = {}) {
  const context = await browser.newContext({ viewport: viewport ?? (phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }), hasTouch: phone, isMobile: phone, deviceScaleFactor: scale, colorScheme: theme, ...(video ? { recordVideo: video } : {}) });
  const page = await context.newPage(), problems = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("console", (line) => { if (line.type() === "error" && !/ERR_FAILED|CORS|404/.test(line.text())) problems.push(line.text()); });
  await page.route("**/ui/app.js", async (route) => {      // the game is looked at, never touched
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: `${await answer.text()}\nglobalThis.seen = () => ({ state: state(), glasses: game?.glasses, trail: game?.trail.length, pours: game?.pours, number: game?.number, kind: game?.kind, puzzle: game?.puzzle, fewest: game?.fewest, learned, busy: scene.busy(), dead: looking?.found?.dead });` });
  });
  await page.goto(`${address}?person=${person}&language=${language}&open=${encodeURIComponent(open)}&theme=${theme}`);
  const frame = page.frames()[1];
  await frame.waitForFunction(() => globalThis.seen && (seen().state === "play" || document.querySelector("#start:not([hidden]), #menu:not([hidden])")), null, { timeout: 20000 });
  const seen = () => frame.evaluate(() => seen());
  const glass = async (index) => {
    const box = await frame.locator("#glasses button").nth(index).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height * 0.55;
    if (phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  };
  const pour = async (from, to, pause = 160) => { await glass(from); await page.waitForTimeout(pause); await glass(to); };
  const press = (selector) => (phone ? frame.tap(selector) : frame.click(selector));
  /** Solves what is on the screen; `after(step)` is run after each pour. */
  const finish = async ({ pause = 420, after = async () => {}, upTo = Infinity } = {}) => {
    const way = solveNow((await seen()).glasses, { most: 200000 }).found;
    let step = 0;
    for (const [from, to] of way.slice(0, upTo)) { await pour(from, to); await page.waitForTimeout(pause); await after(++step); }
    return way.length;
  };
  const until = (state) => frame.waitForFunction((wanted) => seen().state === wanted, state, { timeout: 20000 });
  return { context, page, frame, problems, seen, glass, pour, press, finish, until, close: () => context.close() };
}
export { pourOf, poured, read, solved, solveNow };
