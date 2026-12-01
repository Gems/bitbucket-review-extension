import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

// Invariant I7: no extension APIs except storage.local in src/settings.ts, no page storage, no messages.
const extensionGlobals = ["chrome", "browser"].map((name) => ({
  name,
  message: "Invariant I7: use extension APIs only in src/settings.ts.",
}));
const pageStorageGlobals = ["localStorage", "sessionStorage", "indexedDB"].map((name) => ({
  name,
  message: "Invariant I7: the page can read this storage; use src/settings.ts.",
}));
const storageAndExtensionGlobals = [...extensionGlobals, ...pageStorageGlobals];

// Invariant I3: only the module src/bitbucket/api.ts sends requests.
const networkGlobals = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"].map((name) => ({
  name,
  message: "Invariant I3: send requests only through src/bitbucket/api.ts.",
}));

// Invariant I2: no HTML strings reach the page; DOMPurify returns DOM fragments.
const htmlGlobals = [{ name: "DOMParser", message: "Invariant I2: build DOM nodes with DOM methods." }];

const htmlProperties = ["innerHTML", "outerHTML", "insertAdjacentHTML"].map((property) => ({
  property,
  message: "Invariant I2: build DOM nodes with DOM methods.",
}));

// Invariant I6: a tick never walks the page's text nodes.
const walkerProperties = ["createTreeWalker", "createNodeIterator"].map((property) => ({
  property,
  message: "Invariant I6: walk text nodes only in src/markdown/words.ts.",
}));

const networkProperties = [
  { object: "window", property: "fetch", message: "Invariant I3: send requests only through src/bitbucket/api.ts." },
  { object: "globalThis", property: "fetch", message: "Invariant I3: send requests only through src/bitbucket/api.ts." },
];

export default defineConfig(
  { ignores: ["dist/", "node_modules/", "coverage/"] },
  js.configs.recommended,
  tseslint.configs.strict,
  {
    files: ["scripts/**/*.mjs", "eslint.config.js"],
    languageOptions: {
      globals: { process: "readonly", console: "readonly", URL: "readonly" },
    },
  },
  {
    files: ["src/**/*.ts"],
    rules: {
      "no-restricted-globals": ["error", ...storageAndExtensionGlobals, ...networkGlobals, ...htmlGlobals],
      "no-restricted-properties": ["error", ...htmlProperties, ...walkerProperties, ...networkProperties],
    },
  },
  {
    files: ["src/bitbucket/api.ts"],
    rules: {
      "no-restricted-globals": ["error", ...storageAndExtensionGlobals, ...htmlGlobals],
      "no-restricted-properties": ["error", ...htmlProperties, ...walkerProperties],
    },
  },
  {
    files: ["src/settings.ts"],
    rules: {
      "no-restricted-globals": ["error", ...pageStorageGlobals, ...networkGlobals, ...htmlGlobals],
    },
  },
  {
    files: ["src/markdown/words.ts"],
    rules: {
      "no-restricted-properties": ["error", ...htmlProperties, ...networkProperties],
    },
  },
);
