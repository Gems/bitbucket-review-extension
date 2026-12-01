// PR context (spec "Data flow", steps 2 and 4): repositories, commits, merge
// base, and the Markdown file list. Failed loads are never cached (R12).
import type { Api, DiffstatEntry, PrInfo, RepoRev } from "../bitbucket/api";
import { prKey, type PrRef } from "../bitbucket/route";

const MARKDOWN_PATH = /\.(md|markdown)$/i;

export type MdFile = DiffstatEntry;

export type PrContext = {
  pr: PrRef;
  source: RepoRev;
  destination: RepoRev;
  /** True when the source repository differs from the destination (spec D7). */
  fork: boolean;
  files: MdFile[];
  /** True when the diffstat had more pages than the cap. */
  truncated: boolean;
  mergeBase(signal?: AbortSignal): Promise<string>;
};

/** True for a path that gets the Diff / Rich diff switch (spec R2). */
export function isMarkdownPath(path: string): boolean {
  return MARKDOWN_PATH.test(path);
}

export function isMarkdownFile(entry: DiffstatEntry): boolean {
  const path = entry.status === "removed" ? entry.oldPath : entry.newPath;
  return path !== undefined && isMarkdownPath(path);
}

export function filePath(file: MdFile): string {
  return (file.status === "removed" ? file.oldPath : file.newPath) ?? "";
}

function sameCommits(a: PrInfo, b: PrInfo): boolean {
  return a.source.commit === b.source.commit && a.destination.commit === b.destination.commit;
}

export class ContextStore {
  private readonly contexts = new Map<string, Promise<PrContext>>();

  constructor(private readonly api: Api) {}

  /** Returns the cached context, or loads it. A rejected load is removed from the cache. */
  get(pr: PrRef, signal?: AbortSignal): Promise<PrContext> {
    const key = prKey(pr);
    const cached = this.contexts.get(key);
    if (cached) return cached;
    const loading = this.api.pullRequest(pr, signal).then((info) => this.build(pr, info, signal));
    this.contexts.set(key, loading);
    loading.catch(() => {
      if (this.contexts.get(key) === loading) this.contexts.delete(key);
    });
    return loading;
  }

  /** Reloads the PR metadata. If a commit changed, reloads the whole context. */
  async refresh(pr: PrRef, signal?: AbortSignal): Promise<{ context: PrContext; changed: boolean }> {
    const current = await this.get(pr, signal);
    const info = await this.api.pullRequest(pr, signal);
    if (sameCommits(current, info)) return { context: current, changed: false };
    const loading = this.build(pr, info, signal);
    const key = prKey(pr);
    this.contexts.set(key, loading);
    loading.catch(() => {
      if (this.contexts.get(key) === loading) this.contexts.delete(key);
    });
    return { context: await loading, changed: true };
  }

  clear(): void {
    this.contexts.clear();
  }

  private async build(pr: PrRef, info: PrInfo, signal?: AbortSignal): Promise<PrContext> {
    const fork = info.source.fullName !== info.destination.fullName;
    const { entries, truncated } = fork
      ? { entries: [], truncated: false }
      : await this.api.diffstat(info.destination, info.source, signal);
    let base: Promise<string> | undefined;
    const api = this.api;
    return {
      pr,
      source: info.source,
      destination: info.destination,
      fork,
      files: entries.filter(isMarkdownFile),
      truncated,
      mergeBase(s?: AbortSignal): Promise<string> {
        if (!base) {
          const loading = api.mergeBase(info.destination, info.source, s);
          base = loading;
          loading.catch(() => {
            if (base === loading) base = undefined;
          });
        }
        return base;
      },
    };
  }
}
