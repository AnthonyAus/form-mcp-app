# Tasks

## 1. Scaffold the server

- [x] 1.1 Create `package.json` (ESM, Node 20+, `@modelcontextprotocol/sdk` and `zod`, `node --test`) and run `npm install`, verifying `npm test` runs with zero tests and exits clean
- [x] 1.2 Add `bin/form.mjs` that starts the server on stdio, verifying `node bin/form.mjs` answers a `tools/list` request over an in-memory transport in `test/harness.test.mjs`
- [x] 1.3 Add `.gitignore`, `LICENSE` and an `AGENTS.md` naming the run, test and verify commands, verifying a fresh clone runs the test suite from the documented command

## 2. Contracts and asks (`form-contract`)

- [x] 2.1 Write the contract parser: accept `requestedSchema`, `sections`, `conditions`, ignore unknown members, verifying in `test/contract.test.mjs` that a `form-dynamic-artifact` example contract parses and an unknown section attribute is ignored
- [x] 2.2 Reject what cannot be drawn — schema not an object, no properties, array property whose items is not an object, condition target that is no field — each with a message naming the member at fault, verifying one test per refusal in `test/contract.test.mjs`
- [x] 2.3 Reject any condition that is not an inert condition object, verifying in `test/contract.test.mjs` that a script-shaped condition is refused and never evaluated
- [x] 2.4 Give every ask an identity carrying the contract's title and version when named, verifying in `test/asks.test.mjs` that two asks in one conversation are distinct and an unnamed contract still gets one

## 3. Answers (`answer-delivery`)

- [x] 3.1 Store an ask's answers in memory only, bounded and retired oldest-first, verifying in `test/answers.test.mjs` that answers are held for a live ask and that nothing is written to disk (assert no file is created under the repo during a submit)
- [x] 3.2 Check arriving answers against the contract — declared types, `required`, `enum` — verifying in `test/answers.test.mjs` that a wrong type and a missing required value are both refused with the failing field named
- [x] 3.3 Refuse a second send for an answered ask and any send for a replaced ask, verifying both refusals in `test/answers.test.mjs`
- [x] 3.4 Drop fields a condition hid from the recorded answers, verifying in `test/answers.test.mjs` that a hidden field appears in no answer set

## 4. The tools (`answer-delivery`, `form-contract`)

- [x] 4.1 Register `ask`: validate, record, return at once with `_meta.ui.resourceUri`, verifying in `test/tools.test.mjs` that the call resolves immediately and its result carries the view URI
- [x] 4.2 Register `submit_answers` for the view's own call, verifying in `test/tools.test.mjs` that it stores, resolves and returns without waiting on anything
- [x] 4.3 Register `wait_for_answers` with a bounded wait that ends by saying the form is still open, verifying in `test/tools.test.mjs` that a submit during the wait returns the answers and that an unanswered wait ends with the stated reason
- [x] 4.4 Emit progress notifications from the wait on a fixed cadence, verifying in `test/tools.test.mjs` that the interval between notifications is shorter than the host's per-message window the design records
- [x] 4.5 Register `read_answers` for a form answered while nothing waited, verifying in `test/tools.test.mjs` that the answers are returned after the fact and that an unanswered ask says so

## 5. The view (`form-view`)

- [x] 5.1 Serve the view as the `ui://` resource with the MCP App content type, verifying in `test/view.test.mjs` that reading the resource returns the page and declares `text/html;profile=mcp-app`
- [x] 5.2 Handshake and draw: negotiate, take the contract from `ui/notifications/tool-input`, and say plainly when none arrived, verifying in `test/view.test.mjs` (jsdom) that a contract draws its questions and a missing one draws the refusal
- [x] 5.3 Draw each question as a control from its type, `format`, `enum`, bounds and default, verifying one jsdom test per hint in `test/view-controls.test.mjs`
- [x] 5.4 Draw sections, and steps with back and forward that keep what was typed, verifying in `test/view-controls.test.mjs`
- [x] 5.5 Draw repeatable groups with add and remove, verifying in `test/view-controls.test.mjs` that rows are added, removed, and returned in order
- [x] 5.6 Evaluate `visibleIf` and `enabledIf` over the operator table, hidden fields excluded from answers, verifying in `test/view-conditions.test.mjs`
- [x] 5.7 Block send on a visible required question and name it, verifying in `test/view-controls.test.mjs` that a hidden required question does not block
- [x] 5.8 Report height to the host and honour the display modes it offers, verifying in `test/view.test.mjs` that a size report is sent and that a host offering only inline is not given an expand control
- [x] 5.10 Assign number-key bindings in the fixed order — primary actions first, then choices in document order, at most ten, `0` for the tenth — verifying in `test/view-keys.test.mjs` that the first ten controls hold `1`-`9` and `0`, and an eleventh holds none
- [x] 5.11 Suppress bindings while the focused control is one a person types into, verifying in `test/view-keys.test.mjs` that a digit typed into each editable kind (text, number, email, date, textarea, `contenteditable`) enters the field and fires nothing, and that the keys work again once focus leaves
- [x] 5.12 Draw the key on every bound control from the same assignment, and ignore a digit pressed with a modifier held, verifying in `test/view-keys.test.mjs` that each cap matches its control and that a Command-held digit is left to the host
- [x] 5.13 Leave a hidden bound question's key inert instead of passing it on, and reassign fresh for a new contract, verifying in `test/view-keys.test.mjs`
- [x] 5.9 Send through `tools/call` and fall back to a message the person can send when the host refuses it, verifying in `test/view.test.mjs` both paths

## 6. Embedded guidance (`form-skill`)

- [x] 6.1 Write the guidance text once, covering asking, waiting, what resumes the turn, and the fallbacks, verifying by reading it against `form-view` and `answer-delivery` scenarios for anything it fails to say
- [x] 6.2 Declare the skills extension and serve the guidance files through `resources/read`, verifying in `test/skills.test.mjs` that listing returns the skill and that every byte served matches the manifest the entry declares
- [x] 6.3 Serve the same text as a prompt and a plain resource, verifying in `test/skills.test.mjs` that both carry it unchanged
- [x] 6.4 Add the drift check that every tool and argument the guidance names exists on the running server, verifying in `test/guidance-drift.test.mjs` that renaming a tool fails the test

## 7. Verification in a real conversation

- [x] 7.1 Register the server with Freehand and confirm the three host behaviours the design rests on — the form mounts from the announcing call's result, the view's `tools/call` is accepted, and a waiting call survives with progress notifications — recording the outcome in `docs/host-notes.md`
- [x] 7.2 Answer a form end to end in a Freehand conversation and confirm the answers arrive as JSON in the resumed turn with no prompt from the person, recording the transcript excerpt in `docs/host-notes.md`
- [ ] 7.4 Answer a whole form with the number keys alone inside the mounted frame, confirming focus and the suppression rule behave in the host's sandbox rather than only in jsdom, recording it in `docs/host-notes.md`
- [x] 7.3 Check the failure paths in the host: a refused contract shows no form, an unanswered wait ends with its reason, and a replaced form refuses to send, recording each in `docs/host-notes.md`

## Workflow follow-up

- Archive the change once the host verification above is recorded and the review is satisfied.
