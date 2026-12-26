/**
 * The guidance, served: the skill where skills exist, the same text as a prompt and a plain
 * resource everywhere else, and the manifest matching the bytes that are actually served.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { z } from "zod";
import { connectServer } from "./harness.test.mjs";
import {
  GUIDANCE_BODY,
  GUIDANCE_RESOURCE_URI,
  PROMPT_NAME,
  SKILL_MD_URI,
  skillEntry,
  skillFiles,
} from "../src/guidance.mjs";

const ANY = z.any();

test("listing skills returns one skill with a name, description and resource address", async () => {
  const { client, close } = await connectServer();
  try {
    const result = await client.request({ method: "skills/list", params: {} }, ANY);
    assert.equal(result.skills.length, 1);
    const skill = result.skills[0];
    assert.equal(skill.frontmatter.name, "form");
    assert.match(skill.frontmatter.description, /form drawn in the conversation/i);
    assert.equal(skill.uri, SKILL_MD_URI);
    assert.ok(skill.resources.length >= 1);
  } finally {
    await close();
  }
});

test("every byte served matches the manifest the entry declares", async () => {
  const { client, close } = await connectServer();
  try {
    const entry = skillEntry();
    for (const declared of entry.resources) {
      const read = await client.readResource({ uri: declared.uri });
      const served = read.contents[0].text;
      const digest = `sha256:${createHash("sha256").update(served, "utf8").digest("hex")}`;
      assert.equal(digest, declared.digest, `${declared.uri} digest`);
      assert.equal(Buffer.byteLength(served, "utf8"), declared.size, `${declared.uri} size`);
    }
    // And the served SKILL.md begins with the frontmatter the entry declares.
    const read = await client.readResource({ uri: SKILL_MD_URI });
    assert.match(read.contents[0].text, /^---\nname: form\n/);
  } finally {
    await close();
  }
});

test("skills/get returns the same entry, and refuses an unknown URI", async () => {
  const { client, close } = await connectServer();
  try {
    const result = await client.request({ method: "skills/get", params: { uri: SKILL_MD_URI } }, ANY);
    assert.equal(result.skill.uri, SKILL_MD_URI);
    assert.deepEqual(result.skill.frontmatter, skillEntry().frontmatter);
    await assert.rejects(
      client.request({ method: "skills/get", params: { uri: "skill://other/SKILL.md" } }, ANY),
      /Unknown skill URI/,
    );
  } finally {
    await close();
  }
});

test("the same text is served as a prompt and as a plain resource", async () => {
  const { client, close } = await connectServer();
  try {
    const prompts = await client.listPrompts();
    const prompt = prompts.prompts.find((p) => p.name === PROMPT_NAME);
    assert.ok(prompt, "the guidance is a prompt");
    const fetched = await client.getPrompt({ name: PROMPT_NAME });
    const text = fetched.messages[0].content.text;
    assert.equal(text, GUIDANCE_BODY, "the prompt carries the guidance unchanged");

    const read = await client.readResource({ uri: GUIDANCE_RESOURCE_URI });
    assert.equal(read.contents[0].text, GUIDANCE_BODY, "the plain resource carries it unchanged");

    // And the skill file carries the same body under its frontmatter.
    const skill = skillFiles()[0].text;
    assert.ok(skill.includes(GUIDANCE_BODY), "the skill file carries it too");
  } finally {
    await close();
  }
});
