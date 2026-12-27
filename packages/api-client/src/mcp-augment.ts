import {
  createMcpTokenResponseSchema,
  mcpConsentResponseSchema,
  mcpTokenListResponseSchema,
  revokeMcpTokenResponseSchema,
  type CreateMcpTokenRequest,
  type CreateMcpTokenResponse,
  type McpConsentResponse,
  type McpTokenListResponse,
  type RecordMcpConsentRequest,
  type RevokeMcpTokenResponse,
} from "@fitbud/contracts";
import type { FitBudApiClient } from "./index.js";

declare module "./index.js" {
  interface FitBudApiClient {
    getMcpConsent(): Promise<McpConsentResponse>;
    recordMcpConsent(body: RecordMcpConsentRequest): Promise<McpConsentResponse>;
    /** Withdraws the opt-in and disconnects every AI app. */
    revokeMcpConsent(): Promise<McpConsentResponse>;
    listMcpTokens(): Promise<McpTokenListResponse>;
    /** The response is the only place the token ever appears. */
    createMcpToken(body: CreateMcpTokenRequest): Promise<CreateMcpTokenResponse>;
    revokeMcpToken(tokenId: string): Promise<RevokeMcpTokenResponse>;
  }
}

export function installMcpClientMethods(
  Client: new (...args: never[]) => FitBudApiClient,
): void {
  const proto = Client.prototype as FitBudApiClient;
  proto.getMcpConsent = async function getMcpConsent() {
    return this.request("GET", "/mcp-tokens/consent", mcpConsentResponseSchema, { auth: true });
  };
  proto.recordMcpConsent = async function recordMcpConsent(body) {
    return this.request("POST", "/mcp-tokens/consent", mcpConsentResponseSchema, {
      auth: true,
      body,
    });
  };
  proto.revokeMcpConsent = async function revokeMcpConsent() {
    return this.request("DELETE", "/mcp-tokens/consent", mcpConsentResponseSchema, {
      auth: true,
    });
  };
  proto.listMcpTokens = async function listMcpTokens() {
    return this.request("GET", "/mcp-tokens", mcpTokenListResponseSchema, { auth: true });
  };
  proto.createMcpToken = async function createMcpToken(body) {
    return this.request("POST", "/mcp-tokens", createMcpTokenResponseSchema, {
      auth: true,
      body,
    });
  };
  proto.revokeMcpToken = async function revokeMcpToken(tokenId) {
    return this.request(
      "DELETE",
      `/mcp-tokens/${encodeURIComponent(tokenId)}`,
      revokeMcpTokenResponseSchema,
      { auth: true },
    );
  };
}
