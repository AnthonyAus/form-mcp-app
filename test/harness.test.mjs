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
