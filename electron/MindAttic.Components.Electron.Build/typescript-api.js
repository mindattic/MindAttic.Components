import { createRequire, registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

/**
 * typescript-eslint needs the TypeScript 6 compiler API; the workspace compiles with TypeScript 7, whose package has
 * no such API. While ESLint runs, `typescript` imported by typescript-eslint or ts-api-utils resolves to the
 * TypeScript 6 this package depends on. Everything else keeps resolving normally.
 */
const typescriptApi = pathToFileURL(createRequire(import.meta.url).resolve("typescript")).href;
const lintModules = /[\\/]node_modules[\\/](?:@typescript-eslint|typescript-eslint|ts-api-utils)[\\/]/;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "typescript" && context.parentURL !== undefined && lintModules.test(context.parentURL)) {
      return { url: typescriptApi, format: "commonjs", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
