# Design

## Context

See `proposal.md` for why. What shapes the approach is what the host already does, measured rather than assumed.

Freehand (the host this is built and verified against) speaks MCP Apps protocol `2026-01-26` and the skills extension.
Three of its behaviours decide the architecture:

1. **A widget is mounted from a tool *result*.** The page is created when the announcing call answers, not when it is
   made. A tool that blocks while showing its own form would show nothing at all.
2. **A view's call back to its server is given 30 seconds.** Freehand runs a widget's `tools/call` through
   `/api/mcp/call` with a 30s client, and the widget may only call the server it came from.
3. **An agent's own tool call is given 120 seconds *per message*, and the clock restarts on any message.** A call that
   emits a notification every so often therefore stays open indefinitely, while one that goes silent dies after two
   minutes.

Freehand also refuses server-initiated requests: a page cannot ask the model anything, and only `openLinks` and
`downloadFile` are granted. So there is no way for the form to talk to the model except through a tool result that
resumes a call the agent already made.

## Goals / Non-Goals

**Goals:**
- One process, no HTTP server, no build step: the view is a resource, and everything else is JSON-RPC on stdio.
- Answers reach the agent as JSON in a tool result, in the same turn, with no polling by the agent and no prompting by
  the person.
- Contracts written for the existing `form-dynamic-artifact` renderer are accepted unchanged.
- Degrade rather than break: a host that cannot do everything still gets a form and its answers.

**Non-Goals:**
- Being a general JSON Schema validator, a survey engine, or a store of forms.
- Supporting forms that outlive the process, or that a second conversation can answer.
- Rendering anything but a form: charts, documents and drawing have their own apps.

## Decisions

### The announcing call returns at once; a second call carries the answers

`ask` validates the contract, records the ask, and returns immediately with `_meta.ui.resourceUri` pointing at the
view, so the host has something to mount. `wait_for_answers` is the call the agent makes next and the one that blocks.
This is forced by constraint 1 above, and it is also the shape that satisfies "answers resume the turn": the person's
send resolves the parked promise inside `wait_for_answers`, whose result is what continues the conversation.

*Alternative considered:* have `ask` itself block until submitted. Rejected — the host has no page to show while the
call is open, so the form would never appear.

### The view sends through `tools/call`, and that call does almost nothing

`submit_answers` stores the answers, resolves any parked wait, and replies — nothing else, always well inside the 30s
a host gives a view's call. Validation happens here too, but on data already in hand; no work is queued, and no
second round trip is made.

*Alternative considered:* have the view POST to a small HTTP endpoint. Rejected — it needs a port, a host allow-list
and a token the page can be handed, to do what `tools/call` already does.

### A long wait stays alive with progress notifications

`wait_for_answers` emits `notifications/progress` on a fixed cadence well inside the host's per-message window, which
is what keeps Freehand's 120s clock restarting. The wait itself has a default bound (10 minutes, agent-settable) and
ends by saying the form is still open, so a wait can never be the reason a conversation stalls.

*Alternative considered:* rely on the host waking the server. Freehand has no such path — a server notification is not
delivered into a running turn, and server-initiated requests are refused outright.

### The contract is the open-artifacts one, validated as data

`requestedSchema` / `sections` / `conditions`, with conditions as inert objects (`all` / `any` / `not` over
`field` / `op` / `value`). The server checks the contract before drawing and refuses what it cannot draw; the view
re-implements only the condition evaluation, as a lookup over a fixed operator table, never an `eval`.

*Alternative considered:* a richer or stricter contract of this app's own. Rejected — the value here is that a
question set written once for the existing renderer works in both places.

### Plain JavaScript, two dependencies, no bundler

Node 20+, `@modelcontextprotocol/sdk` and `zod`. The view is one hand-written HTML file served verbatim as the
resource body, with no framework and no build: it is a form, and a form is a few hundred lines of DOM. Answer
validation covers the types, `required`, `enum` and the format hints the contract already carries, rather than pulling
in a full JSON Schema engine.

*Alternative considered:* TypeScript with a build. Rejected for now — the whole app is one page and one server, and a
build step buys nothing at that size. Revisit if the view grows state worth testing in isolation.

### Guidance is one text, served three ways

The skills extension (`skills/list`, `skills/get`, files through `resources/read`) where the host has it; a prompt and
a plain resource everywhere else. All three are generated from one string, and a test asserts every tool and argument
the text names exists on the running server — the precedent is `rich-media-markdown`, where drifted guidance is worse
than none.

### Number keys reach ten controls, and never take a digit from a field

Bindings are assigned once, when the form is drawn: primary actions first (send, then next or finish), then choices in
document order, up to ten, with `0` as the tenth. The key is drawn on the control it reaches, from the same assignment,
so what is shown is what works.

Two rules keep it out of the way. A digit pressed with any modifier is ignored, so a host's own number shortcuts still
reach the host. And bindings are suppressed entirely while the focused element is one a person types into — text,
number, email, date, textarea, search, tel, url, password, `contenteditable`, or a native `select` — so typing `12
Marsh` into a name field types `12 Marsh`. Choice questions are drawn as choices rather than as a native `select`
precisely so a digit can pick one and the key can be shown on it.

*Alternative considered:* requiring Alt or Command with the digit. Safer against collisions, but slower to use and it
fights the host's own tab shortcuts; the modifier rule above covers the collision without charging the common case for
it.

## Risks / Trade-offs

- **A host caps a tool call in total, not per message** → the wait would die mid-form. Mitigation: the wait ends with
  a stated reason rather than an error, `read_answers` returns whatever arrived afterwards, and the guidance tells the
  agent to re-wait rather than give up. Verified against Freehand before the rest is built.
- **A host will not let a view call its server** → answers would have nowhere to go. Mitigation: the view falls back
  to offering the answers as a message the person can send, and `read_answers` still finds them if they arrive by any
  route; the guidance names the fallback.
- **A frame's sandbox silently kills submit buttons** — the failure recorded against the Open Artifacts renderer, where
  a missing `allow-forms` anywhere in the frame chain makes Send inert with no error. Mitigation: an explicit check on
  the page that the button can submit, and the guidance says what to look at when Send does nothing.
- **A view that reloads loses what was typed** → a slow form is unforgiving. Mitigation: entries are kept in the page
  across step navigation, and the server refuses a replaced ask rather than letting a stale form overwrite a newer
  one.
- **A digit meant as an answer choosing a control instead** → the suppression rule above, and a test that types into every editable control kind and asserts nothing fires.
- **Keys drifting from the caps drawn on screen** → both come from one assignment, and the drift check in the guidance task covers names, so a control that loses its key is caught rather than discovered.
- **Only the subset of JSON Schema is checked** → a contract can pass here and mean something else elsewhere.
  Mitigation: refusal messages name the exact member at fault, so a mismatch is visible at the ask and not at the
  answer.
- **One process holds the answers in memory** → an answer is lost if the server restarts. This is the trade for
  "nothing is written to disk", and it is stated in the spec rather than hidden.

## Migration Plan

Greenfield: there is no existing behaviour to migrate and nothing to roll back but deleting the directory. Installing
is `npm install` and pointing a host's MCP config at the binary; the change is verified by mounting the form in a real
Freehand conversation and answering it, not only by unit tests.

## Open Questions

- Whether a primitive array (`"tags": ["a","b"]`) is ever worth a chip control, or whether every repeatable thing is
  rows. Deferred: the contract shape does not change if it is added later.
- Whether the primary action should always take `1`, or `0`, once more than two actions exist (send, next, finish). Any fixed rule satisfies the specs; the choice is a matter of feel.
- How many unanswered forms one conversation may hold before the oldest is retired. Any bounded number works; the
  specs only require that a replaced form stops accepting answers.
