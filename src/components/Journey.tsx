import { useEffect, useMemo, useRef, useState } from "react";
import type { Claim, Evidence, MonthNote, MonthStats, ReviewPayload } from "../../shared/types.ts";
import { MONTH_NAMES } from "../../shared/types.ts";
import { num, pad2, plural, shortMonth } from "../lib/format.ts";
import { gsap, MOTION_OK, ScrollTrigger, useGSAP } from "../lib/motion.ts";
import { navigate } from "../lib/router.ts";
import { tape } from "../lib/tape.ts";
import Barcode from "./Barcode.tsx";
import DocumentView from "./DocumentView.tsx";
import Journal from "./Journal.tsx";
import ReceiptRow from "./ReceiptRow.tsx";
import Wordmark from "./Wordmark.tsx";

type PlacedClaim = Claim & { criterion: string; n: number };

type Chapter = {
  month: number;
  stats: MonthStats | undefined;
  note: MonthNote | undefined;
  claims: PlacedClaim[];
  /** Work from this month that no claim cites. */
  loose: Evidence[];
  looseCount: number;
};

const weight = (e: Evidence) => (e.additions ?? 0) + (e.deletions ?? 0) + (e.comments ?? 0) * 20;

function buildYear(review: ReviewPayload) {
  const result = review.result!;
  const stats = review.stats!;
  const byId = new Map(review.evidence.map((e) => [e.id, e]));
  const cited = new Set<string>();
  const placed: PlacedClaim[] = [];

  for (const criterion of result.criteria) {
    for (const claim of criterion.claims) {
      const month = claim.month >= 1 && claim.month <= 12 ? claim.month : 12;
      placed.push({ ...claim, month, criterion: criterion.name, n: 0 });
      claim.evidence.forEach((id) => cited.add(id));
    }
  }
  placed.sort((a, b) => a.month - b.month);
  placed.forEach((claim, i) => (claim.n = i + 1));

  const chapters: Chapter[] = MONTH_NAMES.map((_, i) => {
    const month = i + 1;
    const loose = review.evidence
      .filter((e) => e.month === month && !cited.has(e.id) && e.kind !== "repo")
      .sort((a, b) => weight(b) - weight(a));
    return {
      month,
      stats: stats.months.find((m) => m.month === month),
      note: result.months.find((m) => m.month === month),
      claims: placed.filter((c) => c.month === month),
      loose: loose.slice(0, 3),
      looseCount: loose.length,
    };
  });

  return { byId, chapters, totalClaims: placed.length };
}

const STATUS = {
  strong: { word: "Proven", className: "bg-ink text-paper" },
  partial: { word: "Partly proven", className: "border-[1.5px] border-ink" },
  gap: { word: "No receipt", className: "" },
} as const;

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline">
      <span>{label}</span>
      <span className="leader" />
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

export default function Journey({ review, onChange }: { review: ReviewPayload; onChange: (r: ReviewPayload) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const result = review.result!;
  const stats = review.stats!;
  const { byId, chapters, totalClaims } = useMemo(() => buildYear(review), [review]);
  const yearDays = useMemo(() => stats.months.flatMap((m) => m.days), [stats]);
  const gaps = result.criteria.filter((c) => c.status === "gap").length;
  const name = review.profile?.name || review.username;

  useGSAP(
    () => {
      // Scroll position drives the camera down the tape and the progress hairline. No React state involved.
      const travel = ScrollTrigger.create({
        trigger: root.current,
        start: "top top",
        end: "bottom bottom",
        onUpdate: (self) => {
          tape.progress = 0.04 + self.progress * 0.94;
          gsap.set("[data-progress]", { scaleX: self.progress });
        },
      });

      const months = gsap.utils.toArray<HTMLElement>("[data-month]").map((el) =>
        ScrollTrigger.create({
          trigger: el,
          start: "top 55%",
          end: "bottom 55%",
          toggleClass: "is-active",
          onToggle: (self) => {
            if (self.isActive) setActive(Number(el.dataset.month));
          },
        }),
      );
      const leave = ScrollTrigger.create({
        trigger: "[data-year]",
        start: "top 55%",
        end: "bottom 55%",
        onLeave: () => setActive(13),
        onLeaveBack: () => setActive(0),
      });

      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.from("[data-open]", { y: 34, opacity: 0, duration: 1.1, stagger: 0.1, ease: "power3.out", delay: 0.15 });
        gsap.from("[data-open-slip]", {
          y: -90,
          opacity: 0,
          rotate: 6,
          duration: 1.4,
          ease: "power4.out",
          delay: 0.45,
        });
        gsap.from("[data-year-bars] rect", {
          scaleY: 0,
          transformOrigin: "50% 100%",
          duration: 0.6,
          ease: "power2.out",
          stagger: { each: 0.0025, from: "start" },
          delay: 0.9,
        });

        // Slips feed out of an invisible printer slot as they scroll into view.
        gsap.utils.toArray<HTMLElement>("[data-slip]").forEach((el) => {
          gsap.from(el, {
            clipPath: "inset(0% 0% 100% 0%)",
            y: -28,
            duration: 1,
            ease: "power3.out",
            clearProps: "clipPath,transform",
            scrollTrigger: { trigger: el, start: "top 88%", once: true },
          });
        });
        gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
          gsap.from(el, {
            y: 32,
            opacity: 0,
            duration: 0.9,
            ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 88%", once: true },
          });
        });
        gsap.utils.toArray<HTMLElement>("[data-stamp]").forEach((el) => {
          gsap.from(el, {
            scale: 2.4,
            opacity: 0,
            duration: 0.35,
            ease: "power4.in",
            scrollTrigger: { trigger: el, start: "top 82%", once: true },
          });
        });
      });

      const refresh = () => ScrollTrigger.refresh();
      void document.fonts.ready.then(refresh);

      return () => {
        travel.kill();
        leave.kill();
        months.forEach((t) => t.kill());
        mm.revert();
      };
    },
    { scope: root },
  );

  useEffect(() => {
    ScrollTrigger.refresh();
  }, [review.notes.length]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked: the address bar still has the link.
    }
  }

  return (
    <div ref={root}>
      {/* Top bar */}
      <header className="no-print fixed inset-x-0 top-0 z-40 border-b border-ink-3 bg-ink/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[88rem] items-center justify-between gap-4 px-5 sm:px-8">
          <Wordmark />
          <nav aria-label="Months" className="hidden items-center gap-0.5 md:flex">
            {chapters.map((c) => (
              <a
                key={c.month}
                href={`#m${c.month}`}
                aria-current={active === c.month ? "true" : undefined}
                className={`label rounded-[2px] px-1.5 py-1 transition-colors ${
                  active === c.month
                    ? "bg-marker text-ink"
                    : c.claims.length
                      ? "text-paper hover:text-marker"
                      : "text-faded hover:text-paper"
                }`}
              >
                {shortMonth(c.month)}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" onClick={copyLink} className="label hidden px-2 py-2 text-dim hover:text-paper sm:block">
              {copied ? "Link copied" : "Copy link"}
            </button>
            <a href="#document" className="btn btn--marker !px-3.5 !py-2.5 !text-[0.6875rem]">
              The document <span aria-hidden="true">↓</span>
            </a>
          </div>
        </div>
        <div data-progress className="absolute inset-x-0 bottom-[-1px] h-px origin-left scale-x-0 bg-marker" />
      </header>

      <div className="no-print">
        {/* Opening */}
        <section className="mx-auto max-w-[88rem] px-5 pb-20 pt-32 sm:px-8 lg:pt-40">
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1.25fr)_minmax(19rem,24rem)]">
            <div>
              <div data-open className="mb-8 flex items-center gap-3">
                {review.profile?.avatarUrl && (
                  <img
                    src={review.profile.avatarUrl}
                    alt=""
                    width={40}
                    height={40}
                    className="h-10 w-10 rounded-full border border-ink-4 grayscale"
                  />
                )}
                <p className="label leading-relaxed text-paper-3">
                  {name}
                  <br />
                  <span className="text-dim">
                    @{review.username} · Fiscal year {review.year}
                  </span>
                </p>
              </div>
              <h1 data-open className="font-serif text-[clamp(2.7rem,6.3vw,5.75rem)] leading-[0.98] tracking-[-0.012em]">
                {result.headline}
              </h1>
              <p data-open className="mt-8 max-w-[38rem] text-[1.0625rem] leading-relaxed text-paper-3">
                {result.summary}
              </p>
              <p data-open className="label mt-10 flex items-center gap-3 text-marker">
                <span aria-hidden="true" className="inline-block h-px w-10 bg-marker" />
                Scroll to replay the year
              </p>
            </div>

            <aside data-open-slip className="paper torn-tb w-full shadow-[0_40px_90px_-30px_rgb(0_0_0/0.9)] lg:rotate-[1.6deg]">
              <div className="px-7 py-8 font-mono text-xs uppercase leading-[1.9] tracking-[0.1em]">
                <div className="flex items-baseline justify-between text-sm font-bold tracking-[0.24em]">
                  <span>YEAR TOTAL</span>
                  <span>{review.year}</span>
                </div>
                <hr className="rule-dashed my-4" />
                <Line label="Contributions" value={num(stats.contributions)} />
                <Line label="PRs merged" value={num(stats.prsMerged)} />
                <Line label="Reviews given" value={num(stats.reviews)} />
                <Line label="Repositories" value={num(stats.repos)} />
                <Line label="Longest streak" value={`${num(stats.longestStreak)} days`} />
                <hr className="rule-dashed my-4" />
                <Line label="Receipts on file" value={num(review.evidence.length)} />
                <Line label="Claims with proof" value={num(totalClaims)} />
                <Line label="Claims shredded" value={num(result.shredded)} />
                <hr className="rule-dashed my-4" />
                <div className="flex items-baseline text-sm font-bold">
                  <span>Rubric items unproven</span>
                  <span className="leader" />
                  <span className={gaps ? "text-stamp" : ""}>{gaps}</span>
                </div>
                <p className="mt-5 text-center normal-case tracking-normal opacity-50">
                  Printed {new Date(review.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </p>
              </div>
            </aside>
          </div>

          <div data-open className="mt-20">
            <div data-year-bars className="text-paper">
              <Barcode values={yearDays} height={84} label={`Daily contributions across ${review.year}`} />
            </div>
            <div className="label mt-3 grid grid-cols-12 text-faded">
              {chapters.map((c) => (
                <span key={c.month}>{shortMonth(c.month)}</span>
              ))}
            </div>
          </div>
        </section>

        {/* The year */}
        <div data-year>
          {chapters.map((chapter) => (
            <MonthChapter key={chapter.month} chapter={chapter} byId={byId} totalClaims={totalClaims} />
          ))}
        </div>

        {/* Scorecard */}
        <section id="rubric" className="border-t border-ink-3 bg-ink/88">
          <div className="mx-auto max-w-[88rem] px-5 py-28 sm:px-8">
            <p data-reveal className="label mb-5 text-marker">
              Itemized by rubric
            </p>
            <h2 data-reveal className="max-w-3xl font-serif text-[clamp(2.4rem,5vw,4.4rem)] leading-none">
              What you can prove, <em>and what you can't yet.</em>
            </h2>

            <div data-slip className="paper torn-tb mt-14 max-w-[62rem] shadow-[0_40px_90px_-30px_rgb(0_0_0/0.9)]">
              <div className="px-6 py-9 sm:px-10">
                <ol>
                  {result.criteria.map((criterion, i) => (
                    <li key={criterion.id} className="border-b-[1.5px] border-dashed border-ink/25 py-7 first:pt-0">
                      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                        <div className="flex min-w-0 items-baseline gap-4">
                          <span className="label opacity-45">{pad2(i + 1)}</span>
                          <h3 className="font-serif text-[1.9rem] leading-[1.05]">{criterion.name}</h3>
                        </div>
                        {criterion.status === "gap" ? (
                          <span data-stamp className="stamp">
                            No receipt
                          </span>
                        ) : (
                          <span className={`label px-2.5 py-1.5 font-semibold ${STATUS[criterion.status].className}`}>
                            {STATUS[criterion.status].word} · {plural(criterion.claims.length, "claim")}
                          </span>
                        )}
                      </div>
                      {criterion.expectation && (
                        <p className="mt-3 max-w-[44rem] pl-[2.35rem] text-[0.9375rem] leading-relaxed opacity-65">
                          {criterion.expectation}
                        </p>
                      )}
                      {(criterion.gap || criterion.nextStep) && (
                        <div className="mt-4 max-w-[44rem] space-y-2 pl-[2.35rem] text-[0.9375rem] leading-relaxed">
                          {criterion.gap && (
                            <p>
                              <span className="label mr-2 font-semibold text-stamp">Missing</span>
                              {criterion.gap}
                            </p>
                          )}
                          {criterion.nextStep && (
                            <p>
                              <span className="label marked mr-2 font-semibold">Before the review</span>
                              {criterion.nextStep}
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
                <div className="mt-7 font-mono text-xs uppercase leading-[1.9] tracking-[0.1em]">
                  <Line label="Rubric items" value={num(result.criteria.length)} />
                  <Line label="Claims kept" value={num(totalClaims)} />
                  <Line label="Claims shredded (no receipt)" value={num(result.shredded)} />
                </div>
                <p className="mt-5 max-w-[44rem] text-sm leading-relaxed opacity-60">
                  {result.shredded > 0
                    ? `The model wrote ${plural(result.shredded, "claim")} it could not tie to a real link. The server deleted ${result.shredded === 1 ? "it" : "them"} before this page was saved.`
                    : "Every claim the model wrote pointed at a real link, so nothing had to be thrown away."}{" "}
                  A claim only appears here if at least one receipt backs it.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Questions */}
        {result.questions.length > 0 && (
          <section className="border-t border-ink-3 bg-ink/88">
            <div className="mx-auto max-w-[88rem] px-5 py-28 sm:px-8">
              <p data-reveal className="label mb-5 text-marker">
                Expect to be asked
              </p>
              <ol className="max-w-[60rem]">
                {result.questions.map((entry, i) => {
                  // The model answers "question — how to prepare".
                  const [question, ...prep] = entry.split(/\s[—–]\s/);
                  return (
                    <li key={i} data-reveal className="flex gap-6 border-b border-ink-4 py-8 first:pt-2">
                      <span className="label pt-3 text-dim">Q{i + 1}</span>
                      <div>
                        <p className="font-serif text-[clamp(1.7rem,3.2vw,2.75rem)] leading-[1.1]">{question}</p>
                        {prep.length > 0 && (
                          <p className="mt-4 max-w-[44rem] text-[0.9375rem] leading-relaxed text-paper-3">
                            <span className="label mr-2 text-marker">Prepare</span>
                            {prep.join(" ")}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        )}
      </div>

      <DocumentView review={review} />

      <div className="no-print">
        <Journal review={review} onChange={onChange} />

        <footer className="border-t border-ink-3 bg-ink">
          <div className="mx-auto flex max-w-[88rem] flex-wrap items-center justify-between gap-6 px-5 py-10 sm:px-8">
            <div className="label leading-relaxed text-dim">
              <p>
                Written by {review.model ?? "Claude"} through Netlify AI Gateway · Stored in Netlify Database
              </p>
              <p>Built for Netlify Unwrapped · #NetlifyUnwrapped</p>
            </div>
            <button type="button" className="btn btn--ghost" onClick={() => navigate("/")}>
              Print another year <span aria-hidden="true">→</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function MonthChapter({
  chapter,
  byId,
  totalClaims,
}: {
  chapter: Chapter;
  byId: Map<string, Evidence>;
  totalClaims: number;
}) {
  const { month, stats, note, claims, loose, looseCount } = chapter;
  const name = MONTH_NAMES[month - 1];
  const contributions = stats?.contributions ?? 0;

  // Nothing to show for this month: one line on the tape instead of an empty chapter.
  if (claims.length === 0 && looseCount === 0) {
    return (
      <section id={`m${month}`} data-month={month} className="scroll-mt-14 border-t border-ink-3">
        <div className="label mx-auto flex max-w-[88rem] items-center gap-x-4 gap-y-1 px-5 py-8 text-faded max-sm:flex-wrap sm:px-8">
          <span className="font-serif text-3xl normal-case tracking-normal text-ink-4">{pad2(month)}</span>
          <span className="text-paper-3">{name}</span>
          {stats && contributions > 0 && (
            <span className="hidden w-40 shrink-0 text-dim sm:block">
              <Barcode values={stats.days} height={18} label={`Daily contributions in ${name}`} />
            </span>
          )}
          <span className="leader max-sm:hidden" />
          <span className="max-sm:w-full sm:text-right">
            {contributions > 0
              ? `${plural(contributions, "contribution")} · none readable in public`
              : "Quiet month · nothing on record"}
          </span>
        </div>
      </section>
    );
  }

  return (
    <section id={`m${month}`} data-month={month} className="group/month scroll-mt-14 border-t border-ink-3">
      <div className="mx-auto grid max-w-[88rem] grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-10 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:py-28">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p
            aria-hidden="true"
            className="outline-numeral font-serif text-[clamp(7rem,15vw,13.5rem)] leading-[0.78] transition-[-webkit-text-stroke-color] duration-500 group-[.is-active]/month:[-webkit-text-stroke-color:var(--color-marker)]"
          >
            {pad2(month)}
          </p>
          <h2 className="label mt-6 text-paper">
            {name} <span className="text-faded">· {claims.length ? plural(claims.length, "claim") : "no claims"}</span>
          </h2>
          {stats && (
            <>
              <div className="mt-5 max-w-[19rem] font-mono text-[0.6875rem] uppercase leading-[1.9] tracking-[0.1em] text-paper-3">
                <Line label="Contributions" value={num(stats.contributions)} />
                <Line label="PRs merged" value={num(stats.prsMerged)} />
                <Line label="Reviews" value={num(stats.reviews)} />
              </div>
              <div className="mt-4 max-w-[19rem] text-paper-3">
                <Barcode values={stats.days} height={30} label={`Daily contributions in ${name}`} />
              </div>
            </>
          )}
        </div>

        <div className="max-w-[40rem]">
          {note?.title && (
            <h3 data-reveal className="font-serif text-[clamp(2rem,3.6vw,3.1rem)] leading-[1.02]">
              {note.title}
            </h3>
          )}
          {note?.note && (
            <p data-reveal className="mt-4 text-[1.0625rem] leading-relaxed text-paper-3">
              {note.note}
            </p>
          )}

          <div className="mt-10 space-y-8">
            {claims.map((claim, i) => (
              <article
                key={claim.n}
                data-slip
                className={`paper torn-b shadow-[0_30px_70px_-28px_rgb(0_0_0/0.95)] ${i % 2 ? "lg:-rotate-[0.5deg]" : "lg:rotate-[0.4deg]"}`}
              >
                <div className="px-6 pb-7 pt-6 sm:px-8">
                  <div className="flex items-start justify-between gap-4">
                    <span className="label bg-ink px-2 py-1 font-semibold text-paper">{claim.criterion}</span>
                    <span className="label shrink-0 pt-1 opacity-45">
                      Claim {pad2(claim.n)}/{pad2(totalClaims)}
                    </span>
                  </div>
                  <p className="mt-5 font-serif text-[clamp(1.45rem,2.3vw,1.8rem)] leading-[1.16]">{claim.statement}</p>
                  <hr className="rule-dashed my-5" />
                  <p className="label mb-1.5 opacity-50">Proof attached · {plural(claim.evidence.length, "receipt")}</p>
                  <ul>
                    {claim.evidence.map((id, j) => {
                      const evidence = byId.get(id);
                      return evidence ? (
                        <li key={id}>
                          <ReceiptRow evidence={evidence} index={j + 1} />
                        </li>
                      ) : null;
                    })}
                  </ul>
                </div>
              </article>
            ))}

            {loose.length > 0 && (
              <div data-reveal className="rounded-[2px] border border-ink-4 bg-ink-2/85 px-6 py-5 sm:px-8">
                <p className="label mb-2 text-dim">
                  {claims.length ? "Also on the tape" : "Unclaimed receipts"} · {plural(looseCount, "item")} this month back no claim
                </p>
                <ul className="text-paper-3">
                  {loose.map((evidence) => (
                    <li key={evidence.id}>
                      <ReceiptRow evidence={evidence} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
