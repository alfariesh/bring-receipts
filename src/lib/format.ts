import type { Evidence } from "../../shared/types.ts";

const SHORT_MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export const shortMonth = (month: number): string => SHORT_MONTHS[month - 1] ?? "";

/** "2026-03-14" -> "MAR 14" */
export function shortDate(iso: string): string {
  const month = Number(iso.slice(5, 7));
  return `${shortMonth(month)} ${iso.slice(8, 10)}`;
}

export const num = (value: number): string => value.toLocaleString("en-US");

export const pad2 = (value: number): string => String(value).padStart(2, "0");

const KIND_LABEL: Record<Evidence["kind"], string> = {
  pr: "PR",
  review: "REVIEW",
  issue: "ISSUE",
  commit: "COMMIT",
  repo: "REPO",
  note: "NOTE",
};

export const kindLabel = (e: Evidence): string => KIND_LABEL[e.kind];

/** "owner/repo#123" for pull requests and issues, "owner/repo@abc1234" for commits. */
export function reference(e: Evidence): string {
  const number = e.url.match(/\/(?:pull|issues)\/(\d+)/)?.[1];
  if (number) return `${e.repo}#${number}`;
  const sha = e.url.match(/\/commit\/([0-9a-f]{7})/)?.[1];
  if (sha) return `${e.repo}@${sha}`;
  return e.repo;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${num(count)} ${count === 1 ? one : many}`;
}
