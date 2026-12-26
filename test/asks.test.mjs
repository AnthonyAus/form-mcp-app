/**
 * Ask identity: every ask is distinct, carries the contract's title and version when named,
 * and an unnamed contract still gets one.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { createAskStore } from "../src/asks.mjs";

const CONTRACT = (title, version) => ({
  title,
  version,
  requestedSchema: {
    type: "object",
    properties: { name: { type: "string" } },
    required: ["name"],
  },
});

test("two asks in one conversation are distinct and attributed", () => {
  const store = createAskStore();
  const first = store.record(CONTRACT("Round one", 1));
  const second = store.record(CONTRACT("Round two", 2));
  assert.notEqual(first.id, second.id);
  assert.equal(first.title, "Round one");
  assert.equal(first.version, 1);
  assert.equal(second.title, "Round two");
  assert.equal(second.version, 2);
  const listed = store.list();
  assert.equal(listed.length, 2);
  assert.deepEqual(listed.map((a) => a.id), [first.id, second.id]);
});

test("an unnamed contract still gets an identity", () => {
  const store = createAskStore();
  const ask = store.record({
    requestedSchema: { type: "object", properties: { a: { type: "string" } } },
  });
  assert.ok(ask.id, "the ask carries an id the server can report");
  assert.equal(ask.title, undefined);
  assert.equal(ask.version, undefined);
  const state = store.read(ask.id);
  assert.equal(state.askId, ask.id);
});

test("a new ask replaces the open ones", () => {
  const store = createAskStore();
  const first = store.record(CONTRACT("Old", 1));
  store.record(CONTRACT("New", 2));
  assert.equal(store.get(first.id).status, "replaced");
});

test("the store is bounded and retires oldest-first", () => {
  const store = createAskStore({ maxAsks: 3 });
  const a = store.record(CONTRACT("A", 1));
  const b = store.record(CONTRACT("B", 2));
  const c = store.record(CONTRACT("C", 3));
  const d = store.record(CONTRACT("D", 4));
  assert.equal(store.get(a.id).status, "retired");
  assert.equal(store.get(b.id).status, "replaced");
  assert.equal(store.get(c.id).status, "replaced");
  assert.equal(store.get(d.id).status, "open");
  assert.equal(store.list().length, 3);
});

test("a wait is resolved the moment the ask is answered", async () => {
  const store = createAskStore();
  const ask = store.record(CONTRACT("Wait", 1));
  const parked = store.wait(ask.id, { timeoutMs: 5000 });
  store.submit(ask.id, { name: "Ada" });
  const result = await parked;
  assert.equal(result.status, "answered");
  assert.deepEqual(result.answers, { name: "Ada" });
});

test("a wait for a replaced ask ends with the replacement said plainly", async () => {
  const store = createAskStore();
  const ask = store.record(CONTRACT("Gone", 1));
  const parked = store.wait(ask.id, { timeoutMs: 5000 });
  store.record(CONTRACT("Newer", 2));
  const result = await parked;
  assert.equal(result.status, "replaced");
});
