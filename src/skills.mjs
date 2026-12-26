/**
 * The skills extension, as the specification writes it: `io.modelcontextprotocol/skills`.
 *
 * A server declaring it MUST declare the resources capability and the extension in its
 * capabilities, MUST implement `skills/list` and `skills/get`, and serves the files themselves
 * through `resources/read`. The manifest is computed from the bytes that will actually be served,
 * because a host verifies each file's size and SHA-256 against it before use.
 *
 * The same text also goes out as a prompt and a plain resource, so a host without the extension
 * still finds the guidance saying the same thing.
 */

import { z } from "zod";
import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import {
  GUIDANCE_BODY,
  GUIDANCE_RESOURCE_URI,
  PROMPT_NAME,
  SKILL_MD_URI,
  SKILL_ROOT,
  skillEntry,
  skillFiles,
} from "./guidance.mjs";

/** How long a listing stays fresh, and who it may be shared between. */
export const TTL_MS = 300_000;
export const CACHE_SCOPE = "public";

// Lenient on purpose: a client may send metadata we do not read, and refusing it would be
// refusing the extension for a field we never look at.
const SkillsListRequest = z.object({
  method: z.literal("skills/list"),
  params: z.object({ cursor: z.string().optional() }).passthrough().optional(),
}).passthrough();

const SkillsGetRequest = z.object({
  method: z.literal("skills/get"),
  params: z.object({ uri: z.string().optional() }).passthrough().nullish(),
}).passthrough();

export function registerGuidance(server) {
  const underlying = server.server;

  underlying.setRequestHandler(SkillsListRequest, () => ({
    resultType: "complete",
    skills: [skillEntry()],
    ttlMs: TTL_MS,
    cacheScope: CACHE_SCOPE,
  }));

  underlying.setRequestHandler(SkillsGetRequest, (request) => {
    const params = request.params ?? {};
    const entry = skillEntry();
    // An unknown URI is Invalid params and stops loading: a host that guessed its way to a skill
    // would be loading something nobody served.
    if (params.uri !== undefined && params.uri !== entry.uri) {
      throw new McpError(ErrorCode.InvalidParams, `Unknown skill URI: ${params.uri}`);
    }
    return {
      resultType: "complete",
      skill: entry,
      ttlMs: TTL_MS,
      cacheScope: CACHE_SCOPE,
    };
  });

  // The skill's files, through the primitive the extension reuses.
  for (const file of skillFiles()) {
    server.registerResource(
      "skill-md",
      file.uri,
      { title: "How to use the form server", mimeType: file.mimeType },
      async () => ({
        contents: [{ uri: file.uri, mimeType: file.mimeType, text: file.text }],
      }),
    );
  }

  // The same text, for hosts without the extension: a prompt and a plain resource.
  server.registerPrompt(
    PROMPT_NAME,
    { title: "How to use the form server", description: "The guidance the form server serves about its own use." },
    async () => ({
      messages: [{ role: "user", content: { type: "text", text: GUIDANCE_BODY } }],
    }),
  );
  server.registerResource(
    "guidance",
    GUIDANCE_RESOURCE_URI,
    { title: "Form server guidance", mimeType: "text/markdown" },
    async () => ({
      contents: [{ uri: GUIDANCE_RESOURCE_URI, mimeType: "text/markdown", text: GUIDANCE_BODY }],
    }),
  );
}

export { SKILL_ROOT, SKILL_MD_URI };
