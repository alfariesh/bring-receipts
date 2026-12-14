import { useEffect, useRef, useState } from "react";
import Wordmark from "../components/Wordmark.tsx";
import { getExampleId, lastDraft, myPrints, printReview, saveDraft, type MinePrint } from "../lib/api.ts";
import { gsap, MOTION_OK, ScrollTrigger, useGSAP } from "../lib/motion.ts";
import { navigate } from "../lib/router.ts";
import { tape } from "../lib/tape.ts";
import { REVIEW_YEAR } from "../../shared/types.ts";

const SAMPLE_RUBRIC = `Delivery & impact: Ships meaningful work on time and breaks large projects into increments that reach users.
Technical quality: Writes maintainable, tested code. Improves reliability and performance and pays down debt.
Collaboration: Reviews others' code thoughtfully, unblocks teammates and works well across teams.
Ownership: Follows work through to production, fixes what breaks and closes loops without being asked.
Communication: Writes clear docs, pull request descriptions and proposals. Keeps stakeholders informed.
Mentoring & leadership: Grows other engineers and raises the bar for the team.`;

const STEPS = [
  {
    n: "01",
    title: "It pulls your year",
    body: "Pull requests, reviews, issues and commits from public GitHub, fetched on the server. No login, no token, no install.",
  },
  {
    n: "02",
    title: "It reads your rubric",
    body: "Claude, called through Netlify AI Gateway, sorts the work under the exact expectations your company grades you on.",
  },
  {
    n: "03",
    title: "It shreds what it can't prove",
    body: "The server checks every claim against the receipts it actually holds. A claim with no link behind it never reaches the page.",
  },
  {
    n: "04",
    title: "It keeps the tape running",
    body: "The review and a dated journal are saved in Netlify Database, so next December starts with evidence instead of a blank page.",
  },
];

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const [username, setUsername] = useState("");
  const [rubric, setRubric] = useState("");
  const [extra, setExtra] = useState("");
  const [showExtra, setShowExtra] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mine, setMine] = useState<MinePrint[]>([]);
  const [exampleId, setExampleId] = useState<string | null>(null);

  useEffect(() => {
    setMine(myPrints());
    tape.feed = 0;
    const draft = lastDraft();
    if (draft) {
      setUsername(draft.username ?? "");
      setRubric(draft.rubric ?? "");
      setExtra(draft.extra ?? "");
      setShowExtra(Boolean(draft.extra));
    }
    let alive = true;
    void getExampleId().then((id) => {
      if (alive) setExampleId(id);
    });
    return () => {
      alive = false;
    };
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.from("[data-hero]", { y: 28, opacity: 0, duration: 1, stagger: 0.09, ease: "power3.out", delay: 0.1 });
        gsap.from("[data-slip]", {
          y: -120,
          opacity: 0,
          rotate: -1,
          duration: 1.3,
          ease: "power4.out",
          delay: 0.35,
          clearProps: "transform",
        });
        gsap.from("[data-step]", {
          y: 36,
          opacity: 0,
          duration: 0.8,
          stagger: 0.1,
          ease: "power3.out",
          scrollTrigger: { trigger: "[data-steps]", start: "top 80%" },
        });
      });
      // The page scroll walks the camera a short way down the tape.
      const trigger = ScrollTrigger.create({
        trigger: root.current,
        start: "top top",
        end: "bottom bottom",
        onUpdate: (self) => {
          tape.progress = self.progress * 0.16;
        },
      });
      tape.progress = 0;
      return () => {
        trigger.kill();
        mm.revert();
      };
    },
    { scope: root },
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const name = username.trim().replace(/^@/, "");
    if (!name) return setError("Whose year? Enter a GitHub username.");
    if (rubric.trim().length < 20) return setError("Paste your rubric, or use the sample one.");
    setBusy(true);
    saveDraft({ username: name, rubric: rubric.trim(), extra: extra.trim() });
    try {
      const id = await printReview({ username: name, rubric: rubric.trim(), extra: extra.trim() });
      navigate(`/r/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <div ref={root}>
      <header className="mx-auto flex max-w-[82rem] items-center justify-between px-6 pt-7 sm:px-10">
        <Wordmark />
        <span className="label text-dim">Year in review · {REVIEW_YEAR}</span>
      </header>

      <main>
        <section className="mx-auto grid max-w-[82rem] grid-cols-[minmax(0,1fr)] items-start gap-x-16 gap-y-12 px-6 pb-24 pt-14 sm:px-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(22rem,27rem)] lg:pt-20">
          <div className="lg:pt-6">
            <p data-hero className="label mb-7 text-marker">
              A self-review with proof attached
            </p>
            <h1 data-hero className="font-serif text-[clamp(3.1rem,8.2vw,7.4rem)] leading-[0.92] tracking-[-0.015em]">
              Walk into your review <em className="marked not-italic sm:italic">with receipts.</em>
            </h1>
            <p data-hero className="mt-8 max-w-[34rem] text-[1.0625rem] leading-relaxed text-paper-3">
              Paste the rubric you're graded on and a GitHub username. Receipts replays your year month by month and
              writes the self-review: every claim linked to the pull request that proves it, every expectation you
              can't back up flagged before your manager finds it.
            </p>

            {/* The wrappers take the entrance animation: .btn has its own transform transition. */}
            <div data-hero className={`mt-9 flex flex-wrap items-center gap-x-6 gap-y-4 ${exampleId ? "" : "lg:hidden"}`}>
              <a href="#order" className="btn btn--marker lg:hidden">
                Print my year <span aria-hidden="true">↓</span>
              </a>
              {exampleId && (
                <a
                  href={`/r/${exampleId}`}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey) return;
                    event.preventDefault();
                    navigate(`/r/${exampleId}`);
                  }}
                  className="label text-paper underline decoration-marker decoration-2 underline-offset-[6px] hover:text-marker"
                >
                  See a finished review <span aria-hidden="true">→</span>
                </a>
              )}
            </div>

            <dl data-hero className="mt-12 grid max-w-[34rem] grid-cols-3 gap-6 border-t border-ink-4 pt-6">
              {[
                ["No login", "Public data only"],
                ["About 30 s", "From rubric to review"],
                ["0 unproven", "Claims without a link are shredded"],
              ].map(([term, detail]) => (
                <div key={term}>
                  <dt className="font-serif text-[1.35rem] leading-none sm:text-[1.75rem]">{term}</dt>
                  <dd className="label mt-2 leading-snug text-dim">{detail}</dd>
                </div>
              ))}
            </dl>

            {mine.length > 0 && (
              <div data-hero className="mt-12 max-w-[34rem]">
                <p className="label mb-3 text-dim">Your earlier prints</p>
                <ul className="flex flex-wrap gap-2">
                  {mine.slice(0, 5).map((print) => (
                    <li key={print.id}>
                      <a
                        href={`/r/${print.id}`}
                        onClick={(event) => {
                          event.preventDefault();
                          navigate(`/r/${print.id}`);
                        }}
                        className="inline-flex items-center gap-2 rounded-[2px] border border-ink-4 px-3 py-2 font-mono text-xs transition-colors hover:border-paper"
                      >
                        @{print.username}
                        <span className="text-dim">{new Date(print.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <form
            id="order"
            data-slip
            onSubmit={submit}
            className="paper torn-b w-full scroll-mt-6 shadow-[0_40px_90px_-30px_rgb(0_0_0/0.9)] lg:rotate-[1.2deg]"
            aria-label="Print a review"
          >
            <div className="px-7 pb-9 pt-7 sm:px-8">
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-sm font-bold tracking-[0.24em]">ORDER FORM</span>
                <span className="label opacity-50">No. {REVIEW_YEAR}-001</span>
              </div>
              <hr className="rule-dashed my-5" />

              <label className="block">
                <span className="label opacity-60">GitHub username</span>
                <span className="flex items-baseline gap-1">
                  <span className="font-mono text-sm opacity-40">@</span>
                  <input
                    className="field"
                    name="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="your-handle"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={39}
                  />
                </span>
              </label>

              <label className="mt-6 block">
                <span className="flex items-baseline justify-between">
                  <span className="label opacity-60">Your review rubric</span>
                  <button
                    type="button"
                    onClick={() => setRubric(SAMPLE_RUBRIC)}
                    className="label underline decoration-dotted underline-offset-4 opacity-60 hover:opacity-100"
                  >
                    Use a sample
                  </button>
                </span>
                <textarea
                  className="field mt-1 min-h-[9.5rem] resize-y leading-relaxed"
                  name="rubric"
                  value={rubric}
                  onChange={(e) => setRubric(e.target.value)}
                  placeholder={"Paste the expectations for your level.\nAny format: a career ladder, review form questions, company values."}
                  maxLength={6000}
                />
              </label>

              {showExtra ? (
                <label className="mt-5 block">
                  <span className="label opacity-60">Receipts that aren't on public GitHub</span>
                  <textarea
                    className="field mt-1 min-h-[5.5rem] resize-y leading-relaxed"
                    name="extra"
                    value={extra}
                    onChange={(e) => setExtra(e.target.value)}
                    placeholder={"One per line, with a link if you have one.\n2026-05-12 Led the billing migration https://…"}
                    maxLength={4000}
                  />
                </label>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowExtra(true)}
                  className="label mt-5 text-left underline decoration-dotted underline-offset-4 opacity-60 hover:opacity-100"
                >
                  + Add work that isn't on public GitHub
                </button>
              )}

              <hr className="rule-dashed my-6" />

              <div className="flex items-baseline font-mono text-xs uppercase tracking-[0.1em]">
                <span>Year</span>
                <span className="leader" />
                <span>{REVIEW_YEAR}</span>
              </div>
              <div className="mt-1.5 flex items-baseline font-mono text-xs uppercase tracking-[0.1em]">
                <span>Price</span>
                <span className="leader" />
                <span>Free</span>
              </div>

              <button type="submit" disabled={busy} className="btn btn--ink mt-7 w-full">
                {busy ? <span className="cursor-blink">Starting the printer</span> : <>Print my year <span aria-hidden="true">→</span></>}
              </button>

              <p role="alert" className="mt-3 min-h-5 font-mono text-xs text-stamp">
                {error}
              </p>
              <p className="label mt-1 leading-relaxed opacity-45">
                Reads public activity only. Anyone with the link to a review can read it.
              </p>
            </div>
          </form>
        </section>

        <section data-steps className="border-t border-ink-3 bg-ink/70 backdrop-blur-sm">
          <div className="mx-auto max-w-[82rem] px-6 py-24 sm:px-10">
            <h2 className="max-w-3xl font-serif text-[clamp(2.2rem,4.6vw,3.9rem)] leading-[1.02]">
              "I did a lot this year" is a feeling. A review is <em>a list of things you can prove.</em>
            </h2>
            <ol className="mt-16 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step) => (
                <li key={step.n} data-step className="border-t border-ink-4 pt-5">
                  <span className="label text-marker">{step.n}</span>
                  <h3 className="mt-3 font-serif text-[1.75rem] leading-tight">{step.title}</h3>
                  <p className="mt-3 text-[0.9375rem] leading-relaxed text-paper-3">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink-3 bg-ink">
        <div className="label mx-auto flex max-w-[82rem] flex-wrap items-center justify-between gap-4 px-6 py-8 text-dim sm:px-10">
          <span>Built for Netlify Unwrapped · AI Gateway + Netlify Database</span>
          <span>#NetlifyUnwrapped</span>
        </div>
      </footer>
    </div>
  );
}
