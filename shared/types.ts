// Types shared by the Netlify Functions and the React client.

export type EvidenceKind = "pr" | "review" | "issue" | "commit" | "repo" | "note";

export type Evidence = {
  /** Stable id inside one review, e.g. "E12". The model may only cite these. */
  id: string;
  kind: EvidenceKind;
  title: string;
  /** Empty string when a pasted note has no link. */
  url: string;
  repo: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** 1-12 */
  month: number;
  state?: "merged" | "open" | "closed";
  additions?: number;
  deletions?: number;
  files?: number;
  comments?: number;
  stars?: number;
  /** True when the repository is not owned by the user. */
  external?: boolean;
  labels?: string[];
  snippet?: string;
};

export type MonthStats = {
  month: number;
  contributions: number;
  prsMerged: number;
  prsOpened: number;
  reviews: number;
  commits: number;
  /** Contribution count per day of the month, for the barcode strip. */
  days: number[];
};

export type RepoStat = {
  name: string;
  url: string;
  commits: number;
  stars: number;
  external: boolean;
  language: string;
};

export type Stats = {
  contributions: number;
  commits: number;
  prsOpened: number;
  prsMerged: number;
  reviews: number;
  issues: number;
  repos: number;
  /** Contributions GitHub counted in private repositories (not readable here). */
  privateContributions: number;
  linesAdded: number;
  linesDeleted: number;
  longestStreak: number;
  busiestDay: { date: string; count: number } | null;
  months: MonthStats[];
  topRepos: RepoStat[];
  /** "graphql" when a server token was available, otherwise the public REST fallback. */
  source: "graphql" | "rest";
};

export type Profile = {
  login: string;
  name: string;
  avatarUrl: string;
  bio: string;
};

export type Claim = {
  statement: string;
  /** Evidence ids that survived server-side validation. Never empty. */
  evidence: string[];
  /** Month (1-12) the claim lands in, derived from its evidence. */
  month: number;
};

export type CriterionStatus = "strong" | "partial" | "gap";

export type Criterion = {
  id: string;
  name: string;
  expectation: string;
  status: CriterionStatus;
  claims: Claim[];
  /** What is missing. Empty when nothing is. */
  gap: string;
  /** Concrete way to get the missing receipt. Empty when nothing is missing. */
  nextStep: string;
};

export type MonthNote = { month: number; title: string; note: string };

export type ReviewResult = {
  headline: string;
  summary: string;
  criteria: Criterion[];
  months: MonthNote[];
  questions: string[];
  /** Claims the model wrote that cited no real evidence and were discarded. */
  shredded: number;
};

export type Note = {
  id: number;
  body: string;
  link: string;
  happenedOn: string;
  createdAt: string;
};

export type ReviewStatus = "queued" | "running" | "done" | "error";

export type ReviewPayload = {
  id: string;
  status: ReviewStatus;
  stage: string;
  log: string[];
  username: string;
  year: number;
  rubric: string;
  profile: Profile | null;
  stats: Stats | null;
  evidence: Evidence[];
  result: ReviewResult | null;
  error: string | null;
  model: string | null;
  notes: Note[];
  canEdit: boolean;
  createdAt: string;
};

export type CreateReviewRequest = {
  username: string;
  rubric: string;
  /** Optional pasted receipts that are not on public GitHub, one per line. */
  extra?: string;
  /** Reprint an earlier review, folding its journal notes in as evidence. */
  fromId?: string;
};

export type CreateReviewResponse = {
  id: string;
  ownerKey: string;
  /** True when an identical review was reused and no generation is needed. */
  ready: boolean;
};

export const REVIEW_YEAR = 2026;

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;
