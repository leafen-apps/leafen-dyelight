// Shared by games, with nothing of this one in it: a ranking as lines, the
// reader's own at the end where it isn't among the first.
export function drawRanking(list, { first, mine }, say, { most = 10, unit = (score) => score } = {}) {
  const shown = first.slice(0, most);
  const rows = mine && !shown.some((each) => each.mine) ? [...shown, { ...mine, apart: true }] : shown;
  list.replaceChildren(...rows.map((each, index) => {
    const line = document.createElement("li");
    const part = (kind, text) => { const span = document.createElement("span"); span.className = kind; span.textContent = text; return span; };
    line.classList.toggle("mine", each.mine);
    line.classList.toggle("apart", each.apart === true);
    line.style.setProperty("--line", index);
    const name = part("name", each.name || say(each.mine ? "you" : "nameless"));
    if (each.mine && each.name) name.append(" ", part("tag", say("you")));
    line.append(part("place", each.place), name, part("score", unit(each.score)));
    return line;
  }));
}
