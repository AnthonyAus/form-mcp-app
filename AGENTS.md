# AGENTS.md

An MCP server that turns a JSON contract of questions into a form drawn in the
conversation and returns the answers as JSON. One process, stdio, no build step:
the view is a `ui://` resource and the server is plain ESM JavaScript.

## Commands

- **Run:** `node bin/form.mjs` (starts the server on stdio; a host spawns it)
- **Test:** `npm test` (`node --test`; works from a clone, an archive or an installed copy — the
  suite asks no command but node)
- **Pack:** `npm pack` (ships `bin`, `src`, `view`, `test` and `openspec`; `docs/` stays in the repo)
- **Verify:** point an MCP host at `bin/form.mjs`, call `ask` with a contract,
  answer the drawn form, and confirm the answers come back as JSON in the
  resumed tool result.

## Layout

- `bin/form.mjs` — stdio entry point
- `src/contract.mjs` — contract parsing and the checks a contract must pass
- `src/asks.mjs` — ask identity, answer storage, validation, waits
- `src/server.mjs` — tool, resource, prompt and skill registration
- `src/guidance.mjs` — the one guidance text, served three ways
- `view/view.html` — the self-contained page, served as the `ui://` resource
- `test/` — `node --test` suites; view tests run the page in jsdom

The view suites load jsdom lazily and skip with a reason when it is absent, because jsdom is a
devDependency: a consumer who installs this package gets the server suites and 32 stated skips
rather than five failures. With jsdom installed, all 83 run.

## Rules

- Nothing in a contract is ever executed; conditions are inert data over a fixed
  operator table, on both the server and the view.
- Answers live in memory only. Nothing is written to disk.
- The guidance text is generated once and checked against the running server;
  a name in the guidance that the server does not serve fails the drift test.
