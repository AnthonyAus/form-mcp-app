/**
 * The asks: identity, answers, waits — all in memory, nothing on disk.
 *
 * An ask is one round of questions. It carries the contract that drew it, the answers that came
 * back (if any), and the promise any waiting agent is parked on. A new ask replaces the older
 * ones: a form whose questions are no longer the ones being asked refuses to send. The store is
 * bounded and retires oldest-first, so a long conversation cannot grow it without limit.
 */

import { parseContract, ContractError } from "./contract.mjs";
import { dropHidden, validateAnswers } from "./answers.mjs";

export const DEFAULT_MAX_ASKS = 10;

export function createAskStore({ maxAsks = DEFAULT_MAX_ASKS } = {}) {
  const asks = new Map(); // id -> ask
  const tombstones = new Map(); // id -> retired ask, bounded like the live store
  let sequence = 0;

  function retire(ask, status) {
    if (ask.status !== "open") return;
    ask.status = status;
    for (const waiter of ask.waiters.splice(0)) {
      waiter.resolve({
        status,
        message: status === "replaced"
          ? "This form was replaced by a newer ask; its questions are no longer the ones being asked."
          : "This ask was retired from the bounded store.",
      });
    }
  }

  /** Record a contract as a new ask. Returns the ask, with its identity. */
  function record(input) {
    const contract = parseContract(input); // throws ContractError naming the fault
    const id = `ask-${++sequence}`;
    const ask = {
      id,
      title: contract.title,
      version: contract.version,
      contract,
      status: "open",
      answers: null,
      createdAt: Date.now(),
      waiters: [],
    };
    asks.set(id, ask);
    // A new ask replaces the ones still open: the older forms on screen must refuse to send.
    for (const other of asks.values()) {
      if (other !== ask) retire(other, "replaced");
    }
    // Bounded: retire oldest-first when over the cap. A retired ask keeps a bounded tombstone
    // so a late read can still say what became of it; its answers are gone with the eviction.
    while (asks.size > maxAsks) {
      const oldest = asks.keys().next().value;
      const victim = asks.get(oldest);
      asks.delete(oldest);
      if (victim.status === "open") retire(victim, "retired");
      victim.status = "retired";
      victim.answers = null;
      tombstones.set(oldest, victim);
      while (tombstones.size > maxAsks) tombstones.delete(tombstones.keys().next().value);
    }
    return ask;
  }

  function get(id) {
    if (id !== undefined) {
      const ask = asks.get(id) ?? tombstones.get(id);
      if (!ask) throw new ContractError(`no ask with id "${id}"`);
      return ask;
    }
    // No id: the most recent ask is the one being asked.
    const all = [...asks.values()];
    if (all.length === 0) {
      throw new ContractError("No ask has been made in this conversation yet.");
    }
    return all[all.length - 1];
  }

  /**
   * Store an ask's answers. Refuses a second send, a send for a replaced ask, and answers that
   * break the contract; drops the fields a condition hid before recording.
   */
  function submit(id, incoming) {
    const ask = get(id);
    if (ask.status === "answered") {
      return { ok: false, error: "This form has already been answered." };
    }
    if (ask.status !== "open") {
      return {
        ok: false,
        error: ask.status === "replaced"
          ? "This form was replaced by a newer ask; its questions are no longer the ones being asked."
          : `This ask is no longer accepting answers (status: ${ask.status}).`,
      };
    }
    const answers = dropHidden(ask.contract, incoming ?? {});
    const check = validateAnswers(ask.contract, answers);
    if (!check.ok) {
      return { ok: false, error: check.faults.map((f) => f.message).join("; "), faults: check.faults };
    }
    ask.answers = answers;
    ask.status = "answered";
    for (const waiter of ask.waiters.splice(0)) {
      waiter.resolve({ status: "answered", askId: ask.id, answers });
    }
    return { ok: true, askId: ask.id };
  }

  /** Read an ask's state at any time, answered or not. */
  function read(id) {
    const ask = get(id);
    switch (ask.status) {
      case "answered":
        return { status: "answered", askId: ask.id, title: ask.title, version: ask.version, answers: ask.answers };
      case "open":
        return { status: "open", askId: ask.id, message: "No answers yet; the form is still open." };
      default:
        return { status: ask.status, askId: ask.id, message: `This ask is ${ask.status}.` };
    }
  }

  /**
   * Park until the ask is answered, replaced, or the timeout ends the wait. The wait ends by
   * saying the form is still open — it never errors, and the answers are still collected if the
   * person sends later.
   */
  function wait(id, { timeoutMs = 600_000, onTimeout } = {}) {
    const ask = get(id);
    if (ask.status === "answered") {
      return Promise.resolve({ status: "answered", askId: ask.id, answers: ask.answers });
    }
    if (ask.status !== "open") {
      return Promise.resolve({ status: ask.status, askId: ask.id });
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        ask.waiters = ask.waiters.filter((w) => w.resolve !== resolve);
        resolve({
          status: "timeout",
          askId: ask.id,
          message: `No answers arrived within ${Math.round(timeoutMs / 1000)}s; the form is still open. ` +
            "Wait again or read later — the answers are collected whenever they are sent.",
        });
        onTimeout?.();
      }, timeoutMs);
      ask.waiters.push({
        resolve: (result) => { clearTimeout(timer); resolve(result); },
      });
    });
  }

  function list() {
    return [...asks.values()].map((ask) => ({
      id: ask.id, title: ask.title, version: ask.version, status: ask.status,
    }));
  }

  return { record, get, submit, read, wait, list };
}
