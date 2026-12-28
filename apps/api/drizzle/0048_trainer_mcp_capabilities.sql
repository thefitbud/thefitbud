-- AI-MCP-V2-1: per-capability grants on trainer MCP tokens (D-AIMCPV2-3).
-- Additive: nullable column only. Existing rows keep scopes; app maps null → v1.
ALTER TABLE `trainer_mcp_tokens` ADD `capabilities_json` text;
