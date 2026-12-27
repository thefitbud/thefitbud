import { describe, expect, it } from "vitest";
import {
  MCP_CAPABILITIES_FULL_COACHING,
  MCP_CAPABILITIES_LOOK_AND_NOTES,
  MCP_CAPABILITIES_LOOK_ONLY,
  MCP_CAPABILITIES_V1_READ,
  createMcpTokenRequestSchema,
  mcpCapabilitiesFromCreateRequest,
  mcpCapabilitiesFromStored,
  mcpCapabilitiesFromV1Scopes,
  mcpClampLevel,
  mcpLevelAtLeast,
  mcpScopesFromCapabilities,
  normalizeMcpCapabilities,
  patchMcpTokenRequestSchema,
} from "./mcp.js";

describe("MCP capability mapping (AI-MCP-V2-1)", () => {
  it("maps v1 read to Look-only with messaging read", () => {
    expect(mcpCapabilitiesFromV1Scopes("read")).toEqual(MCP_CAPABILITIES_V1_READ);
    expect(MCP_CAPABILITIES_V1_READ.client_messaging).toBe("read");
    expect(MCP_CAPABILITIES_V1_READ.exceptions_reviews).toBe("read");
  });

  it("maps v1 read_write to Look and notes", () => {
    expect(mcpCapabilitiesFromV1Scopes("read_write")).toEqual(MCP_CAPABILITIES_LOOK_AND_NOTES);
    expect(MCP_CAPABILITIES_LOOK_AND_NOTES.exceptions_reviews).toBe("draft");
  });

  it("derives scopes from capabilities", () => {
    expect(mcpScopesFromCapabilities(MCP_CAPABILITIES_LOOK_ONLY)).toBe("read");
    expect(mcpScopesFromCapabilities(MCP_CAPABILITIES_LOOK_AND_NOTES)).toBe("read_write");
    expect(mcpScopesFromCapabilities(MCP_CAPABILITIES_FULL_COACHING)).toBe("read_write");
  });

  it("clamps illegal levels", () => {
    expect(mcpClampLevel("clients_activity", "write")).toBe("read");
    expect(mcpClampLevel("templates", "write")).toBe("draft");
    expect(mcpClampLevel("plans", "write")).toBe("write");
  });

  it("normalizes partial maps and drops unknown keys", () => {
    const map = normalizeMcpCapabilities({
      libraries: "write",
      templates: "write",
      unknown: "write",
      clients_activity: "draft",
    });
    expect(map.libraries).toBe("write");
    expect(map.templates).toBe("draft");
    expect(map.clients_activity).toBe("read");
    expect(map.client_messaging).toBe("off");
    expect(map).not.toHaveProperty("unknown");
  });

  it("reads null capabilities_json as the v1 mapping", () => {
    expect(mcpCapabilitiesFromStored(null, "read")).toEqual(MCP_CAPABILITIES_V1_READ);
    expect(mcpCapabilitiesFromStored(undefined, "read_write")).toEqual(
      MCP_CAPABILITIES_LOOK_AND_NOTES,
    );
  });

  it("parses stored JSON and clamps", () => {
    const json = JSON.stringify({
      ...MCP_CAPABILITIES_LOOK_ONLY,
      libraries: "write",
      templates: "write",
    });
    const map = mcpCapabilitiesFromStored(json, "read");
    expect(map.libraries).toBe("write");
    expect(map.templates).toBe("draft");
  });

  it("compares levels", () => {
    expect(mcpLevelAtLeast("write", "draft")).toBe(true);
    expect(mcpLevelAtLeast("read", "draft")).toBe(false);
    expect(mcpLevelAtLeast("off", "read")).toBe(false);
  });

  it("Full coaching leaves messaging off", () => {
    expect(MCP_CAPABILITIES_FULL_COACHING.client_messaging).toBe("off");
    expect(MCP_CAPABILITIES_FULL_COACHING.onboarding).toBe("write");
    expect(MCP_CAPABILITIES_FULL_COACHING.plans).toBe("write");
  });
});

describe("MCP token request schemas (AI-MCP-V2-2)", () => {
  it("accepts capabilities or legacy scopes", () => {
    expect(
      createMcpTokenRequestSchema.parse({ name: "Claude", capabilities: MCP_CAPABILITIES_LOOK_ONLY }),
    ).toMatchObject({ name: "Claude" });
    expect(createMcpTokenRequestSchema.parse({ name: "Notes", scopes: "read_write" })).toMatchObject({
      scopes: "read_write",
    });
  });

  it("capabilities win over scopes; default is Look only with messaging off", () => {
    const both = mcpCapabilitiesFromCreateRequest({
      name: "X",
      scopes: "read_write",
      capabilities: MCP_CAPABILITIES_LOOK_ONLY,
    });
    expect(both).toEqual(MCP_CAPABILITIES_LOOK_ONLY);
    expect(mcpCapabilitiesFromCreateRequest({ name: "Y" })).toEqual(MCP_CAPABILITIES_LOOK_ONLY);
    expect(mcpCapabilitiesFromCreateRequest({ name: "Z", scopes: "read_write" })).toEqual(
      MCP_CAPABILITIES_LOOK_AND_NOTES,
    );
  });

  it("PATCH requires name or capabilities", () => {
    expect(patchMcpTokenRequestSchema.safeParse({}).success).toBe(false);
    expect(patchMcpTokenRequestSchema.parse({ name: "Renamed" }).name).toBe("Renamed");
    expect(
      patchMcpTokenRequestSchema.parse({ capabilities: MCP_CAPABILITIES_LOOK_AND_NOTES }).capabilities
        ?.exceptions_reviews,
    ).toBe("draft");
  });
});
