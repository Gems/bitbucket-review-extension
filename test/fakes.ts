import { createApi, type Fetcher } from "../src/bitbucket/api";

export type Call = { url: string; init: RequestInit };

/** A fetcher that answers from a map of URL to response factory and records calls. */
export function fakeFetcher(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: Call[] = [];
  const fetcher: Fetcher = async (url, init) => {
    calls.push({ url, init });
    const route = routes[url];
    if (!route) return new Response("not found", { status: 404 });
    return route();
  };
  return { fetcher, calls, api: createApi(fetcher) };
}

export const json = (body: unknown, status = 200) => () =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export const text = (body: string, headers: Record<string, string> = {}) => () =>
  new Response(body, { status: 200, headers });

export const PR_URL = "/!api/2.0/repositories/ws/repo/pullrequests/7";
export const DIFFSTAT_URL = "/!api/2.0/repositories/ws/repo/diffstat/src1..dst1?topic=true";
export const MERGE_BASE_URL = "/!api/2.0/repositories/ws/repo/merge-base/src1..dst1";

export const prBody = (src = "src1", dst = "dst1", srcRepo = "ws/repo") => ({
  source: { commit: { hash: src }, repository: { full_name: srcRepo } },
  destination: { commit: { hash: dst }, repository: { full_name: "ws/repo" } },
});

export const diffstatBody = {
  values: [
    { status: "modified", old: { path: "docs/a.md" }, new: { path: "docs/a.md" } },
    { status: "renamed", old: { path: "old.md" }, new: { path: "new.md" } },
    { status: "added", old: null, new: { path: "src/code.ts" } },
    { status: "removed", old: { path: "gone.markdown" }, new: null },
    { status: "modified", old: { path: "big.md", attributes: "lfs" }, new: { path: "big.md", attributes: "lfs" } },
  ],
};
