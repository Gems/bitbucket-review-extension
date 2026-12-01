import { describe, expect, it } from "vitest";
import { ContextStore, filePath } from "../src/review/context";
import { DIFFSTAT_URL, diffstatBody, fakeFetcher, json, MERGE_BASE_URL, PR_URL, prBody } from "./fakes";

const PR = { workspace: "ws", repo: "repo", id: 7 };

describe("ContextStore", () => {
  it("keeps only Markdown files and memoizes the merge base", async () => {
    const { api, calls } = fakeFetcher({
      [PR_URL]: json(prBody()),
      [DIFFSTAT_URL]: json(diffstatBody),
      [MERGE_BASE_URL]: json({ hash: "base1" }),
    });
    const store = new ContextStore(api);
    const ctx = await store.get(PR);
    expect(ctx.files.map(filePath)).toEqual(["docs/a.md", "new.md", "gone.markdown", "big.md"]);
    expect(await ctx.mergeBase()).toBe("base1");
    expect(await ctx.mergeBase()).toBe("base1");
    expect(calls.filter((c) => c.url === MERGE_BASE_URL)).toHaveLength(1);
    expect(await store.get(PR)).toBe(ctx);
  });

  it("does not cache a failed load", async () => {
    let fail = true;
    const { api } = fakeFetcher({
      [PR_URL]: () => (fail ? new Response("", { status: 500 }) : json(prBody())()),
      [DIFFSTAT_URL]: json(diffstatBody),
    });
    const store = new ContextStore(api);
    await expect(store.get(PR)).rejects.toMatchObject({ status: 500 });
    fail = false;
    expect((await store.get(PR)).files).toHaveLength(4);
  });

  it("does not cache a failed merge base", async () => {
    let fail = true;
    const { api } = fakeFetcher({
      [PR_URL]: json(prBody()),
      [DIFFSTAT_URL]: json(diffstatBody),
      [MERGE_BASE_URL]: () => (fail ? new Response("", { status: 502 }) : json({ hash: "base1" })()),
    });
    const ctx = await new ContextStore(api).get(PR);
    await expect(ctx.mergeBase()).rejects.toMatchObject({ status: 502 });
    fail = false;
    expect(await ctx.mergeBase()).toBe("base1");
  });

  it("reloads the context when the source commit changes", async () => {
    let src = "src1";
    const { api } = fakeFetcher({
      [PR_URL]: () => json(prBody(src))(),
      [DIFFSTAT_URL]: json(diffstatBody),
      "/!api/2.0/repositories/ws/repo/diffstat/src2..dst1?topic=true": json({ values: [diffstatBody.values[0]] }),
    });
    const store = new ContextStore(api);
    const first = await store.refresh(PR);
    expect(first.changed).toBe(false);
    src = "src2";
    const second = await store.refresh(PR);
    expect(second.changed).toBe(true);
    expect(second.context.source.commit).toBe("src2");
    expect(second.context.files.map(filePath)).toEqual(["docs/a.md"]);
  });

  it("marks fork PRs and loads no diffstat", async () => {
    const { api, calls } = fakeFetcher({ [PR_URL]: json(prBody("src1", "dst1", "someone/fork")) });
    const ctx = await new ContextStore(api).get(PR);
    expect(ctx.fork).toBe(true);
    expect(ctx.files).toEqual([]);
    expect(calls.map((c) => c.url)).toEqual([PR_URL]);
  });
});
