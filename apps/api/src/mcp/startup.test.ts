import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { expect, it } from "vitest";

/** Files the Worker evaluates when it starts: `import` and `export … from`, not `import()` or types. */
function startupImports(entry: string): Map<string, string> {
  const packages = new Map<string, string>();
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    const pattern = /^(?:import|export)\s(?!type\b)(?:[^;"']*?\sfrom\s+)?["']([^"']+)["']/gm;
    for (const match of source.matchAll(pattern)) {
      const from = match[1]!;
      if (!from.startsWith(".")) {
        packages.set(from, file);
        continue;
      }
      const base = resolve(dirname(file), from.replace(/\.js$/, ""));
      const next = [`${base}.ts`, resolve(base, "index.ts")].find((path) => existsSync(path));
      if (next) queue.push(next);
    }
  }
  expect(seen.size).toBeGreaterThan(100);
  return packages;
}

it("does not load the MCP library when the API starts (D-AIMCP-29)", () => {
  const packages = startupImports(resolve(import.meta.dirname, "../index.ts"));
  expect(packages.has("hono")).toBe(true);
  expect([...packages.keys()].filter((name) => /^zod4|^@modelcontextprotocol/.test(name))).toEqual([]);
});
