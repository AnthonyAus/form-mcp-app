/**
 * Conditions over the fixed operator table: visibleIf hides, enabledIf disables, and a hidden
 * field is neither asked for nor answered.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { mountView } from "./viewharness.mjs";

const CONTRACT = {
  requestedSchema: {
    type: "object",
    properties: {
      topic: { type: "string", enum: ["billing", "technical", "other"] },
      ticket: { type: "string", title: "Ticket number" },
      notes: { type: "string", title: "Notes" },
    },
  },
  conditions: [
    { target: "ticket", visibleIf: { all: [{ field: "topic", op: "equals", value: "technical" }] } },
    { target: "notes", enabledIf: { all: [{ field: "topic", op: "isFilled" }] } },
  ],
};

async function draw() {
  const view = await mountView();
  await view.mount({ contract: CONTRACT });
  return view;
}

const wrapOf = (view, path) => view.document.querySelector(`[data-wrap="${path}"]`);

test("a field with an unmet visibleIf is hidden, and appears when the condition is met", async () => {
  const view = await draw();
  try {
    assert.ok(wrapOf(view, "ticket").hidden, "ticket starts hidden");
    view.document.querySelector('.choice[data-value="technical"]').click();
    assert.ok(!wrapOf(view, "ticket").hidden, "ticket appears when topic is technical");
    view.document.querySelector('.choice[data-value="billing"]').click();
    assert.ok(wrapOf(view, "ticket").hidden, "ticket hides again on another value");
  } finally { view.close(); }
});

test("a hidden field appears in no answer set", async () => {
  const view = await draw();
  try {
    view.document.querySelector('[data-field="ticket"]').value = "TK-1";
    const whileHidden = view.form().collectAnswers();
    assert.equal(whileHidden.ticket, undefined, "no entry while hidden");
    view.document.querySelector('.choice[data-value="technical"]').click();
    view.document.querySelector('[data-field="ticket"]').value = "TK-1";
    const whileShown = view.form().collectAnswers();
    assert.equal(whileShown.ticket, "TK-1", "the entry appears when visible");
    view.document.querySelector('.choice[data-value="other"]').click();
    assert.equal(view.form().collectAnswers().ticket, undefined, "and drops when hidden again");
  } finally { view.close(); }
});

test("a field with an unmet enabledIf stays visible but unusable", async () => {
  const view = await draw();
  try {
    const notes = view.document.querySelector('[data-field="notes"]');
    assert.ok(!wrapOf(view, "notes").hidden, "notes keeps its place");
    assert.equal(notes.disabled, true, "but cannot be typed into");
    view.document.querySelector('.choice[data-value="billing"]').click();
    assert.equal(view.document.querySelector('[data-field="notes"]').disabled, false, "until the other one is filled");
  } finally { view.close(); }
});

test("the operator table covers the conditions the skill writes", async () => {
  const v = await mountView();
  try {
    await v.mount({
      contract: {
        requestedSchema: {
          type: "object",
          properties: {
            a: { type: "string", enum: ["x", "y"] },
            n: { type: "number" },
            target: { type: "string" },
          },
        },
        conditions: [
          { target: "target", visibleIf: { any: [{ field: "a", op: "equals", value: "x" }, { field: "n", op: "gt", value: 5 }] } },
          { target: "n", visibleIf: { not: [{ field: "a", op: "equals", value: "y" }] } },
        ],
      },
    });
    const targetWrap = v.document.querySelector('[data-wrap="target"]');
    const nWrap = v.document.querySelector('[data-wrap="n"]');
    assert.ok(targetWrap.hidden, "any-clause unmet: target hidden");
    assert.ok(!nWrap.hidden, "not-clause: n visible while a is unset");
    v.document.querySelector('.choice[data-value="x"]').click();
    assert.ok(!targetWrap.hidden, "any-clause met via equals");
    v.document.querySelector('[data-field="n"]').value = "10";
    v.document.querySelector('[data-field="n"]').dispatchEvent(new v.window.Event("input", { bubbles: true }));
    v.document.querySelector('.choice[data-value="y"]').click();
    assert.ok(nWrap.hidden, "not-clause now met: n hidden");
  } finally { v.close(); }
});
