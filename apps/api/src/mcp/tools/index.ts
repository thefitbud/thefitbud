import type { McpToolDefinition } from "../tool.js";
import { whoami } from "./whoami.js";

/**
 * Everything an AI connection can do, in the order AI apps list it. There is no
 * tool that resolves an item, shares a note, messages a client, answers a client's
 * question, or changes a plan, payment or client status (D-AIMCP-5, D-AIMCP-6).
 */
export const MCP_TOOLS: readonly McpToolDefinition[] = [whoami];
