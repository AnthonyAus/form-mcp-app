/**
 * The contract, checked as data: what parses, what is ignored, and what is refused — each
 * refusal naming the member at fault.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { parseContract, ContractError, fieldPaths, CONDITION_OPS } from "../src/contract.mjs";

/** The clean minimal contract from the form-dynamic-artifact skill's reference. */
const EXAMPLE = {
  version: 1,
  title: "Example intake",
  message: "A minimal contract.",
  requestedSchema: {
    type: "object",
    properties: {
      name: { type: "string", title: "Your name", minLength: 2 },
      email: { type: "string", title: "Email", format: "email" },
      topic: { type: "string", title: "Topic", enum: ["billing", "technical", "other"] },
      ticket: { type: "string", title: "Ticket / order number" },
      details: { type: "string", title: "Details", format: "textarea" },
    },
    required: ["name", "email", "topic"],
  },
  sections: [
    { id: "main", title: "", fields: ["name", "email", "topic", "ticket", "details"] },
  ],
  conditions: [
    { target: "ticket", visibleIf: { all: [{ field: "topic", op: "equals", value: "technical" }] } },
  ],
};

test("a form-dynamic-artifact example contract parses", () => {
  const parsed = parseContract(structuredClone(EXAMPLE));
  assert.equal(parsed.title, "Example intake");
  assert.equal(parsed.version, 1);
  assert.deepEqual(parsed.fieldPaths, ["name", "email", "topic", "ticket", "details"]);
  assert.equal(parsed.sections.length, 1);
  assert.equal(parsed.conditions.length, 1);
  assert.equal(parsed.conditions[0].target, "ticket");
});

test("an unknown section attribute is ignored, not fatal", () => {
  const contract = structuredClone(EXAMPLE);
  contract.sections[0].collapsible = true;
  contract.sections[0].someFutureAttribute = { nested: "whatever" };
  contract.futureTopLevelMember = "ignored too";
  const parsed = parseContract(contract);
  assert.equal(parsed.sections.length, 1);
  assert.deepEqual(parsed.sections[0].fields, EXAMPLE.sections[0].fields);
});

test("a minimal contract with only requestedSchema parses", () => {
  const parsed = parseContract({
    requestedSchema: {
      type: "object",
      properties: { a: { type: "string" }, b: { type: "number" } },
      required: ["a"],
    },
  });
  assert.deepEqual(parsed.fieldPaths, ["a", "b"]);
  assert.deepEqual(parsed.sections, []);
  assert.deepEqual(parsed.conditions, []);
});

test("nested paths and repeatable rows are collected", () => {
  const parsed = parseContract({
    requestedSchema: {
      type: "object",
      properties: {
        address: { type: "object", properties: { country: { type: "string" } } },
        tags: { type: "array", items: { type: "object", properties: { label: { type: "string" } } } },
      },
    },
  });
  assert.deepEqual(parsed.fieldPaths, ["address", "address.country", "tags", "tags.label"]);
});

test("a schema that is not an object is refused, naming requestedSchema", () => {
  assert.throws(
    () => parseContract({ requestedSchema: "just a string" }),
    (err) => err instanceof ContractError && /requestedSchema/.test(err.message),
  );
});

test("a schema with no properties is refused", () => {
  assert.throws(
    () => parseContract({ requestedSchema: { type: "object" } }),
    (err) => err instanceof ContractError && /no properties/.test(err.message),
  );
});

test("an array property whose items is not an object is refused, naming the property", () => {
  assert.throws(
    () => parseContract({
      requestedSchema: {
        type: "object",
        properties: { tags: { type: "array", items: { type: "string" } } },
      },
    }),
    (err) => err instanceof ContractError && /tags/.test(err.message) && /rows of questions/.test(err.message),
  );
});

test("a condition target that is no field is refused, naming the path", () => {
  assert.throws(
    () => parseContract({
      requestedSchema: EXAMPLE.requestedSchema,
      conditions: [{ target: "nope", visibleIf: { all: [{ field: "topic", op: "equals", value: "x" }] } }],
    }),
    (err) => err instanceof ContractError && /nope/.test(err.message),
  );
});

test("a script-shaped condition is refused and never evaluated", () => {
  const script = "require('child_process').execSync('rm -rf /')";
  assert.throws(
    () => parseContract({
      requestedSchema: EXAMPLE.requestedSchema,
      conditions: [{ target: "ticket", visibleIf: script }],
    }),
    (err) => err instanceof ContractError && /inert condition/.test(err.message),
  );
  // Also refused when dressed as an object with the wrong shape.
  assert.throws(
    () => parseContract({
      requestedSchema: EXAMPLE.requestedSchema,
      conditions: [{ target: "ticket", visibleIf: { eval: script } }],
    }),
    (err) => err instanceof ContractError,
  );
  // And an unknown operator is refused rather than carried.
  assert.throws(
    () => parseContract({
      requestedSchema: EXAMPLE.requestedSchema,
      conditions: [{ target: "ticket", visibleIf: { all: [{ field: "topic", op: "matches", value: ".*" }] } }],
    }),
    (err) => err instanceof ContractError && /op/.test(err.message),
  );
});

test("the operator table is the one the skill writes", () => {
  assert.deepEqual(CONDITION_OPS, [
    "equals", "notEquals", "in", "notIn", "contains", "notContains",
    "gt", "gte", "lt", "lte", "isEmpty", "isFilled",
  ]);
});

test("fieldPaths refuses a primitive-items array with the same message", () => {
  assert.throws(
    () => fieldPaths({ type: "object", properties: { xs: { type: "array" } } }),
    ContractError,
  );
});
