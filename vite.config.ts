// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// Netlify sets NETLIFY=true during its builds. There we swap Lovable's default Cloudflare
// packaging (nitro) for Netlify's official TanStack Start plugin; everywhere else is unchanged.
// The plugin is imported only on Netlify: loading it in the Lovable sandbox crashes the dev server.
const isNetlify = process.env["NETLIFY"] === "true";
const netlifyPlugins = isNetlify
  ? [(await import("@netlify/vite-plugin-tanstack-start")).default()]
  : [];

export default defineConfig({
  // Non-secret build marker: Netlify's runtime need not retain its build environment.
  vite: { define: { "import.meta.env.NETLIFY_DEPLOYMENT": JSON.stringify(isNetlify ? "true" : "false") } },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    server: { entry: "server" },
  },
  ...(isNetlify ? { nitro: false as const, plugins: netlifyPlugins } : {}),
});
