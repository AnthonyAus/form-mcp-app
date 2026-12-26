/**
 * The promise, checked: the guidance names only tools and arguments the running server serves,
 * and the check fails the moment one is renamed away.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { connectServer } from "./harness.test.mjs";
import { GUIDANCE_CLAIMS, assertGuidanceMatches, assertGuidanceSays } from "../src/guidance.mjs";

async function servedTools() {
  const { client, close } = await connectServer();
  try {
    return (await client.listTools()).tools;
  } finally {
    await close();
  }
}

test("the running server answers every tool and argument the guidance names", async () => {
  const tools = await servedTools();
  assert.doesNotThrow(() => assertGuidanceMatches(GUIDANCE_CLAIMS, tools));
});

test("the guidance text says every claimed name", () => {
  assert.doesNotThrow(() => assertGuidanceSays(GUIDANCE_CLAIMS));
});

test("renaming a tool fails the check", async () => {
  const tools = (await servedTools()).map((tool) =>
    tool.name === "ask" ? { ...tool, name: "question" } : tool,
  );
  assert.throws(
    () => assertGuidanceMatches(GUIDANCE_CLAIMS, tools),
    (err) => /ask/.test(err.message) && /question/.test(err.message),
  );
});

test("renaming an argument fails the check", async () => {
  const tools = (await servedTools()).map((tool) =>
    tool.name === "wait_for_answers"
      ? { ...tool, inputSchema: { ...tool.inputSchema, properties: { ...tool.inputSchema.properties, howLong: tool.inputSchema.properties.timeoutSeconds } , } }
      : tool,
  );
  // Remove the old name entirely, as a rename would.
  for (const tool of tools) {
    if (tool.name === "wait_for_answers") {
      const properties = { ...tool.inputSchema.properties };
      delete properties.timeoutSeconds;
      tool.inputSchema = { ...tool.inputSchema, properties };
    }
  }
  assert.throws(
    () => assertGuidanceMatches(GUIDANCE_CLAIMS, tools),
    (err) => /timeoutSeconds/.test(err.message),
  );
});

test("a server tool the guidance never mentions fails the check", async () => {
  const tools = [...(await servedTools()), { name: "extra_tool", inputSchema: { type: "object", properties: {} } }];
  assert.throws(
    () => assertGuidanceMatches(GUIDANCE_CLAIMS, tools),
    /extra_tool/,
  );
});
