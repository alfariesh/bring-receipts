import type { Evidence, MonthStats, Profile, RepoStat, Stats } from "../../shared/types.ts";

/**
 * Reads one year of a user's public GitHub activity and flattens it into a list of
 * "receipts": pull requests, reviews, issues and commits, each with a real URL.
 *
 * With a GITHUB_TOKEN the GraphQL API is used (contribution calendar, diff sizes,
 * review counts). Without one it falls back to the public REST search API, which has
 * much lower rate limits and less detail.
 */

export class GitHubError extends Error {
  code: "not_found" | "rate_limited" | "empty" | "upstream";
  constructor(code: GitHubError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

export type YearOfWork = {
  profile: Profile;
  stats: Stats;
  evidence: Evidence[];
};

const UA = "receipts-year-in-review";
const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

export function isValidUsername(name: string): boolean {
  return USERNAME_RE.test(name);
}

const clip = (text: string | null | undefined, max: number): string => {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

const monthOf = (iso: string): number => Number(iso.slice(5, 7));

// ---------------------------------------------------------------- GraphQL path

const PR_FIELDS = `
  ... on PullRequest {
    title url bodyText createdAt mergedAt state additions deletions changedFiles
    comments { totalCount } reviews { totalCount }
    labels(first: 4) { nodes { name } }
    repository { nameWithOwner stargazerCount isPrivate owner { login } }
  }`;

const USER_QUERY = `
query User($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    login name avatarUrl bio
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      totalPullRequestContributions
      totalPullRequestReviewContributions
      totalIssueContributions
      totalRepositoriesWithContributedCommits
      restrictedContributionsCount
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
      commitContributionsByRepository(maxRepositories: 16) {
        contributions { totalCount }
        repository {
          nameWithOwner url stargazerCount isPrivate
          owner { login } primaryLanguage { name }
        }
      }
    }
  }
}`;

// One search per request: GitHub times out (502) when several large searches share a query.
const PR_QUERY = `
query Prs($q: String!, $n: Int!) {
  search(query: $q, type: ISSUE, first: $n) { issueCount nodes { ${PR_FIELDS} } }
}`;

const REVIEW_QUERY = `
query Reviews($q: String!, $n: Int!) {
  search(query: $q, type: ISSUE, first: $n) {
    issueCount
    nodes { ... on PullRequest {
      title url createdAt mergedAt state author { login }
      repository { nameWithOwner stargazerCount isPrivate owner { login } }
    } }
  }
}`;

const ISSUE_QUERY = `
query Issues($q: String!, $n: Int!) {
  search(query: $q, type: ISSUE, first: $n) {
    issueCount
    nodes { ... on Issue {
      title url bodyText createdAt state comments { totalCount }
      repository { nameWithOwner stargazerCount isPrivate owner { login } }
    } }
  }
}`;

type GqlRepo = {
  nameWithOwner: string;
  stargazerCount: number;
  isPrivate: boolean;
  owner: { login: string };
};

type GqlPr = {
  title?: string;
  url: string;
  bodyText?: string;
  createdAt: string;
  mergedAt: string | null;
  state: "OPEN" | "CLOSED" | "MERGED";
  additions?: number;
  deletions?: number;
  changedFiles?: number;
  comments?: { totalCount: number };
  reviews?: { totalCount: number };
  labels?: { nodes: { name: string }[] };
  author?: { login: string } | null;
  repository: GqlRepo;
};

type GqlSearch = { issueCount: number; nodes: (GqlPr | Record<string, never>)[] };

type GqlUser = {
  login: string;
  name: string | null;
  avatarUrl: string;
  bio: string | null;
  contributionsCollection: {
    totalCommitContributions: number;
    totalPullRequestContributions: number;
    totalPullRequestReviewContributions: number;
    totalIssueContributions: number;
    totalRepositoriesWithContributedCommits: number;
    restrictedContributionsCount: number;
    contributionCalendar: {
      totalContributions: number;
      weeks: { contributionDays: { date: string; contributionCount: number }[] }[];
    };
    commitContributionsByRepository: {
      contributions: { totalCount: number };
      repository: GqlRepo & { url: string; primaryLanguage: { name: string } | null };
    }[];
  };
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function graphql<T>(token: string, query: string, variables: Record<string, string | number>): Promise<T> {
  let res: Response | null = null;
  // GitHub's GraphQL endpoint answers 502/504 when a query runs long; one retry usually clears it.
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "user-agent": UA,
      },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status < 500) break;
    await sleep(600 * (attempt + 1));
  }
  if (!res) throw new GitHubError("upstream", "GitHub did not answer.");
  if (res.status === 401) throw new GitHubError("upstream", "The server's GitHub token was rejected.");
  if (res.status === 403 || res.status === 429) {
    throw new GitHubError("rate_limited", "GitHub is rate limiting this app. Try again in a minute.");
  }
  if (!res.ok) throw new GitHubError("upstream", `GitHub answered ${res.status}. Try again in a moment.`);
  const body = (await res.json()) as { data?: T; errors?: { type?: string; message: string }[] };
  if (body.errors?.some((e) => e.type === "NOT_FOUND")) {
    throw new GitHubError("not_found", "No GitHub user with that name.");
  }
  if (body.errors?.some((e) => e.type === "RATE_LIMITED")) {
    throw new GitHubError("rate_limited", "GitHub is rate limiting this app. Try again in a minute.");
  }
  if (!body.data) throw new GitHubError("upstream", body.errors?.[0]?.message ?? "GitHub returned no data.");
  return body.data;
}

/** A search that fails is treated as empty: one slow quarter should not sink the whole year. */
async function search(token: string, query: string, q: string, n: number): Promise<GqlSearch> {
  try {
    const data = await graphql<{ search: GqlSearch }>(token, query, { q, n });
    return data.search;
  } catch (err) {
    if (err instanceof GitHubError && err.code === "upstream") return { issueCount: 0, nodes: [] };
    throw err;
  }
}

// ------------------------------------------------------------------- REST path

type RestCommit = {
  sha: string;
  html_url: string;
  commit: { message: string; author: { date: string } };
  repository: { full_name: string; owner: { login: string }; private: boolean };
};

type RestIssue = {
  title: string;
  html_url: string;
  body: string | null;
  created_at: string;
  closed_at: string | null;
  state: "open" | "closed";
  comments: number;
  repository_url: string;
  pull_request?: { merged_at: string | null };
  labels: { name: string }[];
};

async function rest<T>(path: string, token: string | undefined): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": UA,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  if (res.status === 404) throw new GitHubError("not_found", "No GitHub user with that name.");
  if (res.status === 403 || res.status === 429) {
    throw new GitHubError("rate_limited", "GitHub is rate limiting this app. Try again in a minute.");
  }
  if (res.status === 422) throw new GitHubError("not_found", "GitHub cannot search that user's activity.");
  if (!res.ok) throw new GitHubError("upstream", `GitHub answered ${res.status}.`);
  return (await res.json()) as T;
}

const TRIVIAL_COMMIT = /^(merge (pull request|branch|remote)|wip\b|fix(ed)? typos?\b|typo\b|update readme|initial commit|bump\b|chore\(deps|\.+$)/i;

/** Commit messages, newest first. Works with or without a token. */
async function fetchCommits(login: string, year: number, token: string | undefined, pages: number) {
  const out: RestCommit[] = [];
  for (let page = 1; page <= pages; page++) {
    const q = encodeURIComponent(`author:${login} author-date:${year}-01-01..${year}-12-31`);
    try {
      const data = await rest<{ items: RestCommit[] }>(
        `/search/commits?q=${q}&sort=author-date&order=desc&per_page=100&page=${page}`,
        token,
      );
      out.push(...data.items);
      if (data.items.length < 100) break;
    } catch (err) {
      // Commits are a bonus on top of pull requests; never fail the whole run for them.
      if (out.length === 0 && err instanceof GitHubError && err.code === "not_found") break;
      break;
    }
  }
  return out;
}

/** Keeps a spread of meaningful commits: at most `perMonth` per month, no noise, no duplicates. */
function pickCommits(commits: RestCommit[], perMonth: number): RestCommit[] {
  const seen = new Set<string>();
  const byMonth = new Map<number, RestCommit[]>();
  for (const c of commits) {
    if (c.repository.private) continue;
    const subject = c.commit.message.split("\n")[0].trim();
    if (subject.length < 12 || TRIVIAL_COMMIT.test(subject)) continue;
    const key = `${c.repository.full_name}:${subject.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const m = monthOf(c.commit.author.date);
    const bucket = byMonth.get(m) ?? [];
    if (bucket.length < perMonth) bucket.push(c);
    byMonth.set(m, bucket);
  }
  return [...byMonth.values()].flat();
}

// --------------------------------------------------------------------- assemble

function emptyMonths(year: number): MonthStats[] {
  return Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    contributions: 0,
    prsMerged: 0,
    prsOpened: 0,
    reviews: 0,
    commits: 0,
    days: Array.from({ length: new Date(Date.UTC(year, i + 1, 0)).getUTCDate() }, () => 0),
  }));
}

function longestStreak(months: MonthStats[]): number {
  let best = 0;
  let run = 0;
  for (const m of months) {
    for (const d of m.days) {
      run = d > 0 ? run + 1 : 0;
      if (run > best) best = run;
    }
  }
  return best;
}

type Draft = Omit<Evidence, "id">;

function finalize(drafts: Draft[]): Evidence[] {
  const order: Record<Evidence["kind"], number> = { pr: 0, review: 1, issue: 2, commit: 3, repo: 4, note: 5 };
  return drafts
    .sort((a, b) => order[a.kind] - order[b.kind] || a.date.localeCompare(b.date))
    .map((d, i) => ({ id: `E${i + 1}`, ...d }));
}

export async function fetchYear(loginInput: string, year: number, token: string | undefined): Promise<YearOfWork> {
  if (!isValidUsername(loginInput)) throw new GitHubError("not_found", "That is not a valid GitHub username.");
  return token ? viaGraphql(loginInput, year, token) : viaRest(loginInput, year);
}

async function viaGraphql(loginInput: string, year: number, token: string): Promise<YearOfWork> {
  const range = (a: string, b: string) => `${year}-${a}..${year}-${b}`;
  const prq = (r: string) => `author:${loginInput} is:pr is:public created:${r} sort:created-desc`;
  const all = range("01-01", "12-31");
  const [userData, q1, q2, q3, q4, rev, iss, rawCommits] = await Promise.all([
    graphql<{ user: GqlUser | null }>(token, USER_QUERY, {
      login: loginInput,
      from: `${year}-01-01T00:00:00Z`,
      to: `${year}-12-31T23:59:59Z`,
    }),
    search(token, PR_QUERY, prq(range("01-01", "03-31")), 50),
    search(token, PR_QUERY, prq(range("04-01", "06-30")), 50),
    search(token, PR_QUERY, prq(range("07-01", "09-30")), 50),
    search(token, PR_QUERY, prq(range("10-01", "12-31")), 50),
    search(token, REVIEW_QUERY, `reviewed-by:${loginInput} -author:${loginInput} is:pr is:public created:${all} sort:created-desc`, 40),
    search(token, ISSUE_QUERY, `author:${loginInput} is:issue is:public created:${all} sort:comments-desc`, 30),
    fetchCommits(loginInput, year, token, 2),
  ]);

  if (!userData.user) throw new GitHubError("not_found", "No GitHub user with that name.");
  const user = userData.user;
  const login = user.login;
  const cc = user.contributionsCollection;
  const months = emptyMonths(year);
  const drafts: Draft[] = [];

  let busiest: Stats["busiestDay"] = null;
  for (const week of cc.contributionCalendar.weeks) {
    for (const day of week.contributionDays) {
      if (!day.date.startsWith(String(year))) continue;
      const m = months[monthOf(day.date) - 1];
      m.contributions += day.contributionCount;
      m.days[Number(day.date.slice(8, 10)) - 1] = day.contributionCount;
      if (day.contributionCount > 0 && (!busiest || day.contributionCount > busiest.count)) {
        busiest = { date: day.date, count: day.contributionCount };
      }
    }
  }

  let linesAdded = 0;
  let linesDeleted = 0;
  let prsMerged = 0;
  const prs = [q1, q2, q3, q4].flatMap((s) => s.nodes).filter((n): n is GqlPr => "url" in n);
  for (const pr of prs) {
    if (pr.repository.isPrivate) continue;
    const merged = pr.state === "MERGED" && pr.mergedAt;
    const date = (merged ? pr.mergedAt! : pr.createdAt).slice(0, 10);
    const inYear = date.startsWith(String(year));
    const month = inYear ? monthOf(date) : monthOf(pr.createdAt);
    months[monthOf(pr.createdAt) - 1].prsOpened++;
    if (merged) {
      prsMerged++;
      if (inYear) months[month - 1].prsMerged++;
      linesAdded += pr.additions ?? 0;
      linesDeleted += pr.deletions ?? 0;
    }
    drafts.push({
      kind: "pr",
      title: clip(pr.title, 140),
      url: pr.url,
      repo: pr.repository.nameWithOwner,
      date: inYear ? date : pr.createdAt.slice(0, 10),
      month,
      state: merged ? "merged" : pr.state === "OPEN" ? "open" : "closed",
      additions: pr.additions,
      deletions: pr.deletions,
      files: pr.changedFiles,
      comments: (pr.comments?.totalCount ?? 0) + (pr.reviews?.totalCount ?? 0),
      stars: pr.repository.stargazerCount,
      external: pr.repository.owner.login.toLowerCase() !== login.toLowerCase(),
      labels: pr.labels?.nodes.map((l) => l.name) ?? [],
      snippet: clip(pr.bodyText, 220),
    });
  }

  for (const node of rev.nodes) {
    if (!("url" in node) || node.repository.isPrivate) continue;
    const date = node.createdAt.slice(0, 10);
    months[monthOf(date) - 1].reviews++;
    drafts.push({
      kind: "review",
      title: clip(`Reviewed: ${node.title}${node.author ? ` (by @${node.author.login})` : ""}`, 150),
      url: node.url,
      repo: node.repository.nameWithOwner,
      date,
      month: monthOf(date),
      state: node.state === "MERGED" ? "merged" : node.state === "OPEN" ? "open" : "closed",
      stars: node.repository.stargazerCount,
      external: node.repository.owner.login.toLowerCase() !== login.toLowerCase(),
    });
  }

  for (const node of iss.nodes) {
    if (!("url" in node) || node.repository.isPrivate) continue;
    const date = node.createdAt.slice(0, 10);
    drafts.push({
      kind: "issue",
      title: clip(node.title, 140),
      url: node.url,
      repo: node.repository.nameWithOwner,
      date,
      month: monthOf(date),
      state: (node.state as string) === "OPEN" ? "open" : "closed",
      comments: node.comments?.totalCount ?? 0,
      stars: node.repository.stargazerCount,
      external: node.repository.owner.login.toLowerCase() !== login.toLowerCase(),
      snippet: clip(node.bodyText, 160),
    });
  }

  const topRepos: RepoStat[] = cc.commitContributionsByRepository
    .filter((r) => !r.repository.isPrivate)
    .map((r) => ({
      name: r.repository.nameWithOwner,
      url: r.repository.url,
      commits: r.contributions.totalCount,
      stars: r.repository.stargazerCount,
      external: r.repository.owner.login.toLowerCase() !== login.toLowerCase(),
      language: r.repository.primaryLanguage?.name ?? "",
    }))
    .sort((a, b) => b.commits - a.commits);

  for (const repo of topRepos.slice(0, 10)) {
    drafts.push({
      kind: "repo",
      title: `${repo.commits} commits to ${repo.name} in ${year}${repo.language ? ` (${repo.language})` : ""}`,
      url: `${repo.url}/commits?author=${login}&since=${year}-01-01&until=${year}-12-31`,
      repo: repo.name,
      date: `${year}-12-31`,
      month: 12,
      stars: repo.stars,
      external: repo.external,
    });
  }

  addCommits(drafts, months, pickCommits(rawCommits, prs.length > 40 ? 4 : 8), login);

  const stats: Stats = {
    contributions: cc.contributionCalendar.totalContributions,
    commits: cc.totalCommitContributions,
    prsOpened: cc.totalPullRequestContributions,
    prsMerged,
    reviews: cc.totalPullRequestReviewContributions,
    issues: cc.totalIssueContributions,
    repos: cc.totalRepositoriesWithContributedCommits,
    privateContributions: cc.restrictedContributionsCount,
    linesAdded,
    linesDeleted,
    longestStreak: longestStreak(months),
    busiestDay: busiest,
    months,
    topRepos: topRepos.slice(0, 8),
    source: "graphql",
  };

  const evidence = finalize(drafts);
  if (evidence.length === 0) {
    throw new GitHubError(
      "empty",
      cc.restrictedContributionsCount > 0
        ? `@${login} has ${cc.restrictedContributionsCount} private contributions in ${year} but no public ones. Paste your own receipts instead.`
        : `@${login} has no public GitHub activity in ${year}.`,
    );
  }

  return {
    profile: { login, name: user.name ?? login, avatarUrl: user.avatarUrl, bio: user.bio ?? "" },
    stats,
    evidence,
  };
}

function addCommits(drafts: Draft[], months: MonthStats[], commits: RestCommit[], login: string) {
  for (const c of commits) {
    const date = c.commit.author.date.slice(0, 10);
    const m = monthOf(date);
    if (m < 1 || m > 12) continue;
    months[m - 1].commits++;
    const [subject, ...rest] = c.commit.message.split("\n");
    drafts.push({
      kind: "commit",
      title: clip(subject, 140),
      url: c.html_url,
      repo: c.repository.full_name,
      date,
      month: m,
      external: c.repository.owner.login.toLowerCase() !== login.toLowerCase(),
      snippet: clip(rest.join(" "), 140),
    });
  }
}

async function viaRest(loginInput: string, year: number): Promise<YearOfWork> {
  const user = await rest<{ login: string; name: string | null; avatar_url: string; bio: string | null }>(
    `/users/${loginInput}`,
    undefined,
  );
  const login = user.login;
  // One search per quarter, so a busy December cannot crowd the rest of the year out of the results.
  const quarters = [
    ["01-01", "03-31"],
    ["04-01", "06-30"],
    ["07-01", "09-30"],
    ["10-01", "12-31"],
  ];
  const [settled, rawCommits] = await Promise.all([
    Promise.allSettled(
      quarters.map(([from, to]) => {
        const q = encodeURIComponent(`author:${login} type:pr is:public created:${year}-${from}..${year}-${to}`);
        return rest<{ total_count: number; items: RestIssue[] }>(
          `/search/issues?q=${q}&sort=created&order=desc&per_page=40`,
          undefined,
        );
      }),
    ),
    fetchCommits(login, year, undefined, 1),
  ]);
  const answered = settled.filter((r) => r.status === "fulfilled");
  if (answered.length === 0) throw (settled[0] as PromiseRejectedResult).reason;
  const prPage = {
    total_count: answered.reduce((sum, r) => sum + r.value.total_count, 0),
    items: answered.flatMap((r) => r.value.items),
  };

  const months = emptyMonths(year);
  const drafts: Draft[] = [];
  let prsMerged = 0;
  for (const pr of prPage.items) {
    const repo = pr.repository_url.replace("https://api.github.com/repos/", "");
    const mergedAt = pr.pull_request?.merged_at ?? null;
    const date = (mergedAt ?? pr.created_at).slice(0, 10);
    const inYear = date.startsWith(String(year));
    const month = inYear ? monthOf(date) : monthOf(pr.created_at);
    months[monthOf(pr.created_at) - 1].prsOpened++;
    if (mergedAt) {
      prsMerged++;
      if (inYear) months[month - 1].prsMerged++;
    }
    drafts.push({
      kind: "pr",
      title: clip(pr.title, 140),
      url: pr.html_url,
      repo,
      date: inYear ? date : pr.created_at.slice(0, 10),
      month,
      state: mergedAt ? "merged" : pr.state,
      comments: pr.comments,
      external: repo.split("/")[0].toLowerCase() !== login.toLowerCase(),
      labels: pr.labels.slice(0, 4).map((l) => l.name),
      snippet: clip(pr.body, 220),
    });
  }

  const picked = pickCommits(rawCommits, 8);
  addCommits(drafts, months, picked, login);

  // No contribution calendar without a token: approximate it from the receipts we do have.
  for (const d of drafts) {
    const m = months[d.month - 1];
    const day = Number(d.date.slice(8, 10)) - 1;
    if (day >= 0 && day < m.days.length) m.days[day]++;
    m.contributions++;
  }

  const repoCounts = new Map<string, number>();
  for (const c of rawCommits) {
    if (!c.repository.private) repoCounts.set(c.repository.full_name, (repoCounts.get(c.repository.full_name) ?? 0) + 1);
  }
  const topRepos: RepoStat[] = [...repoCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, commits]) => ({
      name,
      url: `https://github.com/${name}`,
      commits,
      stars: 0,
      external: name.split("/")[0].toLowerCase() !== login.toLowerCase(),
      language: "",
    }));

  const evidence = finalize(drafts);
  if (evidence.length === 0) throw new GitHubError("empty", `@${login} has no public GitHub activity in ${year}.`);

  let busiest: Stats["busiestDay"] = null;
  months.forEach((m) =>
    m.days.forEach((count, i) => {
      if (count > 0 && (!busiest || count > busiest.count)) {
        busiest = { date: `${year}-${String(m.month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`, count };
      }
    }),
  );

  return {
    profile: { login, name: user.name ?? login, avatarUrl: user.avatar_url, bio: user.bio ?? "" },
    stats: {
      contributions: drafts.length,
      commits: rawCommits.length,
      prsOpened: prPage.total_count,
      prsMerged,
      reviews: 0,
      issues: 0,
      repos: repoCounts.size,
      privateContributions: 0,
      linesAdded: 0,
      linesDeleted: 0,
      longestStreak: longestStreak(months),
      busiestDay: busiest,
      months,
      topRepos,
      source: "rest",
    },
    evidence,
  };
}

/** Turns pasted lines ("Led the billing migration https://…") into note receipts. */
export function parseExtraReceipts(extra: string, year: number, startIndex: number): Evidence[] {
  const lines = extra
    .split("\n")
    // Strip a list marker ("- ", "3. "), but not the digits of a leading date such as 2026-05-12.
    .map((l) => l.replace(/^\s*(?:[-*•]\s+|\d{1,2}[.)]\s+)/, "").trim())
    .filter((l) => l.length >= 8)
    .slice(0, 40);
  return lines.map((line, i) => {
    const url = line.match(/https?:\/\/[^\s)>\]]+/)?.[0] ?? "";
    const dateMatch = line.match(new RegExp(`\\b${year}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])\\b`));
    const date = dateMatch?.[0] ?? `${year}-12-31`;
    const title = clip(line.replace(url, "").replace(dateMatch?.[0] ?? "\u0000", "").replace(/[\s—–:-]+$/, ""), 200);
    let repo = "your notes";
    try {
      if (url) repo = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      // Not a parsable URL: keep the default label.
    }
    return {
      id: `E${startIndex + i + 1}`,
      kind: "note" as const,
      title: title || clip(line, 200),
      url,
      repo,
      date,
      month: monthOf(date),
    };
  });
}
