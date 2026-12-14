import { useMemo, useState } from "react";
import type { ReviewPayload } from "../../shared/types.ts";
import { kindLabel, reference, shortDate } from "../lib/format.ts";
import { footnotes, toMarkdown } from "../lib/markdown.ts";

const STATUS_WORD = { strong: "Well evidenced", partial: "Partly evidenced", gap: "No evidence yet" } as const;

/** The thing you actually hand to a manager: plain text, numbered evidence, copyable. */
export default function DocumentView({ review }: { review: ReviewPayload }) {
  const result = review.result!;
  const { byId, list } = useMemo(() => footnotes(review), [review]);
  const [copied, setCopied] = useState(false);
  const name = review.profile?.name || review.username;

  async function copy() {
    try {
      await navigator.clipboard.writeText(toMarkdown(review));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      download();
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([toMarkdown(review)], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `self-review-${review.year}-${review.username}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section id="document" className="scroll-mt-14 border-t border-ink-3 bg-ink-2/92 print:border-0 print:bg-white">
      <div className="mx-auto max-w-[88rem] px-5 py-28 sm:px-8 print:p-0">
        <div className="no-print flex flex-wrap items-end justify-between gap-8">
          <div>
            <p data-reveal className="label mb-5 text-marker">
              The document
            </p>
            <h2 data-reveal className="max-w-3xl font-serif text-[clamp(2.4rem,5vw,4.4rem)] leading-none">
              Hand this to your manager. <em>Every line has a footnote.</em>
            </h2>
          </div>
          <div data-reveal className="flex flex-wrap gap-2">
            <button type="button" className="btn btn--marker" onClick={copy}>
              {copied ? "Copied" : "Copy as Markdown"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={download}>
              Download .md
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => window.print()}>
              Print / PDF
            </button>
          </div>
        </div>

        <article
          data-slip
          className="paper mx-auto mt-14 max-w-[54rem] shadow-[0_50px_110px_-40px_rgb(0_0_0/0.95)] print:mt-0 print:max-w-none"
        >
          <div className="px-7 py-12 sm:px-16 sm:py-16 print:p-0">
            <p className="label opacity-55">
              Self-review · {review.year} · @{review.username}
            </p>
            <h1 className="mt-4 font-serif text-[clamp(2.2rem,4.4vw,3.4rem)] leading-[1.02]">{name}</h1>
            <p className="mt-6 font-serif text-[1.5rem] leading-[1.25]">{result.headline}</p>
            <p className="mt-4 text-base leading-[1.7] opacity-80">{result.summary}</p>

            {result.criteria.map((criterion) => (
              <section key={criterion.id} className="mt-11 break-inside-avoid-page">
                <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b-[1.5px] border-ink pb-2">
                  <h2 className="font-serif text-[1.75rem] leading-tight">{criterion.name}</h2>
                  <span className={`label ${criterion.status === "gap" ? "font-semibold text-stamp" : "opacity-60"}`}>
                    {STATUS_WORD[criterion.status]}
                  </span>
                </div>
                {criterion.expectation && <p className="mt-3 text-sm italic leading-relaxed opacity-60">{criterion.expectation}</p>}
                {criterion.claims.length > 0 && (
                  <ul className="mt-4 space-y-3">
                    {criterion.claims.map((claim, i) => (
                      <li key={i} className="flex gap-3 text-base leading-[1.65]">
                        <span aria-hidden="true" className="select-none opacity-40">
                          —
                        </span>
                        <p>
                          {claim.statement}
                          {claim.evidence.map((id) => {
                            const n = byId.get(id);
                            return n ? (
                              <sup key={id} className="ml-0.5 font-mono text-[0.625rem] font-semibold">
                                <a href={`#fn-${n}`} className="rounded-[2px] px-0.5 hover:bg-marker">
                                  [{n}]
                                </a>
                              </sup>
                            ) : null;
                          })}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                {criterion.gap && (
                  <p className="mt-4 text-[0.9375rem] leading-relaxed">
                    <strong className="font-semibold">Gap.</strong> {criterion.gap}
                  </p>
                )}
                {criterion.nextStep && (
                  <p className="mt-2 text-[0.9375rem] leading-relaxed">
                    <strong className="font-semibold">Before the review.</strong> {criterion.nextStep}
                  </p>
                )}
              </section>
            ))}

            {list.length > 0 && (
              <section className="mt-12">
                <h2 className="border-b-[1.5px] border-ink pb-2 font-serif text-[1.75rem] leading-tight">Evidence</h2>
                <ol className="mt-4 space-y-1.5 font-mono text-[0.75rem] leading-relaxed">
                  {list.map(({ n, evidence }) => (
                    <li key={evidence.id} id={`fn-${n}`} className="flex scroll-mt-20 gap-3 target:bg-marker">
                      <span className="w-7 shrink-0 text-right opacity-50">{n}.</span>
                      <span className="min-w-0">
                        <span className="font-semibold">{kindLabel(evidence)}</span>{" "}
                        {evidence.url ? (
                          <a href={evidence.url} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:bg-marker">
                            {reference(evidence)}
                          </a>
                        ) : (
                          reference(evidence)
                        )}{" "}
                        <span className="font-sans text-[0.8125rem]">{evidence.title}</span>{" "}
                        <span className="opacity-50">{evidence.kind === "repo" ? "" : shortDate(evidence.date)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <p className="mt-12 border-t-[1.5px] border-dashed border-ink/30 pt-5 text-xs leading-relaxed opacity-55">
              Assembled with Receipts from public GitHub activity{review.notes.length ? " and the author's journal" : ""}. Every
              claim above cites at least one item in the evidence list; claims without one were discarded.
            </p>
          </div>
        </article>
      </div>
    </section>
  );
}
