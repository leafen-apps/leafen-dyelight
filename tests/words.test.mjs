// Every language Leafen speaks has every word, with its places to fill in and
// the plural forms it takes.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const LANGUAGES = "en ko ja zh-Hans zh-Hant es fr de pt-BR pt-PT it nl sv da nb fi pl cs sk hu ro el hr sr sl bg uk ru ar he fa ur hi bn ta te mr gu kn pa ml ne si vi th id ms fil my km tr az kk uz sw am af ha".split(" ");
const here = new URL("../ui/locales/", import.meta.url);
const flat = (table, before = "") => Object.entries(table).flatMap(([key, value]) => (typeof value === "object" ? flat(value, `${before}${key}.`) : [[before + key, value]]));
const read = (code) => new Map(flat(JSON.parse(readFileSync(new URL(`${code}.json`, here)))));
const english = read("en"), form = /_(zero|one|two|few|many|other)$/;
const places = (text) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(([, name]) => name).sort().join();

test("the words are in all 58 languages, and in no other", () => {
  assert.deepEqual(readdirSync(here).map((name) => name.replace(".json", "")).sort(), [...LANGUAGES].sort());
  const { name, description } = JSON.parse(readFileSync(new URL("../leafen-service-app.json", import.meta.url)));
  for (const each of [name, description]) assert.deepEqual(Object.keys(each).sort(), [...LANGUAGES].sort());
  for (const [code, text] of Object.entries(description)) assert.ok(text.length <= 200, code);
});

for (const code of LANGUAGES) test(`${code} has every word`, () => {
  const words = read(code), forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
  for (const [key, text] of english) {
    if (!form.test(key)) { assert.ok(words.get(key)?.trim(), `lacks ${key}`); assert.equal(places(words.get(key)), places(text), key); continue; }
    if (!key.endsWith("_other")) continue;
    for (const each of forms) {
      const word = words.get(key.replace(form, `_${each}`));
      assert.ok(word?.trim(), `lacks ${key.replace(form, `_${each}`)}`);
      // A form for one number alone may go without it.
      assert.ok(places(word) === places(text) || each !== "other" && places(word) === "", `${key} ${each}`);
    }
  }
  for (const key of words.keys()) assert.ok(english.has(key) || english.has(key.replace(form, "_other")), `${key} is no word of English's`);
});

test("the screen asks for no word there isn't", () => {
  const code = ["../ui/app.js", "../ui/index.html", "../ui/shared/ranking.js"].map((name) => readFileSync(new URL(name, import.meta.url), "utf8")).join("\n");
  const asked = [...code.matchAll(/say\("([\w.]+)"|data-say(?:-label)?="([\w.]+)"/g)].map(([, a, b]) => a ?? b);
  assert.ok(asked.length > 60);
  for (const key of asked) assert.ok(english.has(key) || english.has(`${key}_other`), key);
});
