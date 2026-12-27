/** Speaks JSON-RPC to `/mcp` the way an AI app does, over the real app. */
import { app } from "../index.js";
import type { Env } from "../types.js";

export type McpResponse = {
  status: number;
  headers: Headers;
  result: unknown;
  error: { code: number | string; message: string } | undefined;
  text: string;
};

function parseMessage(text: string, contentType: string | null) {
  if (!text) return {};
  const json = contentType?.includes("text/event-stream")
    ? text
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .find((line) => line.length > 0)
    : text;
  return JSON.parse(json ?? "{}") as { result?: unknown; error?: McpResponse["error"] };
}

/** `method` may be a whole message (or a batch), and `raw` replaces the body as sent. */
export async function mcpRequest(
  env: Env,
  headers: Record<string, string>,
  method: string | object,
  params?: unknown,
  raw?: string,
): Promise<McpResponse> {
  const message = typeof method === "string" ? { jsonrpc: "2.0", id: 1, method, params } : method;
  const response = await app.request(
    "/mcp",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...headers,
      },
      body: raw ?? JSON.stringify(message),
    },
    env,
  );
  const text = await response.text();
  const { result, error } = parseMessage(text, response.headers.get("content-type"));
  return { status: response.status, headers: response.headers, result, error, text };
}

export function mcpCall(env: Env, token: string, method: string, params?: unknown): Promise<McpResponse> {
  return mcpRequest(env, { Authorization: `Bearer ${token}` }, method, params);
}

export type McpToolReply<T = Record<string, unknown>> = {
  status: number;
  headers: Headers;
  isError: boolean;
  /** Exactly what the AI app is given to read. */
  text: string;
  data: T;
};

export async function mcpTool<T = Record<string, unknown>>(
  env: Env,
  token: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<McpToolReply<T>> {
  const response = await mcpCall(env, token, "tools/call", { name, arguments: args });
  const result = response.result as
    | { content: Array<{ text: string }>; isError?: boolean }
    | undefined;
  const text = result?.content.map((part) => part.text).join("\n") ?? response.text;
  const isError = result ? result.isError === true : true;
  return {
    status: response.status,
    headers: response.headers,
    isError,
    text,
    data: (isError ? {} : JSON.parse(text)) as T,
  };
}
