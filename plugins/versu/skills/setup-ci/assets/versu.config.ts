// Versu configuration - https://versuhq.github.io/guide/config/configuration-file
//
// ADAPT: with "type": "commonjs" in the root package.json, name this file
// versu.config.mts, or `export default` fails to load.
import type { VersuConfig } from "@versu/core";

export default {
  // Loaded explicitly instead of scanning node_modules
  plugins: ["@versu/plugin-node"], // ADAPT: @versu/plugin-maven, @versu/plugin-gradle, @versu/plugin-python

  // ADAPT: only for "code changes only" - drop this block to keep Versu's
  // defaults (every commit type bumps at least a patch).
  versioning: {
    commitTypes: {
      docs: { stable: "none", prerelease: "none" },
      test: { stable: "none", prerelease: "none" },
      chore: { stable: "none", prerelease: "none" },
      style: { stable: "none", prerelease: "none" },
      ci: { stable: "none", prerelease: "none" },
      build: { stable: "none", prerelease: "none" },
    },
  },
} satisfies VersuConfig;
