import { test } from "node:test";
import assert from "node:assert/strict";
import { mixMethods } from "../gh44-omnia/mods/gh44-omnia/mixins.js";

test("mixMethods copies a part's methods and getters onto the class", () => {
  class Base { constructor() { this.n = 2; } }
  class Part {
    double() { return this.n * 2; }
    get triple() { return this.n * 3; }
  }
  mixMethods({ target: Base, parts: [Part] });
  const base = new Base();
  assert.equal(base.double(), 4);
  assert.equal(base.triple, 6);
  assert.ok(Object.hasOwn(Base.prototype, "double"));
  assert.equal(Base.prototype.constructor, Base);
});

test("mixMethods throws on a name defined twice", () => {
  class Base { same() {} }
  class Part { same() {} }
  assert.throws(() => mixMethods({ target: Base, parts: [Part] }), /Base\.same is defined twice/);
});
