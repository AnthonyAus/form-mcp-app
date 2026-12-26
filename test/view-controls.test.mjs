/**
 * What a question is drawn as: one test per contract hint, sections and steps, repeatable
 * rows, and the required check that blocks a send and names what is missing.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { mountView } from "./viewharness.mjs";

async function draw(contract) {
  const view = await mountView();
  await view.mount({ contract });
  return view;
}

test("a title labels the question", async () => {
  const view = await draw({
    requestedSchema: { type: "object", properties: { name: { type: "string", title: "Your name" } } },
  });
  try {
    const label = view.document.querySelector('label[for="f-name"]');
    assert.match(label.textContent, /Your name/);
  } finally { view.close(); }
});

test("format email draws an email input", async () => {
  const view = await draw({
    requestedSchema: { type: "object", properties: { email: { type: "string", format: "email" } } },
  });
  try {
    assert.equal(view.document.querySelector('[data-field="email"]').getAttribute("type"), "email");
  } finally { view.close(); }
});

test("format textarea draws a multi-line field", async () => {
  const view = await draw({
    requestedSchema: { type: "object", properties: { notes: { type: "string", format: "textarea" } } },
  });
  try {
    assert.ok(view.document.querySelector('[data-field="notes"]').matches("textarea"));
  } finally { view.close(); }
});

test("format date draws a date input", async () => {
  const view = await draw({
    requestedSchema: { type: "object", properties: { when: { type: "string", format: "date" } } },
  });
  try {
    assert.equal(view.document.querySelector('[data-field="when"]').getAttribute("type"), "date");
  } finally { view.close(); }
});

test("numeric bounds draw min and max", async () => {
  const view = await draw({
    requestedSchema: {
      type: "object",
      properties: { age: { type: "integer", minimum: 18, maximum: 99 } },
    },
  });
  try {
    const input = view.document.querySelector('[data-field="age"]');
    assert.equal(input.getAttribute("type"), "number");
    assert.equal(input.getAttribute("min"), "18");
    assert.equal(input.getAttribute("max"), "99");
  } finally { view.close(); }
});

test("an enum draws choices, and the default starts picked", async () => {
  const view = await draw({
    requestedSchema: {
      type: "object",
      properties: { topic: { type: "string", enum: ["billing", "technical"], default: "technical" } },
    },
  });
  try {
    const picked = view.document.querySelector('.choice[aria-pressed="true"]');
    assert.equal(picked?.dataset.value, "technical");
    const answers = view.form().collectAnswers();
    assert.equal(answers.topic, "technical", "sending without touching it returns the default");
  } finally { view.close(); }
});

test("a default string fills the control", async () => {
  const view = await draw({
    requestedSchema: { type: "object", properties: { city: { type: "string", default: "Wellington" } } },
  });
  try {
    assert.equal(view.document.querySelector('[data-field="city"]').value, "Wellington");
  } finally { view.close(); }
});

test("a boolean draws a checkbox", async () => {
  const view = await draw({
    requestedSchema: { type: "object", properties: { consent: { type: "boolean" } } },
  });
  try {
    assert.equal(view.document.querySelector('[data-field="consent"]').getAttribute("type"), "checkbox");
  } finally { view.close(); }
});

test("sections group questions under their headings in order", async () => {
  const view = await draw({
    requestedSchema: {
      type: "object",
      properties: {
        name: { type: "string", title: "Name" },
        city: { type: "string", title: "City" },
        topic: { type: "string", title: "Topic" },
      },
    },
    sections: [
      { id: "about", title: "About you", fields: ["name", "city"] },
      { id: "matter", title: "The matter", fields: ["topic"] },
    ],
  });
  try {
    const headings = [...view.document.querySelectorAll("h2")].map((h) => h.textContent);
    assert.deepEqual(headings, ["About you", "The matter"]);
    const screens = [...view.document.querySelectorAll(".screen")];
    assert.match(screens[0].textContent, /Name/);
    assert.match(screens[0].textContent, /City/);
    assert.doesNotMatch(screens[0].textContent, /Topic/);
    assert.match(screens[1].textContent, /Topic/);
  } finally { view.close(); }
});

test("a wizard pages sections and keeps what was typed", async () => {
  const view = await draw({
    requestedSchema: {
      type: "object",
      properties: {
        name: { type: "string", title: "Name" },
        topic: { type: "string", title: "Topic" },
      },
    },
    sections: [
      { id: "one", title: "One", fields: ["name"] },
      { id: "two", title: "Two", fields: ["topic"] },
    ],
    layout: { mode: "steps" },
  });
  try {
    const doc = view.document;
    const screens = [...doc.querySelectorAll(".screen")];
    assert.equal(screens.length, 2);
    assert.ok(screens[0].classList.contains("current"));
    assert.ok(!screens[1].classList.contains("current"));

    doc.querySelector('[data-field="name"]').value = "Ada";
    doc.getElementById("btn-next").click();
    assert.ok(screens[1].classList.contains("current"), "forward moves the screen");
    assert.ok(!screens[0].classList.contains("current"));

    doc.getElementById("btn-back").click();
    assert.ok(screens[0].classList.contains("current"), "back returns");
    assert.equal(doc.querySelector('[data-field="name"]').value, "Ada", "the entry survived the trip");
  } finally { view.close(); }
});

test("repeatable rows are added, removed, and returned in order", async () => {
  const view = await draw({
    requestedSchema: {
      type: "object",
      properties: {
        people: {
          type: "array",
          title: "People",
          items: {
            type: "object",
            properties: { name: { type: "string" }, age: { type: "number" } },
          },
        },
      },
    },
  });
  try {
    const doc = view.document;
    const add = [...doc.querySelectorAll("button")].find((b) => b.textContent === "Add row");
    assert.ok(add, "there is an Add row button");
    add.click();
    add.click();
    let rows = doc.querySelectorAll('[data-rows="people"] .row');
    assert.equal(rows.length, 2);
    rows[0].querySelector('[data-row-field="name"]').value = "Ada";
    rows[0].querySelector('[data-row-field="age"]').value = "36";
    rows[1].querySelector('[data-row-field="name"]').value = "Grace";
    rows[1].querySelector('[data-row-field="age"]').value = "45";

    let answers = view.form().collectAnswers();
    assert.equal(
      JSON.stringify(answers.people),
      JSON.stringify([{ name: "Ada", age: 36 }, { name: "Grace", age: 45 }]),
    );

    rows[0].querySelector(".row-head button").click(); // Remove the first row
    rows = doc.querySelectorAll('[data-rows="people"] .row');
    assert.equal(rows.length, 1);
    answers = view.form().collectAnswers();
    assert.equal(
      JSON.stringify(answers.people),
      JSON.stringify([{ name: "Grace", age: 45 }]),
      "the remaining row keeps its place",
    );
  } finally { view.close(); }
});

test("a visible required question blocks the send and is named", async () => {
  const view = await draw({
    requestedSchema: {
      type: "object",
      properties: { name: { type: "string", title: "Your name" } },
      required: ["name"],
    },
  });
  try {
    view.document.getElementById("btn-send").click();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(view.calls().length, 0, "nothing is sent");
    const shown = [...view.document.querySelectorAll(".error")].filter((e) => !e.hidden);
    assert.equal(shown.length, 1);
    assert.match(shown[0].textContent, /Your name/);
  } finally { view.close(); }
});

test("a required question hidden by a condition does not block the send", async () => {
  const view = await draw({
    requestedSchema: {
      type: "object",
      properties: {
        wants: { type: "string", enum: ["yes", "no"] },
        detail: { type: "string", title: "Detail" },
      },
      required: ["wants", "detail"],
    },
    conditions: [{ target: "detail", visibleIf: { all: [{ field: "wants", op: "equals", value: "yes" }] } }],
  });
  try {
    view.document.querySelector('.choice[data-value="no"]').click();
    view.document.getElementById("btn-send").click();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(view.calls().length, 1, "the send goes through without the hidden question");
    assert.equal(view.lastCall().params.arguments.answers.detail, undefined);
  } finally { view.close(); }
});
