/**
 * The guidance, written once and served three ways: as a skill where the host has the skills
 * extension, as a prompt, and as a plain resource everywhere else. All three are generated from
 * this one string, and the drift check in `assertGuidanceMatches` is what keeps the names in it
 * honest — guidance that has drifted is worse than none.
 */

import { createHash } from "node:crypto";

export const SKILL_NAME = "form";
export const SKILL_DESCRIPTION =
  "Ask a person a set of structured questions as a form drawn in the conversation, and receive their " +
  "answers as JSON in the tool result that resumes your turn. Use when you need data, not prose: intake, " +
  "survey, questionnaire, preferences, signup, a multi-step wizard. Not for a single question you can " +
  "answer in prose.";

export const SKILL_ROOT = `skill://${SKILL_NAME}`;
export const SKILL_MD_URI = `${SKILL_ROOT}/SKILL.md`;
export const GUIDANCE_RESOURCE_URI = "form://guidance";
export const PROMPT_NAME = "form-guidance";

export const GUIDANCE_BODY = `# Using the form server

This server turns a JSON contract of questions into a form drawn in the conversation, and brings the
answers back as JSON in the tool result that resumes your turn.

## The round trip

1. Call \`ask\` with a \`contract\`. It validates the contract and returns at once — the form is drawn
   only once this announcing call has returned, so never expect the page while the call is still open.
   The result carries the ask's \`askId\`. Pass the contract inline, as one JSON argument on the
   announcing call itself; do not pipe it from stdin or a file. A host that restores the page's
   arguments from the announcing call's command line will mount an empty card when the contract never
   appears on that line: the server validates seven questions and the page draws none.
2. Call \`wait_for_answers\` next, with that \`askId\` and a \`timeoutSeconds\` bound if you like.
   **This is the call that resumes the turn.** The moment the person sends the form, the wait returns
   with their answers as JSON; you need no further prompt from them. The wait emits progress while it
   is open, so a long wait stays alive inside your host's per-message window.
3. If the wait ends without answers it says the form is still open — that is not an error. Wait again
   rather than giving up; the answers are collected whenever the person sends.

## If you cannot park

A host that will not let a call block, or an agent that wants to look first, uses \`read_answers\` with
the \`askId\`. It returns the answers if they arrived, or says plainly that the form is still open. If
you end your turn instead of waiting, the answers will sit unread until you come back for them with
\`read_answers\`.

## The contract

One JSON object:

- \`requestedSchema\` — a JSON Schema object (\`type: "object"\`, \`properties\`, \`required\`). This is
  the data: what is collected, validated and returned. Nest with \`properties\` and \`items\`; a
  repeatable group is \`type: "array"\` whose \`items\` is \`type: "object"\` — rows of questions.
  Useful field hints: \`title\`, \`format\` (\`email\`, \`date\`, \`textarea\`), \`enum\`,
  \`minimum\`/\`maximum\`, \`minLength\`, \`default\`.
- \`sections\` — layout: \`[{ "id", "title", "fields": ["<field path>"] }]\`;
  \`"layout": { "mode": "steps" }\` makes it a one-section-per-screen wizard.
- \`conditions\` — logic: \`[{ "target", "visibleIf" | "enabledIf" }]\` over field paths, as inert JSON
  \`{ "all" | "any" | "not": [ { "field", "op", "value" } ] }\`. Ops: equals, notEquals, in, notIn,
  contains, notContains, gt, gte, lt, lte, isEmpty, isFilled. Nothing in a contract is executed.

A contract that cannot be drawn is refused before anything is shown, and the refusal names the member
at fault. This is the same contract shape the form-dynamic-artifact skill writes, so a question set
written for that renderer works here unchanged.

## What the form does

The person answers inside the conversation. A question a condition hides is neither asked for nor
returned. A visible required question blocks the send until it is filled, and the missing one is named
next to it. Number keys 1-9 and 0 reach the ten most important buttons and choices while the form holds
focus, and a digit typed into a field stays a digit.

## When things go wrong

- \`submit_answers\` is called by the drawn form, not by you. It takes the \`askId\` and the \`answers\`,
  stores them against the ask, resolves your wait, and replies at once. Answers are checked against the contract before they are recorded; a refusal
  tells the form what is wrong, and the person's entries are kept so they can fix it.
- A second send is refused, and a send for a replaced ask is refused: a new \`ask\` replaces the older
  ones, and the older forms on screen stop taking answers.
- If the host refuses the form's own call, the form falls back to offering the answers as a message the
  person can send; \`read_answers\` still finds them if they arrive by any route.
- If Send does nothing inside the card, look at the host's frame sandbox: a missing \`allow-forms\`
  anywhere in the frame chain makes submit buttons silently inert.
- A card that draws no questions means the page never received the contract. Re-issue the \`ask\` with
  the contract as an inline JSON argument on the call; a piped contract leaves the card blank.
`;

/**
 * The names the guidance promises: the tools it tells an agent to call, and the arguments of each.
 * The drift check holds both the text and the running server to this list.
 */
export const GUIDANCE_CLAIMS = Object.freeze({
  tools: ["ask", "wait_for_answers", "submit_answers", "read_answers"],
  arguments: Object.freeze({
    ask: ["contract"],
    wait_for_answers: ["askId", "timeoutSeconds"],
    submit_answers: ["askId", "answers"],
    read_answers: ["askId"],
  }),
});

function skillMd() {
  return `---
name: ${SKILL_NAME}
description: ${SKILL_DESCRIPTION}
---

${GUIDANCE_BODY}`;
}

/** Every file the skill serves, SKILL.md first. */
export function skillFiles() {
  return [
    { uri: SKILL_MD_URI, text: skillMd(), mimeType: "text/markdown" },
  ];
}

/** The manifest, computed from the bytes that will actually be served. */
export function skillEntry() {
  return {
    uri: SKILL_MD_URI,
    frontmatter: { name: SKILL_NAME, description: SKILL_DESCRIPTION },
    resources: skillFiles().map((file) => ({
      uri: file.uri,
      digest: `sha256:${createHash("sha256").update(file.text, "utf8").digest("hex")}`,
      size: Buffer.byteLength(file.text, "utf8"),
    })),
  };
}

/**
 * The promise, checked: every tool and argument the guidance names is one the running server
 * answers, and every tool the server serves is one the guidance names. A renamed tool leaves a
 * claim with nothing behind it, or a server tool the guidance never mentions — either fails.
 */
export function assertGuidanceMatches(claims, serverTools) {
  const served = new Map(serverTools.map((tool) => [tool.name, tool]));
  const faults = [];
  for (const name of claims.tools) {
    const tool = served.get(name);
    if (!tool) {
      faults.push(`the guidance names the tool "${name}", which the server does not serve`);
      continue;
    }
    const properties = tool.inputSchema?.properties ?? {};
    for (const argument of claims.arguments[name] ?? []) {
      if (!(argument in properties)) {
        faults.push(`the guidance names "${name}(${argument})", which the tool does not accept`);
      }
    }
  }
  for (const tool of serverTools) {
    if (!claims.tools.includes(tool.name)) {
      faults.push(`the server serves "${tool.name}", which the guidance never mentions`);
    }
  }
  if (faults.length > 0) {
    throw new Error(`Guidance drift:\n- ${faults.join("\n- ")}`);
  }
}

/** Every claimed name must actually appear in the text, so the text cannot drop one silently. */
export function assertGuidanceSays(claims, text = GUIDANCE_BODY) {
  const missing = [];
  for (const name of claims.tools) {
    if (!text.includes(`\`${name}\``)) missing.push(name);
    for (const argument of claims.arguments[name] ?? []) {
      if (!text.includes(`\`${argument}\``)) missing.push(`${name}(${argument})`);
    }
  }
  if (missing.length > 0) {
    throw new Error(`The guidance does not say: ${missing.join(", ")}`);
  }
}
