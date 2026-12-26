/**
 * Answer delivery: what is recorded, what is refused, what is dropped — and that nothing
 * touches the disk on the way.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createAskStore } from "../src/asks.mjs";

const CONTRACT = {
  title: "Answers test",
  version: 1,
  requestedSchema: {
    type: "object",
    properties: {
      name: { type: "string", title: "Name" },
      age: { type: "number", title: "Age" },
      topic: { type: "string", enum: ["billing", "technical"] },
      ticket: { type: "string", title: "Ticket" },
    },
    required: ["name", "topic"],
  },
  conditions: [
    { target: "ticket", visibleIf: { all: [{ field: "topic", op: "equals", value: "technical" }] } },
  ],
};

test("answers are held for a live ask and readable after the fact", () => {
  const store = createAskStore();
  const ask = store.record(CONTRACT);
  const result = store.submit(ask.id, { name: "Ada", topic: "billing", age: 36 });
  assert.equal(result.ok, true);
  const state = store.read(ask.id);
  assert.equal(state.status, "answered");
  assert.deepEqual(state.answers, { name: "Ada", topic: "billing", age: 36 });
});

test("nothing is written to disk during a submit", () => {
  const repo = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const snapshot = () =>
    execFileSync("bash", ["-lc", `cd "${repo}" && find . -path ./node_modules -prune -o -path ./.git -prune -o -type f -print | sort`], { encoding: "utf8" });
  const before = snapshot();
  const store = createAskStore();
  const ask = store.record(CONTRACT);
  store.submit(ask.id, { name: "Ada", topic: "billing" });
  const after = snapshot();
  assert.equal(before, after, "no file may appear under the repo when answers are submitted");
});

test("a wrong type is refused with the failing field named", () => {
  const store = createAskStore();
  const ask = store.record(CONTRACT);
  const result = store.submit(ask.id, { name: "Ada", topic: "billing", age: "not a number" });
  assert.equal(result.ok, false);
  assert.match(result.error, /age/);
  assert.equal(store.read(ask.id).status, "open", "nothing is recorded when the answers are refused");
});

test("a missing required value is refused with the failing field named", () => {
  const store = createAskStore();
  const ask = store.record(CONTRACT);
  const result = store.submit(ask.id, { age: 36 });
  assert.equal(result.ok, false);
  assert.match(result.error, /name/);
});

test("a value outside the enum is refused", () => {
  const store = createAskStore();
  const ask = store.record(CONTRACT);
  const result = store.submit(ask.id, { name: "Ada", topic: "gossip" });
  assert.equal(result.ok, false);
  assert.match(result.error, /topic/);
});

test("a second send for an answered ask is refused", () => {
  const store = createAskStore();
  const ask = store.record(CONTRACT);
  store.submit(ask.id, { name: "Ada", topic: "billing" });
  const again = store.submit(ask.id, { name: "Grace", topic: "technical" });
  assert.equal(again.ok, false);
  assert.match(again.error, /already been answered/);
  assert.deepEqual(store.read(ask.id).answers, { name: "Ada", topic: "billing" });
});

test("a send for a replaced ask is refused", () => {
  const store = createAskStore();
  const first = store.record(CONTRACT);
  store.record({ ...CONTRACT, title: "Newer", version: 2 });
  const result = store.submit(first.id, { name: "Ada", topic: "billing" });
  assert.equal(result.ok, false);
  assert.match(result.error, /replaced/);
});

test("a field a condition hid appears in no answer set", () => {
  const store = createAskStore();
  const ask = store.record(CONTRACT);
  // topic is billing, so the ticket condition hides the ticket field.
  store.submit(ask.id, { name: "Ada", topic: "billing", ticket: "should-not-survive" });
  const state = store.read(ask.id);
  assert.deepEqual(state.answers, { name: "Ada", topic: "billing" });
  assert.ok(!("ticket" in state.answers), "the hidden field is dropped from the recorded answers");
});

test("a hidden required field does not block sending", () => {
  const store = createAskStore();
  const contract = {
    requestedSchema: {
      type: "object",
      properties: { a: { type: "string" }, b: { type: "string" } },
      required: ["a", "b"],
    },
    conditions: [{ target: "b", visibleIf: { all: [{ field: "a", op: "equals", value: "yes" }] } }],
  };
  const ask = store.record(contract);
  const result = store.submit(ask.id, { a: "no", b: "" });
  assert.equal(result.ok, true, "b is hidden, so its missing value is not asked for");
});

test("a wait for an unanswered ask ends by saying the form is still open", async () => {
  const store = createAskStore();
  const ask = store.record(CONTRACT);
  const result = await store.wait(ask.id, { timeoutMs: 50 });
  assert.equal(result.status, "timeout");
  assert.match(result.message, /still open/);
  // And the answers are still collected if the person sends later.
  store.submit(ask.id, { name: "Ada", topic: "billing" });
  assert.equal(store.read(ask.id).status, "answered");
});

test("an agent can wait again for the same ask", async () => {
  const store = createAskStore();
  const ask = store.record(CONTRACT);
  const first = await store.wait(ask.id, { timeoutMs: 30 });
  assert.equal(first.status, "timeout");
  const parked = store.wait(ask.id, { timeoutMs: 5000 });
  store.submit(ask.id, { name: "Ada", topic: "billing" });
  const second = await parked;
  assert.equal(second.status, "answered");
});
