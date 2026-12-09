import { execSync } from "node:child_process";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Stamps a production build with the git commit it was built from, as
 * `<meta name="fitbud-build" content="<sha>">`, so the nightly QA run can record which
 * web commit staging served. FITBUD_BUILD_COMMIT wins; otherwise `git rev-parse HEAD`.
 * No commit, no tag: the build never fails for it.
 */
function buildStamp(): Plugin {
  let commit: string | null = null;
  return {
    name: "fitbud-build-stamp",
    apply: "build",
    configResolved() {
      const fromEnv = process.env.FITBUD_BUILD_COMMIT?.trim().toLowerCase();
      if (fromEnv) {
        commit = fromEnv;
      } else {
        try {
          commit = execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] })
            .toString()
            .trim()
            .toLowerCase();
        } catch {
          commit = null;
        }
      }
      if (commit && !/^[0-9a-f]{7,40}$/.test(commit)) commit = null;
    },
    transformIndexHtml() {
      return commit
        ? [{ tag: "meta", attrs: { name: "fitbud-build", content: commit }, injectTo: "head" }]
        : [];
    },
  };
}

// e2e can run the API on another port (FITBUD_API_PORT / FITBUD_API_URL); default 8787.
const apiTarget =
  process.env.FITBUD_API_URL ??
  `http://127.0.0.1:${process.env.FITBUD_API_PORT ?? "8787"}`;

export default defineConfig({
  plugins: [react(), buildStamp()],
  build: {
    rollupOptions: {
      output: {
        // TWL-16: stable vendor chunks stay cached across app deploys.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/.test(id)) {
            return "vendor-react";
          }
          if (/[\\/]node_modules[\\/]zod[\\/]/.test(id)) return "vendor-zod";
          return undefined;
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: false,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
        // Realtime upgrades go through this proxy too. Without `ws`, the dev
        // server answers the upgrade itself instead of forwarding it, so every
        // handshake fails locally and in e2e — the deployed web Worker does
        // forward it (WD1), so dev would disagree with staging.
        ws: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
