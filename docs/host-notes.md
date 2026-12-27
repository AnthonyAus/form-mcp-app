# Host notes: measured against Freehand

What the design rests on, measured rather than assumed — with the server registered as a
persistent stdio server (`node bin/form.mjs`) and verified through `freehand mcp call` and a real
mounted form card. Date: 2026-12-26.

## The three behaviours the design rests on

### 1. A widget mounts from the announcing call's result — CONFIRMED

`ask` returned at once with `_meta.ui.resourceUri` and printed the marker
`mcp-ui: {"server":"form","tool":"ask","uri":"ui://form/view.html","answer":…}`. Freehand mounted
the card from that line and the view drew its questions from the contract.

One wrinkle worth recording: the arguments are not in the marker. The page recovers them from the
command line (`widgetArguments` matches `mcp call <server> <tool> '{…}'`). A call that pipes its
arguments from stdin (`ask - < file`) mounts a card with **no contract**, and the view correctly
says it has no questions. Inline single-quoted JSON is what the card needs.

### 2. The view's `tools/call` is accepted and reaches our server — CONFIRMED

The person pressed Send on the mounted card. The view's `submit_answers` call was proxied by
Freehand's app origin (`/api/mcp/call`, owning-server rule satisfied) and reached our server code:
the error the person saw — `no ask with id "ask-1"` — was our own refusal, carried back through the
host and shown by the view. The round trip works; see below for why that particular ask was not
found.

### 3. A waiting call survives with progress notifications — REFUTED on the persistent path

Two host behaviours combine to make a parked wait impossible to ride:

1. **The persistent daemon is single-threaded.** `serve_daemon` accepts one connection at a time
   and handles it inline; a long `tools/call` occupies the whole loop. `last_active` moves only
   between requests, and the daemon exits after `DAEMON_IDLE_S` (300s) of no accepted request —
   a wait longer than that ends the daemon with it.
2. **A busy daemon fails the liveness ping, and clients fork over it.** `PersistentClient._ensure_once`
   pings with a 2s timeout; a daemon mid-call cannot answer, so the client unlinks the socket and
   spawns a replacement daemon with an **empty in-memory store**.

Measured directly: an ask was recorded on daemon A; a 12s wait was parked on A; a concurrent
`read_answers` returned `No ask has been made` (it had forked daemon B). When A's wait ended on
schedule — `No answers arrived within 12s; the form is still open` — A's socket file was already
gone and every later call kept reaching empty B. The ask was orphaned while A lived on.

Consequence for the design: the view's `submit_answers` is, by definition, concurrent with the
agent's parked `wait_for_answers`. On this host it therefore always lands on a replacement daemon
that holds no asks. **The spec's core scenario — the parked wait returns with the answers in the
same turn — cannot be satisfied through Freehand's persistent-server path as Freehand stands.**
Server notifications (progress included) are drained by the daemon and never forwarded, so the
progress-keepalive also cannot ride this path.

## What does work on this host

- The announce → mount → draw → fill → send chain, end to end, up to the server's door.
- A wait that ends unanswered says the form is still open (measured: the 12s wait above), and the
  answers are collected whenever the person sends — as long as the send reaches the daemon that
  holds the ask, which is true **whenever no other call is in flight** (the daemon is free, the
  ping succeeds, no fork).
- `read_answers` finds what arrived while nothing waited — the non-blocking read is the path this
  host can actually serve.

## Failure paths (task 7.3, server-side halves)

- A refused contract shows no form: `ask` with a contract that declares no properties returns the
  refusal text and no marker, so nothing mounts. (Verified at the server; the view's own
  no-contract refusal was verified in jsdom and on the mounted card when the arguments went
  unreadable via stdin piping.)
- An unanswered wait ends with its reason: measured above.
- A replaced form refuses to send: the store refuses a send for a replaced ask by name; the host
  half needs a mounted card for the older ask, which the fork above makes untestable in one shape
  and testable in another (see options below).

## Resolution: the host was fixed (Freehand branch `daemon-concurrent-calls`)

The collision was a daemon anomaly, not a property of long-running calls: the fix serves each socket
connection in its own thread, counts in-flight calls in the idle rule, and routes each stdio answer
to the caller that asked for it (the HTTP path, which answers inside `send()`, keeps its inline
loop). Freehand tests: `tests/test_mcp_concurrent_calls.py` — ping and other calls answered while
one is parked, two long calls run at once, a parked call keeps the daemon past its idle window,
and the client itself answers two calls at once.

Re-measured after the fix, through the same persistent daemon the widget uses:

- **The core scenario.** An ask was recorded; a 40-second wait parked; a concurrent
  `submit_answers` — the call the drawn view makes — was accepted by the same daemon while the wait
  ran; the parked wait returned `{"status": "answered", "askId": "ask-4", "answers": …}` in the
  same call. No fork, no orphan, no prompt to the person.
- **The failure paths (task 7.3).**
  - A replaced form refuses to send: `This form was replaced by a newer ask; its questions are no
    longer the ones being asked.`
  - An unanswered wait ends with its reason: `No answers arrived within 5s; the form is still open.
    Wait again or read later — the answers are collected whenever they are sent.`
  - A refused contract shows no form: the server returned its refusal with no `mcp-ui:` marker, so
    nothing mounted (the view's own no-contract refusal was also seen on a mounted card when the
    arguments went unreadable via stdin piping).

## Deployment caveat

The fix lives on Freehand's branch `daemon-concurrent-calls` (`~/git/MicrosoftFreeHand`), not in the
installed `freehand` tool. A daemon started from the branch's venv serves both the branch's CLI and
the installed one — the socket path comes from the server command, not from the code — but if that
daemon dies, the installed CLI restarts the **old** code and the collision returns. Until the branch
is merged and the installed tool updated, live verification runs against the daemon started by
`~/git/MicrosoftFreeHand/.venv/bin/python -m freehand`.

## The app must be restarted after the fix lands

The fix was installed into the `freehand` tool (uv, from the branch's source), and the full
production sequence re-run against the installed code and the real node server: one daemon
throughout, `read_answers` answered while the wait was parked, `submit_answers` accepted while
parked, and the parked wait returned `{"status": "answered", …}`. No fork at any step.

What kept forking: the *running* Freehand app. Its processes were started before the fix, with
the old client code in memory, and the widget's Send is proxied by the app's hub — so the Send
pinged the daemon, failed against the old logic, and forked a replacement with an empty store.
The fix reaches the widget path only when the app restarts and the hub loads the installed code.

Also recorded: a daemon's socket inode cannot be relinked once unlinked. A forked-over daemon
keeps its listener and its asks on an orphaned inode — alive, unreachable by path, and holding
the parked wait hostage. The clean recovery is always: stop every daemon, remove the socket file,
and start fresh.

## End to end in a real conversation (task 7.2) — verified

After the app restarted on the fixed code, a fresh card was drawn (version 9), a 300-second wait
parked, and the person filled it in the mounted frame and pressed Send. The parked wait returned:

    {
      "status": "answered",
      "askId": "ask-1",
      "answers": {
        "favourite": "Red"
      }
    }

The answers arrived as JSON in the resumed turn with no further prompt. One daemon served the
whole exchange — no fork. A second Send on the same card was refused with `This form has already
been answered`, the duplicate-send refusal working on the host as designed.

## Number keys inside the mounted frame (task 7.4) — verified

In the version 9 card, mounted in Freehand's sandboxed frame, the number keys behaved as designed:
each of 1–4 selected the matching choice and moved focus, in the host's sandbox rather than only
in jsdom. The person confirmed the behaviour on the real card.

## Embedded skill refinement

Feedback from a real use: the agent counted seven questions on the server, but the card drew none,
and it had to read the view's renderer to find out why. The guidance now says up front what was
learned the hard way: the contract travels inline, as one JSON argument on the announcing call — a
contract piped from stdin leaves the card blank on hosts that recover the page's arguments from the
call's command line. The failure section names the symptom (a card that draws no questions) and the
remedy (re-issue the ask inline).
