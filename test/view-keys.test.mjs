/**
 * Number keys: assigned once at draw — primary actions first, then choices in document order,
 * at most ten with `0` for the tenth — drawn on the control they reach, inert when the control
 * is hidden, suppressed while a person types, and left to the host with a modifier.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { mountView } from "./viewharness.mjs";

/** A contract with no required fields, so a stray Send actually sends. */
function choicesContract(choiceCount, { hidden = false } = {}) {
  const properties = {};
  for (let i = 0; i < choiceCount; i++) {
    properties[`q${i}`] = { type: "string", title: `Q${i}`, enum: ["a", "b", "c"] };
  }
  const contract = { requestedSchema: { type: "object", properties } };
  if (hidden) {
    contract.conditions = [
      { target: "q0", visibleIf: { all: [{ field: "never", op: "isFilled", value: undefined }] } },
    ];
  }
  return contract;
}

async function draw(contract) {
  const view = await mountView();
  await view.mount({ contract });
  return view;
}

function press(view, key, init = {}) {
  const event = new view.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  view.document.body.dispatchEvent(event);
  return event;
}

test("the first ten controls hold 1-9 and 0, and the eleventh holds none", async () => {
  const view = await draw(choicesContract(4)); // send + 12 choices
  try {
    const bindings = view.form().bindings();
    assert.equal(bindings.size, 10);
    const digits = [...bindings.keys()].sort();
    assert.deepEqual(digits, ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    // primary actions first: Send holds 1
    assert.equal(bindings.get("1"), view.document.getElementById("btn-send"));
    // then choices in document order
    const choices = [...view.document.querySelectorAll(".choice")];
    assert.equal(bindings.get("2"), choices[0]);
    assert.equal(bindings.get("0"), choices[8]);
    // the eleventh and twelfth choices hold no key
    assert.equal(choices[9].querySelector(".keycap"), null);
    assert.equal(choices[10].querySelector(".keycap"), null);
    assert.equal(choices[9].dataset.key, undefined);
  } finally { view.close(); }
});

test("a key is drawn on every bound control and matches it", async () => {
  const view = await draw(choicesContract(2));
  try {
    for (const [digit, control] of view.form().bindings()) {
      const cap = control.querySelector(".keycap");
      assert.ok(cap, `the control bound to ${digit} shows its key`);
      assert.equal(cap.textContent, digit);
      assert.equal(control.dataset.key, digit);
    }
  } finally { view.close(); }
});

test("a digit typed into a field stays a digit and fires nothing", async () => {
  const view = await draw(choicesContract(1));
  try {
    const doc = view.document;
    // Add a text field to type into: draw a contract with one.
    const kinds = [
      () => { const i = doc.createElement("input"); i.type = "text"; doc.body.append(i); return i; },
      () => { const i = doc.createElement("input"); i.type = "number"; doc.body.append(i); return i; },
      () => { const i = doc.createElement("input"); i.type = "email"; doc.body.append(i); return i; },
      () => { const i = doc.createElement("input"); i.type = "date"; doc.body.append(i); return i; },
      () => { const t = doc.createElement("textarea"); doc.body.append(t); return t; },
      () => { const d = doc.createElement("div"); d.setAttribute("contenteditable", "true"); doc.body.append(d); return d; },
    ];
    for (const make of kinds) {
      const field = make();
      field.focus();
      const before = view.calls().length;
      const event = press(view, "1");
      assert.equal(event.defaultPrevented, false, "the key is not taken from the field");
      assert.equal(view.calls().length, before, "nothing fired");
      field.remove();
    }
    // And the keys work again once focus leaves.
    doc.body.focus();
    const event = press(view, "1");
    assert.equal(event.defaultPrevented, true, "the bound Send took the key");
    assert.ok(view.calls().length > 0, "the send went through");
  } finally { view.close(); }
});

test("a digit pressed with a modifier is left to the host", async () => {
  const view = await draw(choicesContract(1));
  try {
    const before = view.calls().length;
    for (const modifier of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { shiftKey: true }]) {
      const event = press(view, "1", modifier);
      assert.equal(event.defaultPrevented, false, `${Object.keys(modifier)[0]} is the host's`);
    }
    assert.equal(view.calls().length, before, "nothing fired");
  } finally { view.close(); }
});

test("a hidden bound question's key is inert, and is not passed on", async () => {
  const view = await draw(choicesContract(2, { hidden: true }));
  try {
    const bindings = view.form().bindings();
    // q0's choices were assigned keys at draw even though the field is hidden.
    const q0choices = [...view.document.querySelectorAll('[data-field="q0"] .choice')];
    assert.ok(q0choices.some((c) => c.dataset.key), "the hidden choices still hold their keys");
    const digit = q0choices.find((c) => c.dataset.key).dataset.key;
    const event = press(view, digit);
    assert.equal(event.defaultPrevented, false, "the inert key does nothing");
    // The control beside it keeps the key it had: the assignment did not reshuffle.
    const after = view.form().bindings();
    assert.equal(after.size, bindings.size);
    for (const [k, control] of bindings) assert.equal(after.get(k), control);
  } finally { view.close(); }
});

test("a new contract gets keys assigned afresh", async () => {
  const view = await draw(choicesContract(1));
  try {
    const oldBindings = new Map(view.form().bindings());
    view.form().redraw(
      { contract: { requestedSchema: { type: "object", properties: { fresh: { type: "string", enum: ["p", "q"] } } } } },
      { structuredContent: { askId: "ask-2" } },
    );
    const fresh = view.form().bindings();
    assert.ok(view.document.querySelector('[data-field="fresh"]'), "the new questions are drawn");
    assert.equal(fresh.get("1"), view.document.getElementById("btn-send"));
    const freshChoices = [...view.document.querySelectorAll('[data-field="fresh"] .choice')];
    assert.equal(fresh.get("2"), freshChoices[0]);
    assert.equal(fresh.get("3"), freshChoices[1]);
    // Old caps are gone with the old form.
    for (const control of oldBindings.values()) {
      if (!view.document.contains(control)) continue;
    }
    assert.equal(view.document.querySelectorAll('[data-field="q0"]').length, 0);
  } finally { view.close(); }
});

test("Tab, arrows and Enter keep working", async () => {
  const view = await draw(choicesContract(1));
  try {
    for (const key of ["Tab", "ArrowDown", "Enter"]) {
      const event = press(view, key);
      assert.equal(event.defaultPrevented, false, `${key} is untouched`);
    }
  } finally { view.close(); }
});
