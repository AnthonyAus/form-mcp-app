/**
 * The four tools, over the real transport: ask returns at once, submit stores and resolves,
 * the wait carries the answers back, progress keeps a long wait alive, and read_answers finds
 * what arrived while nothing waited.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { connectServer } from "./harness.test.mjs";
import { createFormServer, PROGRESS_INTERVAL_MS, HOST_PER_MESSAGE_WINDOW_MS, VIEW_RESOURCE_URI } from "../src/server.mjs";

const CONTRACT = {
  title: "Tools test",
  version: 1,
  requestedSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      topic: { type: "string", enum: ["billing", "technical"] },
    },
    required: ["name", "topic"],
  },
};

async function ask(client, contract = CONTRACT) {
  return client.callTool({ name: "ask", arguments: { contract } });
}

test("ask resolves immediately and its result carries the view URI", async () => {
  const { client, close } = await connectServer();
  try {
    const started = Date.now();
    const result = await ask(client);
    const elapsed = Date.now() - started;
    assert.ok(elapsed < 2000, "the announcing call must not block");
    assert.equal(result.isError, undefined);
    assert.equal(result._meta.ui.resourceUri, VIEW_RESOURCE_URI);
    assert.equal(result.structuredContent.status, "drawn");
    assert.ok(result.structuredContent.askId);
  } finally {
    await close();
  }
});

test("ask refuses a contract it cannot draw", async () => {
  const { client, close } = await connectServer();
  try {
    const result = await client.callTool({
      name: "ask",
      arguments: { contract: { requestedSchema: { type: "object" } } },
    });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /no properties/);
  } finally {
    await close();
  }
});

test("submit_answers stores, resolves and returns without waiting on anything", async () => {
  const { client, close } = await connectServer();
  try {
    const drawn = await ask(client);
    const askId = drawn.structuredContent.askId;
    const started = Date.now();
    const result = await client.callTool({
      name: "submit_answers",
      arguments: { askId, answers: { name: "Ada", topic: "billing" } },
    });
    assert.ok(Date.now() - started < 2000, "the view's call answers fast");
    assert.equal(result.isError, undefined);
    assert.equal(result.structuredContent.accepted, true);
    const read = await client.callTool({ name: "read_answers", arguments: { askId } });
    assert.equal(read.structuredContent.status, "answered");
    assert.deepEqual(read.structuredContent.answers, { name: "Ada", topic: "billing" });
  } finally {
    await close();
  }
});

test("a submit during the wait returns the answers from the parked call", async () => {
  const { client, close } = await connectServer();
  try {
    const drawn = await ask(client);
    const askId = drawn.structuredContent.askId;
    const parked = client.callTool({
      name: "wait_for_answers",
      arguments: { askId, timeoutSeconds: 10 },
    });
    await new Promise((r) => setTimeout(r, 50));
    await client.callTool({
      name: "submit_answers",
      arguments: { askId, answers: { name: "Ada", topic: "technical" } },
    });
    const result = await parked;
    assert.equal(result.structuredContent.status, "answered");
    assert.deepEqual(result.structuredContent.answers, { name: "Ada", topic: "technical" });
  } finally {
    await close();
  }
});

test("an unanswered wait ends with the stated reason, not an error", async () => {
  const { client, close } = await connectServer();
  try {
    const drawn = await ask(client);
    const result = await client.callTool({
      name: "wait_for_answers",
      arguments: { askId: drawn.structuredContent.askId, timeoutSeconds: 0.2 },
    });
    assert.equal(result.isError, undefined);
    assert.equal(result.structuredContent.status, "timeout");
    assert.match(result.structuredContent.message, /still open/);
  } finally {
    await close();
  }
});

test("the wait's progress cadence sits well inside the host's per-message window", async () => {
  assert.ok(
    PROGRESS_INTERVAL_MS < HOST_PER_MESSAGE_WINDOW_MS,
    "progress must arrive more often than the host's per-message window restarts the clock",
  );
  // Functionally: a fast cadence emits several notifications during an unanswered wait.
  const { server, client, close } = await (async () => {
    const { createFormServer } = await import("../src/server.mjs");
    const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inmemory.js");
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const built = createFormServer({ progressIntervalMs: 20 });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "progress-client", version: "0.0.0" });
    await Promise.all([built.server.connect(st), client.connect(ct)]);
    return { ...built, client, close: () => Promise.all([client.close(), built.server.close()]) };
  })();
  try {
    const drawn = await client.callTool({ name: "ask", arguments: { contract: CONTRACT } });
    let seen = 0;
    const parked = client.callTool(
      { name: "wait_for_answers", arguments: { askId: drawn.structuredContent.askId, timeoutSeconds: 1 } },
      undefined,
      { onprogress: () => { seen += 1; } },
    );
    await parked;
    assert.ok(seen >= 3, `expected several progress notifications, saw ${seen}`);
  } finally {
    await close();
  }
});

test("read_answers returns what arrived while nothing waited, and says so when nothing has", async () => {
  const { client, close } = await connectServer();
  try {
    const drawn = await ask(client);
    const askId = drawn.structuredContent.askId;
    const open = await client.callTool({ name: "read_answers", arguments: { askId } });
    assert.equal(open.structuredContent.status, "open");
    assert.match(open.structuredContent.message, /still open/i);
    await client.callTool({
      name: "submit_answers",
      arguments: { askId, answers: { name: "Ada", topic: "billing" } },
    });
    const after = await client.callTool({ name: "read_answers", arguments: { askId } });
    assert.deepEqual(after.structuredContent.answers, { name: "Ada", topic: "billing" });
  } finally {
    await close();
  }
});
