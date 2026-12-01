// Content script entry point.
import { createApp } from "./app";
import { createApi } from "./bitbucket/api";
import { buildIconStore, buildStatsStore, loadMode, saveMode } from "./settings";

// The saved mode loads first, so cards start in it without a switch from Diff.
void loadMode().then((initialMode) =>
  createApp({ doc: document, location: window.location, api: createApi(), initialMode, saveMode, buildStats: buildStatsStore, buildIcons: buildIconStore }).start(),
);
