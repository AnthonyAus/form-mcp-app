# form-mcp-app

An MCP server that turns a JSON contract of questions into a form **drawn in the conversation**, and
brings the answers back as JSON in the tool result that resumes your turn.

No page to publish, no comment thread to poll, no second system in the loop. One process, stdio,
no build step: the view is a `ui://` MCP App resource and the server is plain ESM JavaScript.

```
agent ──ask(contract)──▶ server ──returns at once + ui:// URI──▶ host draws the form
                                                                      │
agent ◀──wait returns JSON── server ◀──submit_answers(answers)────────┘
```

The form the agent asked for *is* the app. The person answers inside the conversation, and the
answers arrive as data.

## Install

Requires **Node 20+**. The package ships no build step, so installing it is the whole job.

### From GitHub

```bash
npm install -g github:AnthonyAus/form-mcp-app
```

or without installing globally — let the host fetch it on demand:

```bash
npx -y github:AnthonyAus/form-mcp-app
```

### From a clone

```bash
git clone https://github.com/AnthonyAus/form-mcp-app.git
cd form-mcp-app && npm install
```

The binary is then `node bin/form.mjs` in that directory (or `npm start`).

### Register it with your MCP host

Point the host at the binary. Any host that speaks MCP will do; an MCP App host additionally draws
the form as a card in the conversation.

```json
{
  "mcpServers": {
    "form": {
      "command": "npx",
      "args": ["-y", "github:AnthonyAus/form-mcp-app"]
    }
  }
}
```

If you installed globally instead:

```json
{
  "mcpServers": {
    "form": { "command": "form" }
  }
}
```

Or from a clone:

```json
{
  "mcpServers": {
    "form": { "command": "node", "args": ["/absolute/path/to/form-mcp-app/bin/form.mjs"] }
  }
}
```

## What the agent gets

Four tools. The first two are the ones the agent calls; `submit_answers` belongs to the drawn form;
`read_answers` is the non-blocking read.

| Tool | Who calls it | What it does |
| --- | --- | --- |
| `ask` | the agent | Validates a contract and returns **at once** with the view's URI, so the host can draw the form. |
| `wait_for_answers` | the agent | Blocks until the person sends. **This is the call that resumes the turn.** |
| `submit_answers` | the drawn form | Stores the answers, resolves the wait, replies at once. |
| `read_answers` | the agent | Non-blocking: the answers if they arrived, or a plain statement that the form is open. |

The round trip is `ask` → `wait_for_answers`. The wait emits progress notifications while it is
open, so it stays inside a host's per-message window, and it is bounded: a wait that ends says the
form is still open, which is not an error.

## The contract

One JSON object, handed to `ask` as `contract`. It keeps the shape the `form-dynamic-artifact`
skill writes, so a question set written for that renderer works here unchanged.

```json
{
  "title": "Coffee intake",
  "version": 1,
  "requestedSchema": {
    "type": "object",
    "properties": {
      "name":  { "type": "string", "title": "Name" },
      "roast": { "type": "string", "title": "Preferred roast", "enum": ["light", "medium", "dark"] },
      "grindSize": { "type": "number", "title": "Grind size", "minimum": 1, "maximum": 10, "default": 5 },
      "notes": { "type": "string", "title": "Notes", "format": "textarea" }
    },
    "required": ["name", "roast"]
  },
  "sections": [
    { "id": "prefs", "title": "Preferences", "fields": ["roast", "grindSize", "notes"] }
  ],
  "conditions": [
    { "target": "notes", "visibleIf": { "all": [{ "field": "roast", "op": "equals", "value": "dark" }] } }
  ]
}
```

- **`requestedSchema`** — a JSON Schema object. This is the data: what is collected, validated and
  returned. Nest with `properties` and `items`; a repeatable group is `type: "array"` whose `items`
  is `type: "object"` — rows of questions. Useful hints: `title`, `format` (`email`, `date`,
  `textarea`), `enum`, `minimum`/`maximum`, `minLength`, `default`.
- **`sections`** — layout. `[{ "id", "title", "fields": ["<field path>"] }]`; `"layout": { "mode":
  "steps" }` makes it a one-section-per-screen wizard.
- **`conditions`** — logic, as inert JSON `{ "all" | "any" | "not": [ { "field", "op", "value" } ] }`.
  Ops: `equals`, `notEquals`, `in`, `notIn`, `contains`, `notContains`, `gt`, `gte`, `lt`, `lte`,
  `isEmpty`, `isFilled`.

**Nothing in a contract is ever executed.** Conditions are inert data evaluated over a fixed
operator table, on both the server and the view. A contract that cannot be drawn is refused before
anything is shown, and the refusal names the member at fault.

## The embedded skill

The server carries its own instructions, so an agent that has never seen this package still knows
how to drive it — there is nothing to install alongside. The same text is served three ways,
generated from one string so the three cannot drift:

- the `io.modelcontextprotocol/skills` extension, where the host has it (`skills/list`,
  `skills/get`, and the `SKILL.md` bytes through `resources/read`);
- a prompt, `form-guidance`;
- the plain resource `form://guidance`.

It covers asking, waiting, what resumes the turn, the contract, and every fallback. A drift check
holds the text to the running server: a tool renamed out from under the guidance fails the test
suite rather than shipping a stale instruction.

## Rules this server keeps

- **Answers live in memory only.** Nothing is written to disk, ever. A test asserts it.
- **Nothing in a contract is executed.** Conditions are inert data.
- **Answers are checked against the contract** — declared types, `required`, `enum` — before they
  are recorded. A refusal names the failing field and keeps the person's entries so they can fix
  them.
- **One process holds the answers**, so an answer is lost if the server restarts. That is the trade
  for never touching the disk.

## Develop

```bash
npm install     # once
npm test        # node --test; the view suites run the page in jsdom
npm start       # run the server on stdio (a host normally spawns it)
```

The package ships its tests and its OpenSpec change, so an installed copy can be checked too.
`jsdom` is a devDependency and does not come with the package, so the suites that drive the page
in a DOM skip with that reason and the rest run: 56 pass, 32 skip, none fail. Install jsdom and
all 88 run.

Layout:

- `bin/form.mjs` — stdio entry point
- `src/contract.mjs` — contract parsing and the checks a contract must pass
- `src/asks.mjs` — ask identity, answer storage, validation, waits
- `src/server.mjs` — tool, resource, prompt and skill registration
- `src/guidance.mjs` — the one guidance text, served three ways
- `view/view.html` — the self-contained page, served as the `ui://` resource
- `test/` — `node --test` suites

## Verify it against a host

Point an MCP host at the binary, call `ask` with a contract, answer the drawn form, and confirm the
answers come back as JSON in the resumed tool result. That last step is the one that matters, and
unit tests alone do not prove it.

Two host behaviours are worth checking first, because the design rests on them:

1. **The form mounts from the announcing call's *result*.** A call that is still open shows nothing,
   which is why `ask` returns at once rather than waiting.
2. **The view's own `tools/call` is accepted.** If the host refuses it, the form falls back to
   offering the answers as a message the person can send.

Also: if Send does nothing inside the card, look at the host's frame sandbox — a missing
`allow-forms` anywhere in the frame chain makes submit buttons silently inert.

## License

MIT — see [LICENSE](LICENSE).
