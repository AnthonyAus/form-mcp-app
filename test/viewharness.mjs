/**
 * A fake Freehand for the view: jsdom loads `view/view.html`, and this plays the host — it
 * answers `ui/initialize`, sends the call's arguments and result after `initialized`, captures
 * everything the view sends, and answers the view's `tools/call`.
 *
 * The view sends through `window.parent.postMessage`; in jsdom the page is its own parent, so
 * wrapping `window.postMessage` captures the view's side without ever echoing it back.
 */

import { readFileSync } from "node:fs";
import nodeTest from "node:test";

/**
 * jsdom is a devDependency, so it is present in a clone and absent in an installed copy. It is
 * loaded lazily and reported rather than imported at the top, so the suites that need a DOM skip
 * with a reason instead of failing on a missing module.
 */
let JSDOM = null;
let jsdomFault = null;
try {
  ({ JSDOM } = await import("jsdom"));
} catch (err) {
  jsdomFault = err;
}

/** Why a DOM suite skips, or false when jsdom is there to run it. */
export const SKIP_REASON = jsdomFault
  ? "jsdom is a devDependency and is not installed with the package"
  : false;

/** `test` for the view suites: skips the whole file's worth of DOM work when jsdom is absent. */
export const test = (name, fn) => nodeTest(name, SKIP_REASON ? { skip: SKIP_REASON } : {}, fn);

const VIEW_HTML = readFileSync(new URL("../view/view.html", import.meta.url), "utf8");

async function until(predicate, { timeoutMs = 3000, what = "condition" } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

export async function mountView({
  displayModes = ["inline", "fullscreen"],
  scrollHeight = 0,
} = {}) {
  const received = [];
  const dom = new JSDOM(VIEW_HTML, {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    url: "https://previews.example.test/view.html",
    beforeParse(window) {
      window.postMessage = (message) => { received.push(message); };
      window.__host = {
        send(data) { window.dispatchEvent(new window.MessageEvent("message", { data })); },
      };
      if (scrollHeight > 0) {
        // The document does not exist yet in beforeParse, so the measurement goes on the
        // prototype: the root element reports the configured height, everything else zero.
        Object.defineProperty(window.Element.prototype, "scrollHeight", {
          configurable: true,
          get() { return this === window.document.documentElement ? scrollHeight : 0; },
        });
      }
    },
  });
  const { window } = dom;

  const api = {
    window,
    dom,
    received,
    document: window.document,
    form: () => window.__form,
    state: () => window.__form.state,
    calls: () => received.filter((m) => m.method === "tools/call"),
    sent: (method) => received.filter((m) => m.method === method),
    lastCall: () => api.calls().at(-1),
    send(data) { window.__host.send(data); },
    reply(id, result) {
      window.__host.send({ jsonrpc: "2.0", id, result });
    },
    replyError(id, message) {
      window.__host.send({ jsonrpc: "2.0", id, error: { code: -32603, message } });
    },
    /** Answer the view's ui/initialize with what Freehand answers. */
    async handshake() {
      await until(() => received.some((m) => m.method === "ui/initialize"), { what: "ui/initialize" });
      const init = received.find((m) => m.method === "ui/initialize");
      api.reply(init.id, {
        protocolVersion: "2026-01-26",
        hostCapabilities: { openLinks: {}, downloadFile: {} },
        hostInfo: { name: "freehand", version: "test" },
        hostContext: {
          toolInfo: { tool: { name: "ask", inputSchema: { type: "object" } } },
          theme: "dark",
          containerDimensions: { maxHeight: 600 },
          displayMode: "inline",
          availableDisplayModes: displayModes,
        },
      });
      await until(() => received.some((m) => m.method === "ui/notifications/initialized"), { what: "initialized" });
    },
    /** Deliver the call's arguments and result, the way the host does after `initialized`. */
    sendToolInput(arguments_) {
      api.send({ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: arguments_ } });
    },
    sendToolResult(result) {
      api.send({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: result });
    },
    /** Full mount: handshake, then arguments and result, then wait for the view to draw. */
    async mount(arguments_, result = { structuredContent: { askId: "ask-1", status: "drawn" } }) {
      await api.handshake();
      if (arguments_ !== undefined) api.sendToolInput(arguments_);
      if (result !== undefined) api.sendToolResult(result);
      await api.form().ready;
      return api;
    },
    close() { window.close(); },
  };
  return api;
}

export const CONTRACT = {
  title: "Test form",
  version: 1,
  requestedSchema: {
    type: "object",
    properties: {
      name: { type: "string", title: "Your name" },
      topic: { type: "string", title: "Topic", enum: ["billing", "technical", "other"] },
    },
    required: ["name", "topic"],
  },
};

export { until };
