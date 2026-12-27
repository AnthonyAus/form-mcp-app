/**
 * The harness every other test rides on: a real server connected to a real client over the
 * SDK's in-memory transport, so what is verified is the same wiring `bin/form.mjs` uses.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inmemory.js";
import { createFormServer } from "../src/server.mjs";

export async function connectServer() {
  const { server } = createFormServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { server, client, close: () => Promise.all([client.close(), server.close()]) };
}

test("the server answers tools/list over the transport", async () => {
  const { client, close } = await connectServer();
  try {
    const result = await client.listTools();
    assert.ok(Array.isArray(result.tools), "tools/list returns a tools array");
  } finally {
    await close();
  }
});

test("the view harness reports why its DOM suites skip, and never fails on a missing jsdom", async () => {
  // The suite ships with the package, where jsdom is a devDependency and so absent. Loading it
  // lazily and reporting the reason is what keeps an installed copy green instead of failing
  // five suites on an import. Here jsdom is installed, so nothing may be skipped.
  const { SKIP_REASON, test: viewTest, mountView } = await import("./viewharness.mjs");
  assert.equal(typeof viewTest, "function", "the harness offers the view suites a test");
  assert.equal(typeof mountView, "function", "the harness still mounts the view");
  assert.ok(
    SKIP_REASON === false || (typeof SKIP_REASON === "string" && SKIP_REASON.length > 0),
    "a skip is either absent or a stated reason",
  );
  if (SKIP_REASON === false) {
    // jsdom is here: the DOM suites must run, not quietly skip.
    const view = await mountView();
    view.close();
  }
});
