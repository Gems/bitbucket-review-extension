// PR page detection (spec R1).

export type PrRef = { workspace: string; repo: string; id: number };

const PR_PATH = /^\/([^/]+)\/([^/]+)\/pull-requests\/(\d+)(?:\/|$)/;

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** Parses a Bitbucket Cloud PR path, for example "/ws/repo/pull-requests/12/diff". */
export function parsePrPath(pathname: string): PrRef | null {
  const m = PR_PATH.exec(pathname);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  return { workspace: decode(m[1]), repo: decode(m[2]), id: Number(m[3]) };
}

const OVERVIEW_PATH = /^\/[^/]+\/[^/]+\/pull-requests\/\d+(?:\/overview)?\/?$/;

/** True on the Overview tab of a PR: the PR path alone, or with the segment "overview" (spec B3). */
export function isOverview(pathname: string): boolean {
  return OVERVIEW_PATH.test(pathname);
}

const PIPELINE_PATH = /^\/([^/]+)\/([^/]+)\/pipelines\/results\/(\d+)(?:\/|$)/;

/** The repository and build number of a Bitbucket Pipelines run from its result URL on bitbucket.org; null for other URLs (spec B2). */
export function parsePipelineUrl(url: string): { fullName: string; buildNumber: number } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== "bitbucket.org") return null;
  const m = PIPELINE_PATH.exec(u.pathname);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  return { fullName: `${decode(m[1])}/${decode(m[2])}`, buildNumber: Number(m[3]) };
}

export function prKey(pr: PrRef): string {
  return `${pr.workspace}/${pr.repo}#${pr.id}`;
}
