import { useEffect, useRef, useState } from "react";
import type { ReviewPayload } from "../../shared/types.ts";
import { gsap, MOTION_OK, useGSAP } from "../lib/motion.ts";
import { navigate } from "../lib/router.ts";
import { tape } from "../lib/tape.ts";
import Wordmark from "./Wordmark.tsx";

/** The wait, shown as a receipt feeding out of a printer. Each line is a real step from the database. */
export default function Printing({ review, fetchError }: { review: ReviewPayload | null; fetchError: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [seconds, setSeconds] = useState(0);
  const failed = review?.status === "error" || Boolean(fetchError);
  const lines = review?.log ?? [];

  useEffect(() => {
    tape.feed = failed ? 0 : 1;
    tape.progress = 0.05;
    return () => {
      tape.feed = 0;
    };
  }, [failed]);

  useEffect(() => {
    if (failed) return;
    const started = review ? new Date(review.createdAt).getTime() : Date.now();
    const tick = () => setSeconds(Math.max(0, Math.round((Date.now() - started) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [failed, review?.createdAt]); // eslint-disable-line react-hooks/exhaustive-deps

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const fresh = gsap.utils.toArray<HTMLElement>("[data-line]:not([data-seen])");
        fresh.forEach((el) => el.setAttribute("data-seen", ""));
        if (fresh.length) {
          gsap.from(fresh, { height: 0, opacity: 0, duration: 0.45, stagger: 0.12, ease: "power2.out" });
        }
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: [lines.length, failed] },
  );

  return (
    <div ref={root} className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-[82rem] items-center justify-between px-6 pt-7 sm:px-10">
        <Wordmark />
        <span className="label text-dim" aria-live="polite">
          {failed ? "Print failed" : `Printing · ${seconds}s`}
        </span>
      </header>

      <main className="flex flex-1 items-start justify-center px-6 pb-20 pt-[12vh]">
        <div className="w-full max-w-[25rem]">
          {/* Printer slot */}
          <div className="relative z-10 h-3 rounded-full bg-ink-3 shadow-[inset_0_2px_3px_rgb(0_0_0/0.8),0_1px_0_rgb(255_255_255/0.06)]" />
          <div className="paper torn-b mx-3 -mt-1.5 shadow-[0_40px_80px_-30px_rgb(0_0_0/0.9)]">
            <div className="px-6 pb-8 pt-7 font-mono text-xs uppercase leading-relaxed tracking-[0.08em]">
              <div className="flex items-baseline justify-between text-sm font-bold tracking-[0.24em]">
                <span>RECEIPTS</span>
                <span>{review?.year ?? ""}</span>
              </div>
              <p className="mt-1 opacity-55">
                {review ? `Customer @${review.username}` : "Looking up your order"}
              </p>
              <hr className="rule-dashed my-4" />

              <ol aria-live="polite">
                {lines.map((line, i) => (
                  <li key={i} data-line className="overflow-hidden">
                    <span className="flex items-baseline gap-2 py-[3px]">
                      <span className="opacity-35">{String(i + 1).padStart(2, "0")}</span>
                      <span>{line}</span>
                    </span>
                  </li>
                ))}
              </ol>

              {failed ? (
                <div className="mt-6">
                  <span className="stamp">Void</span>
                  <p className="mt-4 font-sans text-sm normal-case tracking-normal">
                    {fetchError || review?.error || "Something broke while printing."}
                  </p>
                  <button type="button" className="btn btn--ink mt-5 w-full" onClick={() => navigate("/")}>
                    Start a new print
                  </button>
                </div>
              ) : (
                <p className="cursor-blink mt-2 py-[3px] opacity-60">
                  {review?.stage === "writing" ? "Writing claims" : review?.stage === "rubric" ? "Sorting receipts" : "Working"}
                </p>
              )}
            </div>
          </div>
          {!failed && (
            <p className="label mt-8 text-center leading-relaxed text-dim">
              Usually under a minute. You can leave: this page's link
              <br />
              opens the finished review.
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
