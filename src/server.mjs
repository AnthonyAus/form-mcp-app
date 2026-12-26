/**
 * The `form` MCP server.
 *
 * One process, no HTTP server, no build step: the view is a `ui://` resource and everything else
 * is JSON-RPC on stdio. The tools follow the shape the host forces on us:
 *
 *   - `ask` validates the contract and returns *at once* with `_meta.ui.resourceUri`, because a
 *     host mounts the page only when the announcing call has answered. A blocking ask would show
 *     nothing at all.
 *   - `wait_for_answers` is the call the agent makes next, and the one that blocks. The person's
 *     send resolves it, and its result is what resumes the turn — no prompt, no polling.
 *   - `submit_answers` is called by the drawn view, not the agent. It stores, resolves, replies —
 *     nothing else, always well inside the short deadline a host gives a view's own call.
 *   - `read_answers` is the non-blocking read for a host that cannot park, or an agent looking
 *     before it waits.
 */

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createAskStore } from "./asks.mjs";
import { ContractError } from "./contract.mjs";
import { registerGuidance } from "./skills.mjs";

export const SERVER_NAME = "form";
export const SERVER_VERSION = "0.1.0";

/** The MCP Apps extension (SEP-1865) and the Skills extension (SEP-2640). */
export const APPS_EXTENSION = "io.modelcontextprotocol/ui";
export const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";

export const VIEW_RESOURCE_URI = "ui://form/view.html";
export const VIEW_RESOURCE_MIME = "text/html;profile=mcp-app";

/**
 * The wait's bound and its progress cadence.
 *
 * The host gives an agent's tool call a per-message window (Freehand: 120 seconds, restarted by
 * any message), so the cadence is deliberately well inside it: a wait that emits progress every
 * `PROGRESS_INTERVAL_MS` stays open indefinitely, while one that goes silent dies after two
 * minutes. The wait itself is bounded (default ten minutes) and ends by saying the form is still
 * open, so a wait can never be the reason a conversation stalls.
 */
export const PROGRESS_INTERVAL_MS = 15_000;
export const HOST_PER_MESSAGE_WINDOW_MS = 120_000; // what the design records for Freehand
export const DEFAULT_TIMEOUT_SECONDS = 600;

const CONTRACT_SHAPE = z.record(z.string(), z.unknown());
const OPTIONAL_ASK_ID = z.string().optional().describe(
  "The ask to act on. Omit for the most recent ask.",
);

function toolResult(payload, meta) {
  const result = {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
  if (meta) result._meta = meta;
  return result;
}

function errorResult(message) {
  return { content: [{ type: "text", text: message }], isError: true };
}

export function createFormServer({
  store = createAskStore(),
  progressIntervalMs = PROGRESS_INTERVAL_MS,
  defaultTimeoutSeconds = DEFAULT_TIMEOUT_SECONDS,
} = {}) {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
        extensions: {
          [APPS_EXTENSION]: {},
          [SKILLS_EXTENSION]: { directoryRead: true },
        },
      },
    },
  );

  registerGuidance(server);

  // The view: one hand-written HTML file, served verbatim as the resource body. Read per request
  // so an edited page is what a host gets without a restart.
  const viewPath = fileURLToPath(new URL("../view/view.html", import.meta.url));
  server.registerResource(
    "view",
    VIEW_RESOURCE_URI,
    { title: "Form view", mimeType: VIEW_RESOURCE_MIME },
    async () => ({
      contents: [{
        uri: VIEW_RESOURCE_URI,
        mimeType: VIEW_RESOURCE_MIME,
        text: await readFile(viewPath, "utf8"),
      }],
    }),
  );

  server.tool(
    "ask",
    "Draw a form from a JSON contract of questions. Returns at once so the host can draw the form; " +
    "call wait_for_answers next to receive the answers as JSON.",
    { contract: CONTRACT_SHAPE.describe(
      "The form contract: requestedSchema (JSON Schema of the answers), optional sections and conditions.",
    ) },
    async ({ contract }) => {
      let ask;
      try {
        ask = store.record(contract);
      } catch (err) {
        if (err instanceof ContractError) return errorResult(`The contract cannot be drawn: ${err.message}`);
        throw err;
      }
      return toolResult(
        {
          status: "drawn",
          askId: ask.id,
          title: ask.title ?? null,
          version: ask.version ?? null,
          questions: ask.contract.fieldPaths.length,
        },
        { ui: { resourceUri: VIEW_RESOURCE_URI } },
      );
    },
  );

  server.tool(
    "wait_for_answers",
    "Block until the person sends the drawn form, then return their answers as JSON. This is the " +
    "call that resumes the turn. If the wait ends unanswered it says the form is still open; wait " +
    "again rather than giving up.",
    {
      askId: OPTIONAL_ASK_ID,
      timeoutSeconds: z.number().positive().optional().describe(
        `How long to wait before ending the wait (default ${defaultTimeoutSeconds}).`,
      ),
    },
    async ({ askId, timeoutSeconds }, extra) => {
      const timeoutMs = (timeoutSeconds ?? defaultTimeoutSeconds) * 1000;
      const token = extra?._meta?.progressToken;
      let count = 0;
      let timer = null;
      if (token !== undefined && typeof extra?.sendNotification === "function") {
        const started = Date.now();
        timer = setInterval(() => {
          const elapsed = Math.round((Date.now() - started) / 1000);
          extra.sendNotification({
            method: "notifications/progress",
            params: { progressToken: token, progress: ++count, message: `Waiting for answers… ${elapsed}s` },
          }).catch(() => {});
        }, progressIntervalMs);
        timer.unref?.();
      }
      try {
        const result = await store.wait(askId, { timeoutMs });
        return toolResult(result);
      } finally {
        if (timer) clearInterval(timer);
      }
    },
  );

  server.tool(
    "submit_answers",
    "Called by the drawn form, not by the agent. Stores the answers against the ask, resolves any " +
    "waiting call, and replies at once. Refuses a second send or a send for a replaced ask.",
    { askId: OPTIONAL_ASK_ID, answers: CONTRACT_SHAPE.describe("The answers, nested as the contract declared.") },
    async ({ askId, answers }) => {
      const result = store.submit(askId, answers);
      if (!result.ok) return errorResult(result.error);
      return toolResult({ accepted: true, askId: result.askId });
    },
  );

  server.tool(
    "read_answers",
    "Non-blocking read of an ask's state: the answers if they arrived, or a plain statement that " +
    "the form is still open.",
    { askId: OPTIONAL_ASK_ID },
    async ({ askId }) => {
      try {
        return toolResult(store.read(askId));
      } catch (err) {
        if (err instanceof ContractError) return errorResult(err.message);
        throw err;
      }
    },
  );

  return { server, store };
}
