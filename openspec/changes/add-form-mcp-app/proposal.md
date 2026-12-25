# Proposal

## Why

Asking someone a set of structured questions in prose costs a round trip per answer and produces answers nobody can
act on as data. The existing way to do better — the `form-dynamic-artifact` skill — publishes a whole Open Artifacts
page and reads the answers back out of a comment thread: a document host, a comment protocol, and a polling habit the
agent has to remember. A conversation that just needs to ask three questions and get them back should not pay for any
of that.

An MCP host can already draw a live page inside the conversation and let that page call the server it came from. That
is enough to make the form itself the app: the agent hands over the questions, the person answers in the turn, and the
answers arrive as JSON in the tool result that resumes the turn — no page to publish, no comment to read, no second
system in the loop.

## What Changes

- A new MCP server, `form`, that turns a JSON **contract** of questions into a form drawn in the conversation.
- Four tools:
  - `ask` — takes a contract, returns immediately so the host can draw the form as an inline card in the turn.
  - `wait_for_answers` — blocks until the person sends, then returns their answers as JSON. This is what resumes the
    turn: the submit lands, the parked call returns, the agent carries on without being prompted.
  - `submit_answers` — called by the drawn form, not by the agent; carries the answers back.
  - `read_answers` — the non-blocking read for a host that cannot park, or an agent that wants to look before it waits.
- One self-contained HTML view served as a `ui://` MCP App resource. No HTTP server, no build step, no assets to
  deploy: the page is the resource.
- Number keys `1`-`9` and `0` reach the ten most important buttons and choices while the form holds focus, so
  a short form can be answered without a pointer — and a digit typed into a field stays a digit, never a
  shortcut.
- The contract is the one the `form-dynamic-artifact` skill already defines — `requestedSchema`, `sections`,
  `conditions` — so questions written for the Open Artifacts form carry over unchanged, and an existing contract file
  can be handed to `ask` as-is.
- Guidance embedded in the server and served to any host that asks for it: the `io.modelcontextprotocol/skills`
  extension where it exists, and a SKILL.md resource plus a prompt everywhere else, all generated from one text so
  they cannot drift.
- Out of scope: publishing or storing forms as documents, cross-server comments, file uploads, non-JSON answers, and
  any form that outlives the conversation that asked for it.

## Capabilities

### New Capabilities
- `form-contract`: what a conversation may ask for — the shape of a contract, what is validated before a form is
  drawn, and what happens to a contract that cannot be drawn.
- `form-view`: how a contract becomes something a person fills in inside the conversation — field kinds, sections and
  steps, repeatable rows, conditional visibility, requiredness, and the size the card takes.
- `answer-delivery`: how answers travel back — submission, validation at send time, the parked wait that resumes the
  turn, what happens when nobody is waiting, and when a form stops accepting answers.
- `form-skill`: the guidance the server serves about itself, and the promise that the tools and arguments it names are
  the ones that exist.

### Modified Capabilities
None — this is a new repository with no specs yet.

## Impact

- New repository: `/Users/anthonypfrunder/git/form mcp-app`, Node 20+, `@modelcontextprotocol/sdk` and `zod` as the
  only runtime dependencies.
- Hosts: designed and verified against Freehand, which mounts an MCP App from a tool result and routes a view's
  `tools/call` back to the server it came from. Two of its limits shape the design and are recorded in `design.md`:
  a host draws a widget only once the announcing call has returned, and a view's own call to the server is given a
  short deadline, so the announcing call must not block and the submitting call must answer fast.
- The `form-dynamic-artifact` skill in `myKnowledgePlane` keeps working unchanged; this is an alternative route for
  the same contracts, not a replacement for the page it publishes.
