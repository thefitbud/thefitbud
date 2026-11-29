// A small client for the device gate's LOCAL seeded API (never staging), used by the
// journey fixtures and verifiers (journey.mjs). Every call goes through the same public
// endpoints and contracts the apps use: no direct D1 access, no test-only routes. The one
// local-only endpoint is the dev mail sink (GET /dev/mail, ENVIRONMENT=local), which is
// where the API's own invite OTP mail lands.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");

/** The public demo password (docs/LOCAL_TESTING.md), read where the seed defines it. */
export function demoPassword(root = REPO) {
  const spec = fs.readFileSync(path.join(root, "apps/api/src/seed/demo/spec.ts"), "utf8");
  const m = /^export const DEMO_PASSWORD_PLAINTEXT = "(.*)";$/m.exec(spec);
  if (!m) throw new Error("could not read DEMO_PASSWORD_PLAINTEXT from apps/api/src/seed/demo/spec.ts");
  return m[1];
}

export class ApiError extends Error {
  constructor(method, pathname, status, code) {
    super(`${method} ${pathname} -> ${status}${code ? ` ${code}` : ""}`);
    this.status = status;
    this.code = code;
  }
}

/**
 * createApi({ baseUrl, fetchImpl }) -> { call, login, devMailCode }.
 * `call` returns the envelope's `data`; a non-2xx answer throws ApiError with the
 * status and the stable error code only (never a request body or a token).
 */
export function createApi({ baseUrl, fetchImpl = globalThis.fetch } = {}) {
  if (!baseUrl) throw new Error("createApi: baseUrl is required");
  const base = baseUrl.replace(/\/$/, "");

  async function call(method, pathname, { token, role, body, key } = {}) {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (role) headers["x-fitbud-role"] = role;
    if (method !== "GET") headers["Idempotency-Key"] = key ?? randomUUID();
    let res;
    for (let attempt = 1; ; attempt++) {
      try {
        res = await fetchImpl(`${base}${pathname}`, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        break;
      } catch (err) {
        // The iOS gate restarts the API after its offline step; give it a moment.
        if (attempt >= 3) throw new Error(`${method} ${pathname}: ${err.message}`);
        await new Promise((r) => setTimeout(r, 2000 * attempt));
      }
    }
    const text = await res.text();
    let parsed = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }
    if (!res.ok) throw new ApiError(method, pathname, res.status, parsed?.error?.code);
    return parsed.data;
  }

  async function login(identifier, password) {
    const data = await call("POST", "/auth/login", { body: { identifier, password } });
    const token = data?.token ?? data?.accessToken;
    if (!token) throw new Error("login: no token in the response");
    return token;
  }

  /** The newest 6-digit code the API mailed to `email` (local dev mail sink). */
  async function devMailCode(email) {
    const mail = await call("GET", `/dev/mail?to=${encodeURIComponent(email)}&limit=5`);
    const code = (mail?.items ?? []).map((m) => /\b(\d{6})\b/.exec(m.textBody)?.[1]).find(Boolean);
    if (!code) throw new Error("no OTP code in the dev mail sink");
    return code;
  }

  return { call, login, devMailCode, baseUrl: base };
}
