/**
 * The view's side of the host: the resource is served, the handshake draws from what the ask was
 * given, the size is reported, the display modes are honoured, and sending goes through
 * `tools/call` with a message-the-person-can-send as the fallback.
 */

import nodeTest from "node:test";
import assert from "node:assert/strict";
import { connectServer } from "./harness.test.mjs";
import { VIEW_RESOURCE_URI, VIEW_RESOURCE_MIME } from "../src/server.mjs";
import { mountView, CONTRACT, until, test } from "./viewharness.mjs";

nodeTest("reading the ui:// resource returns the page with the MCP App content type", async () => {
  const { client, close } = await connectServer();
  try {
    const list = await client.listResources();
    const declared = list.resources.find((r) => r.uri === VIEW_RESOURCE_URI);
    assert.ok(declared, "the view is a declared resource");
    assert.equal(declared.mimeType, "text/html;profile=mcp-app");
    const read = await client.readResource({ uri: VIEW_RESOURCE_URI });
    assert.equal(read.contents.length, 1);
    assert.equal(read.contents[0].mimeType, VIEW_RESOURCE_MIME);
    assert.match(read.contents[0].text, /<!doctype html>/i);
    assert.match(read.contents[0].text, /ui\/initialize/);
  } finally {
    await close();
  }
});

test("a contract draws its questions", async () => {
  const view = await mountView();
  try {
    await view.mount({ contract: CONTRACT });
    const doc = view.document;
    assert.equal(view.state().phase, "drawn");
    assert.match(doc.querySelector("h1").textContent, /Test form/);
    const name = doc.querySelector('[data-field="name"]');
    assert.ok(name, "the name question is drawn");
    assert.equal(name.getAttribute("type"), "text");
    const topic = doc.querySelector('[data-field="topic"]');
    assert.ok(topic, "the enum question is drawn as choices");
    assert.deepEqual(
      [...topic.querySelectorAll(".choice")].map((c) => c.dataset.value),
      ["billing", "technical", "other"],
    );
    // required is marked on the label
    const labels = [...doc.querySelectorAll("label")].map((l) => l.textContent);
    assert.ok(labels.some((t) => /Your name/.test(t)));
  } finally {
    view.close();
  }
});

test("a missing contract draws the refusal, not an empty form", async () => {
  const view = await mountView();
  try {
    await view.mount(undefined);
    await until(() => view.state().phase !== "waiting", { what: "the refusal" });
    assert.equal(view.state().phase, "refused");
    assert.match(view.document.body.textContent, /no questions/i);
    assert.equal(view.document.querySelector('[data-field]'), null);
  } finally {
    view.close();
  }
});

test("the form reports its height to the host", async () => {
  const view = await mountView({ scrollHeight: 320 });
  try {
    await view.mount({ contract: CONTRACT });
    await until(() => view.sent("ui/notifications/size-changed").length > 0, { what: "a size report" });
    const last = view.sent("ui/notifications/size-changed").at(-1);
    assert.equal(last.params.height, 320);
  } finally {
    view.close();
  }
});

test("a host offering only inline is not given an expand control", async () => {
  const view = await mountView({ displayModes: ["inline"] });
  try {
    await view.mount({ contract: CONTRACT });
    assert.equal(view.document.getElementById("btn-expand"), null);
  } finally {
    view.close();
  }
});

test("a host offering fullscreen gets an expand control that asks for it", async () => {
  const view = await mountView({ displayModes: ["inline", "fullscreen"] });
  try {
    await view.mount({ contract: CONTRACT });
    const expand = view.document.getElementById("btn-expand");
    assert.ok(expand);
    expand.click();
    await until(() => view.sent("ui/request-display-mode").length > 0, { what: "the display-mode ask" });
    assert.equal(view.sent("ui/request-display-mode").at(-1).params.mode, "fullscreen");
  } finally {
    view.close();
  }
});

test("sending goes through tools/call and the form shows the answers were received", async () => {
  const view = await mountView();
  try {
    await view.mount({ contract: CONTRACT });
    view.document.querySelector('[data-field="name"]').value = "Ada";
    view.document.querySelector('.choice[data-value="billing"]').click();
    view.document.getElementById("btn-send").click();
    await until(() => view.calls().length > 0, { what: "the submit call" });
    const call = view.lastCall();
    assert.equal(call.params.name, "submit_answers");
    assert.equal(call.params.arguments.askId, "ask-1");
    assert.equal(call.params.arguments.answers.name, "Ada");
    assert.equal(call.params.arguments.answers.topic, "billing");
    view.reply(call.id, { structuredContent: { accepted: true }, content: [{ type: "text", text: "ok" }] });
    await until(() => /received/i.test(view.document.getElementById("status").textContent), { what: "the received notice" });
    assert.equal(view.state().phase, "sent");
  } finally {
    view.close();
  }
});

test("a server refusal keeps the entries and says what is wrong", async () => {
  const view = await mountView();
  try {
    await view.mount({ contract: CONTRACT });
    view.document.querySelector('[data-field="name"]').value = "Ada";
    view.document.querySelector('.choice[data-value="billing"]').click();
    view.document.getElementById("btn-send").click();
    await until(() => view.calls().length > 0, { what: "the submit call" });
    const call = view.lastCall();
    view.reply(call.id, {
      isError: true,
      content: [{ type: "text", text: "name: expected string, got number" }],
    });
    await until(() => view.document.getElementById("status").textContent.length > 0, { what: "the refusal" });
    assert.match(view.document.getElementById("status").textContent, /expected string/);
    assert.equal(view.document.querySelector('[data-field="name"]').value, "Ada", "the entry is kept");
    assert.equal(view.document.getElementById("fallback"), null, "no fallback for a server refusal");
  } finally {
    view.close();
  }
});

test("a host that refuses the call falls back to a message the person can send", async () => {
  const view = await mountView();
  try {
    await view.mount({ contract: CONTRACT });
    view.document.querySelector('[data-field="name"]').value = "Ada";
    view.document.querySelector('.choice[data-value="billing"]').click();
    view.document.getElementById("btn-send").click();
    await until(() => view.calls().length > 0, { what: "the submit call" });
    const call = view.lastCall();
    view.replyError(call.id, "tools/call is not supported");
    await until(() => view.document.getElementById("fallback"), { what: "the fallback" });
    const area = view.document.querySelector("[data-fallback]");
    assert.deepEqual(JSON.parse(area.value), { name: "Ada", topic: "billing" });
    view.document.querySelector("#fallback button").click();
    await until(() => view.sent("ui/message").length > 0, { what: "the ui/message ask" });
    assert.match(view.sent("ui/message").at(-1).params.text, /Ada/);
  } finally {
    view.close();
  }
});
