#!/usr/bin/env node
/**
 * Entry point: the server on stdio. A host spawns this and speaks JSON-RPC over the pipe;
 * nothing else about the process is observable from outside.
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createFormServer } from "../src/server.mjs";

const { server } = createFormServer();
const transport = new StdioServerTransport();
await server.connect(transport);
