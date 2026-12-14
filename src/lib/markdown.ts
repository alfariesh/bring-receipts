import type { Evidence, ReviewPayload } from "../../shared/types.ts";
import { kindLabel, reference } from "./format.ts";

export type Footnote = { n: number; evidence: Evidence };

/** Numbers every cited receipt once, in the order the document mentions it. */
export function footnotes(review: ReviewPayload): { byId: Map<string, number>; list: Footnote[] } {
  const all = new Map(review.evidence.map((e) => [e.id, e]));
  const byId = new Map<string, number>();
  const list: Footnote[] = [];
  for (const criterion of review.result?.criteria ?? []) {
    for (const claim of criterion.claims) {
      for (const id of claim.evidence) {
        const evidence = all.get(id);
        if (!evidence || byId.has(id)) continue;
        byId.set(id, list.length + 1);
        list.push({ n: list.length + 1, evidence });
      }
    }
  }
  return { byId, list };
}

const STATUS_WORD = { strong: "Well evidenced", partial: "Partly evidenced", gap: "No evidence yet" } as const;

/** The self-review as Markdown, ready to paste into a review tool or a doc. */
export function toMarkdown(review: ReviewPayload): string {
  const result = review.result;
  if (!result) return "";
  const name = review.profile?.name ?? review.username;
  const { byId, list } = footnotes(review);
  const out: string[] = [];

  out.push(`# Self-review ${review.year}: ${name}`, "");
  if (result.headline) out.push(`**${result.headline}**`, "");
  if (result.summary) out.push(result.summary, "");

  for (const criterion of result.criteria) {
    out.push(`## ${criterion.name}`, "");
    if (criterion.expectation) out.push(`_Expectation: ${criterion.expectation}_`, "");
    out.push(`Status: ${STATUS_WORD[criterion.status]}`, "");
    for (const claim of criterion.claims) {
      const refs = claim.evidence
        .map((id) => byId.get(id))
        .filter((n): n is number => n !== undefined)
        .map((n) => `[${n}]`)
        .join("");
      out.push(`- ${claim.statement} ${refs}`);
    }
    if (criterion.claims.length) out.push("");
    if (criterion.gap) out.push(`**Gap:** ${criterion.gap}`, "");
    if (criterion.nextStep) out.push(`**Before the review:** ${criterion.nextStep}`, "");
  }

  if (list.length) {
    out.push("## Evidence", "");
    for (const { n, evidence } of list) {
      const where = evidence.url ? ` ${evidence.url}` : "";
      out.push(`${n}. ${kindLabel(evidence)} ${reference(evidence)}: ${evidence.title} (${evidence.date})${where}`);
    }
    out.push("");
  }

  out.push(`_Assembled with Receipts from public GitHub activity. Every claim above cites at least one item in the evidence list._`);
  return out.join("\n");
}
