import { defineConfig } from "vite";

// GitHub Pages serves this project site from "/" + repository name + "/".
// Local development and preview keep serving from the root.
const repository = process.env.GITHUB_REPOSITORY?.split("/")[1];
const isUserSite = repository?.endsWith(".github.io");
const base =
  process.env.GITHUB_ACTIONS && repository && !isUserSite
    ? `/${repository}/`
    : "/";

export default defineConfig({
  base,
  build: {
    target: "es2022",
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: false
  }
});
