// Lets `node --test` read the TypeScript sources: « @/ » paths and imports without extension.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

// Nothing on disk: neither the demo state nor the files received.
process.env.DEMO_STATE_FILE = "";

const SRC = new URL("../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    const local = specifier.startsWith("@/") ? new URL(specifier.slice(2), SRC) : specifier.startsWith(".") && context.parentURL ? new URL(specifier, context.parentURL) : null;
    if (local) {
      for (const suffix of ["", ".ts", ".tsx", "/index.ts"]) {
        const candidate = new URL(local.href + suffix);
        if (/\.\w+$/.test(candidate.pathname) && existsSync(fileURLToPath(candidate))) return { url: candidate.href, format: candidate.pathname.endsWith(".ts") ? "module-typescript" : undefined, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
});
