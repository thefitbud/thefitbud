/**
 * Helpers for the AI connection tests (AI-MCP): the real sign-in, opt-in and
 * token routes, so every test starts from rows the product itself would write.
 */
import { expect } from "vitest";
import { MCP_CONSENT_TEXT_VERSION } from "@fitbud/core";
import type { McpCapabilities, McpToken, McpTokenScopes } from "@fitbud/contracts";
import { app } from "../index.js";
import { createTestIdToken } from "../auth/firebase.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import type { Env } from "../types.js";
import { loginHeaders } from "./query-count.js";

export function mcpTestEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: {} as D1Database,
    MEDIA: createMemoryR2Bucket(),
    FIREBASE_PROJECT_ID: "fitbud-local",
    SESSION_COOKIE_NAME: "fitbud_session",
    AUTH_MODE: "test",
    ENVIRONMENT: "local",
    MEDIA_SIGNING_SECRET: "fitbud-local-file-signing-secret",
    API_HOST: "localhost:8787",
    FLAG_TRAINER_MCP: "1",
    ...overrides,
  };
}

export type ApiResult<T = unknown> = {
  status: number;
  headers: Headers;
  data: T;
  error: { code: string; message: string } | undefined;
  text: string;
};

export async function api<T = unknown>(
  env: Env,
  method: string,
  path: string,
  options: { headers?: Record<string, string>; body?: unknown } = {},
): Promise<ApiResult<T>> {
  const response = await app.request(
    path,
    {
      method,
      headers: {
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    },
    env,
  );
  const text = await response.text();
  const json = (text ? JSON.parse(text) : {}) as { data: T; error?: ApiResult["error"] };
  return { status: response.status, headers: response.headers, data: json.data, error: json.error, text };
}

/** Signs a new trainer in on the web, as the product does on first sign-in. */
export async function trainerCookie(
  env: Env,
  email: string,
): Promise<{ userId: string; uid: string; headers: Record<string, string> }> {
  const uid = `fb-${email}`;
  const session = await api<{ userId: string }>(env, "POST", "/auth/session", {
    body: { idToken: createTestIdToken(uid, email), timezone: "Asia/Kolkata" },
  });
  expect(session.status).toBe(200);
  return {
    userId: session.data.userId,
    uid,
    headers: { Cookie: session.headers.get("set-cookie")!.split(";")[0]! },
  };
}

export async function optIn(env: Env, headers: Record<string, string>): Promise<void> {
  const result = await api(env, "POST", "/mcp-tokens/consent", {
    headers,
    body: { consentTextVersion: MCP_CONSENT_TEXT_VERSION },
  });
  expect(result.status).toBe(200);
}

export async function mintToken(
  env: Env,
  headers: Record<string, string>,
  scopes: McpTokenScopes = "read",
  name = "Claude on my laptop",
  capabilities?: McpCapabilities,
): Promise<{ token: string; item: McpToken }> {
  const result = await api<{ token: string; item: McpToken }>(env, "POST", "/mcp-tokens", {
    headers,
    body: capabilities ? { name, capabilities } : { name, scopes },
  });
  expect(result.status).toBe(201);
  return result.data;
}

/** Signs a demo trainer in, opts in and connects an AI app, all through the product's routes. */
export async function connectDemoTrainer(
  env: Env,
  email: string,
  scopes: McpTokenScopes = "read",
  capabilities?: McpCapabilities,
): Promise<{ userId: string; token: string; tokenId: string; headers: Record<string, string> }> {
  const headers = await loginHeaders(email, "trainer", env);
  const me = await api<{ userId: string }>(env, "GET", "/me", { headers });
  await optIn(env, headers);
  const { token, item } = await mintToken(env, headers, scopes, "Claude on my laptop", capabilities);
  return { userId: me.data.userId, token, tokenId: item.id, headers };
}
