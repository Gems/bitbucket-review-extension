// Content script entry point.
import { createApp } from "./app";
import { createApi } from "./bitbucket/api";
import { buildIconStore, buildStatsStore, loadMode, loadTextWidth, saveMode, saveTextWidth } from "./settings";

// The saved mode and text width load first, so cards start in them without a switch from Diff.
void Promise.all([loadMode(), loadTextWidth()]).then(([initialMode, initialTextWidth]) =>
  createApp({
    doc: document,
    location: window.location,
    api: createApi(),
    initialMode,
    saveMode,
    initialTextWidth,
    saveTextWidth,
    buildStats: buildStatsStore,
    buildIcons: buildIconStore,
  }).start(),
);
