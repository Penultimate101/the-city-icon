import assert from "node:assert/strict";
import { test } from "node:test";
import { attackLine, damageLine, narrativeLine, otherLine, saveLine } from "../scripts/roll-feed.mjs";

const result = (values) => ({ d20: values.total, modifier: 0, defense: 10, critAt: 20, exceedAt: 15, forceExceed: false, evaded: false, ...values });
const attack = (values) => attackLine({ abilityName: "Cleave", result: values && result(values) }, ["Ghoul"]);

test("attack results follow the numbers on the card", () => {
  assert.equal(attack({ total: 12 }), "🎲 **Cleave** against Ghoul: 12, **hit**");
  assert.equal(attack({ total: 9 }), "🎲 **Cleave** against Ghoul: 9, **miss**");
  assert.equal(attack({ total: 17 }), "🎲 **Cleave** against Ghoul: 17, **hit, exceed**");
  assert.equal(attack({ total: 21 }), "🎲 **Cleave** against Ghoul: 21, **critical hit, exceed**");
  assert.equal(attack({ total: 18, critAt: 18 }), "🎲 **Cleave** against Ghoul: 18, **critical hit, exceed**");
  assert.equal(attack({ total: 12, defense: null }), "🎲 **Cleave** against Ghoul: 12");
  assert.equal(attack({ total: 18, evaded: true }), "🎲 **Cleave** against Ghoul: **evaded**");
  assert.equal(attack(null), "🎲 **Cleave** against Ghoul: **auto-hit**");
});

test("a target's DEF is never in the line", () => {
  assert.doesNotMatch(attack({ total: 12, defense: 11 }), /11/);
});

test("other rolls", () => {
  assert.equal(damageLine({ abilityName: "Cleave", amount: 8, instances: 1, outcome: "hit" }, ["Ghoul"]), "💥 **Cleave** against Ghoul: **8 damage** (hit)");
  assert.equal(damageLine({ abilityName: "Flurry", amount: 2, instances: 3, outcome: "other" }), "💥 **Flurry**: **2 damage**, 3 times");
  assert.equal(narrativeLine({ action: "Sneak", value: "5", outcome: "Success with Cost", dice: ["2", "5"] }), "🎲 **Sneak**: 5, **Success with Cost** (2, 5)");
  assert.equal(saveLine({ title: "Save vs Dazed", total: "7", result: "Failed — Dazed persists." }), "🎲 **Save vs Dazed**: 7, **Failed, Dazed persists.**");
  assert.equal(otherLine({ title: "", rolls: [{ formula: "2d6", total: 7 }] }), "🎲 2d6 = **7**");
});
