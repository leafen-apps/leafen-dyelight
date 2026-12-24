// Shared by games, with nothing of this one in it: what a person plays, on its
// way to the server. Each step of a game is saved a moment after it is made; a
// finished one waits here, and in the browser in case the page closes, until
// the server has it.
import { recall, remember, run } from "../leafen.js";

const soonest = 3000, latest = 60000, moment = 600;

export function openKeep({ changed }) {
  let screen = "", opening = null, sending = false, rest = soonest, retry = 0;
  const told = {
    standing: null,     // the worker's last answer
    waiting: [],        // finished games not on the server yet
    trouble: false,     // the last try didn't reach it
    refused: false,     // the worker didn't take the last one
  };
  const unsaved = new Map();        // kind: { kind, puzzle, pours, over: how the server had it }
  let timer = 0;

  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const leave = () => void remember("unsaved", [...unsaved.values()]);
  const heard = (standing) => {
    if (standing.screen) screen = standing.screen;
    told.standing = standing;
    void remember("standing", standing);
  };

  // Makes this the screen that goes on. Another one open somewhere stops.
  const open = () => opening ??= run("open").then((standing) => {
    told.trouble = false;
    // What was played while cut off goes on where the server's is still the one it began from.
    for (const [kind, each] of unsaved) if (!same(standing.games[kind], each.over)) unsaved.delete(kind);
    for (const [kind, { puzzle, pours, hinted }] of unsaved) standing.games[kind] = { puzzle, pours, hinted };
    heard(standing);
    changed();
    void send();
  }).catch((error) => { told.trouble = true; again(); changed(); throw error; }).finally(() => { opening = null; });

  // Tries again after a rest, a longer one each time it was in vain. A step made
  // meanwhile tries at once, and makes no rest longer.
  const again = () => { clearTimeout(retry); retry = setTimeout(() => { rest = Math.min(rest * 2, latest); void (screen ? send() : open().catch(() => {})); }, rest); };

  async function send() {
    if (sending || !screen) return;
    sending = true;
    try {
      while (told.waiting.length > 0) {
        const next = told.waiting[0];
        const answer = await run("finish", { screen, ...next });
        told.waiting = told.waiting.filter((each) => each !== next);
        void remember("waiting", told.waiting);
        told.refused = !answer.kept;
        if (answer.kept) heard(answer.standing);
        changed();
      }
      for (const [kind, each] of [...unsaved]) {
        const { puzzle, pours, hinted } = each;
        const answer = await run("save", { screen, kind, puzzle, pours, hinted });
        if (answer.elsewhere) { unsaved.clear(); leave(); if (told.standing) told.standing.elsewhere = true; changed(); break; }
        if (unsaved.get(kind) === each) unsaved.delete(kind); else if (unsaved.has(kind)) unsaved.get(kind).over = { puzzle, pours, hinted };
        leave();
      }
      const was = told.trouble; told.trouble = false; rest = soonest;
      if (was) changed();
    } catch {
      if (!told.trouble) { told.trouble = true; changed(); }
      again();
    } finally { sending = false; }
    if (!told.trouble && (told.waiting.length || unsaved.size) && !told.standing?.elsewhere) void send();
  }

  const ask = async (action, input) => { heard(await run(action, { screen, ...input })); changed(); };
  addEventListener("online", () => void send());
  addEventListener("pagehide", () => { clearTimeout(timer); void send(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && unsaved.size) { clearTimeout(timer); void send(); } });

  return {
    told, open,
    save(kind, puzzle, pours, hinted = false) {
      const over = unsaved.has(kind) ? unsaved.get(kind).over : told.standing?.games?.[kind] ?? null;
      unsaved.set(kind, { kind, puzzle, pours, hinted, over });
      if (told.standing) told.standing.games[kind] = { puzzle, pours, hinted };
      leave();
      clearTimeout(timer); timer = setTimeout(() => void send(), moment);
    },
    finish(result) {
      unsaved.delete(result.kind); leave();
      if (told.standing) delete told.standing.games[result.kind];
      told.waiting.push(result);
      void remember("waiting", told.waiting);
      return send();
    },
    /** Reads how things stand now, once this screen has opened. */
    look: () => (screen && !told.waiting.length && !unsaved.size ? ask("look").catch(() => {}) : Promise.resolve()),
    settings: (now) => ask("settings", now),
    clear: () => { unsaved.clear(); leave(); return ask("clear"); },
    /** Draws from what the last visit left, then opens. */
    async begin() {
      const [standing, waiting, left] = await Promise.all([recall("standing"), recall("waiting"), recall("unsaved")]);
      if (waiting?.length) told.waiting.unshift(...waiting);
      for (const each of left ?? []) unsaved.set(each.kind, each);
      if (standing) { told.standing = { ...standing, elsewhere: false }; changed(); }
      await open();
    },
  };
}
