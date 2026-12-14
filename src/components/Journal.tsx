import { useState } from "react";
import type { ReviewPayload } from "../../shared/types.ts";
import { addNote, deleteNote, printReview } from "../lib/api.ts";
import { num, plural, shortDate } from "../lib/format.ts";
import { navigate } from "../lib/router.ts";

const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

/** Dated notes saved next to the review in Netlify Database, so the next print starts with receipts. */
export default function Journal({ review, onChange }: { review: ReviewPayload; onChange: (r: ReviewPayload) => void }) {
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [happenedOn, setHappenedOn] = useState(today);
  const [busy, setBusy] = useState(false);
  const [reprinting, setReprinting] = useState(false);
  const [error, setError] = useState("");
  const hidden = review.stats?.privateContributions ?? 0;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy || body.trim().length < 3) return;
    setBusy(true);
    setError("");
    try {
      const note = await addNote(review.id, { body: body.trim(), link: link.trim(), happenedOn });
      onChange({ ...review, notes: [...review.notes, note].sort((a, b) => a.happenedOn.localeCompare(b.happenedOn)) });
      setBody("");
      setLink("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(noteId: number) {
    setError("");
    try {
      await deleteNote(review.id, noteId);
      onChange({ ...review, notes: review.notes.filter((n) => n.id !== noteId) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove that.");
    }
  }

  async function reprint() {
    if (reprinting) return;
    setReprinting(true);
    setError("");
    try {
      const id = await printReview({ username: review.username, rubric: review.rubric, fromId: review.id });
      navigate(`/r/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the reprint.");
      setReprinting(false);
    }
  }

  return (
    <section id="journal" className="scroll-mt-14 border-t border-ink-3 bg-ink/88">
      <div className="mx-auto grid max-w-[88rem] grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-12 px-5 py-28 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,30rem)]">
        <div>
          <p data-reveal className="label mb-5 text-marker">
            Keep the tape running
          </p>
          <h2 data-reveal className="max-w-2xl font-serif text-[clamp(2.4rem,5vw,4.4rem)] leading-none">
            Next December, <em>don't start from zero.</em>
          </h2>
          <p data-reveal className="mt-7 max-w-[34rem] text-[1.0625rem] leading-relaxed text-paper-3">
            Half of what gets you promoted never becomes a pull request: the incident you ran, the person you
            onboarded, the decision you talked a team out of. Write one line when it happens. Each line is stored with
            this review and becomes a receipt the next time you print.
          </p>
          {hidden > 0 && (
            <p data-reveal className="mt-6 max-w-[34rem] border-l-2 border-marker pl-4 text-[0.9375rem] leading-relaxed text-paper-3">
              GitHub counted <strong className="font-semibold text-paper">{num(hidden)} contributions</strong> in private
              repositories this year. Receipts only reads public activity, so none of that is in the review above. Add
              the work that matters here, then reprint.
            </p>
          )}
        </div>

        <div data-slip className="paper torn-tb w-full self-start shadow-[0_40px_90px_-30px_rgb(0_0_0/0.9)]">
          <div className="px-6 py-8 sm:px-8">
            <div className="flex items-baseline justify-between font-mono text-sm font-bold tracking-[0.24em]">
              <span>JOURNAL</span>
              <span className="label font-normal opacity-50">{plural(review.notes.length, "entry", "entries")}</span>
            </div>
            <hr className="rule-dashed my-5" />

            {review.notes.length > 0 ? (
              <ul className="space-y-3">
                {review.notes.map((note) => (
                  <li key={note.id} className="flex items-start gap-3">
                    <span className="label w-14 shrink-0 pt-0.5 opacity-55">{shortDate(note.happenedOn)}</span>
                    <span className="min-w-0 flex-1 text-[0.9375rem] leading-snug">
                      {note.body}
                      {note.link && (
                        <>
                          {" "}
                          <a href={note.link} target="_blank" rel="noopener noreferrer" className="font-mono text-xs underline decoration-dotted underline-offset-2 hover:bg-marker">
                            link ↗
                          </a>
                        </>
                      )}
                    </span>
                    {review.canEdit && (
                      <button
                        type="button"
                        onClick={() => remove(note.id)}
                        className="label shrink-0 opacity-40 hover:text-stamp hover:opacity-100"
                        aria-label={`Remove entry from ${shortDate(note.happenedOn)}`}
                      >
                        Void
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.9375rem] leading-relaxed opacity-55">
                Nothing yet. The first entry is the hardest one to remember in eleven months.
              </p>
            )}

            {review.canEdit ? (
              <>
                <hr className="rule-dashed my-6" />
                <form onSubmit={save}>
                  <label className="block">
                    <span className="label opacity-60">What happened</span>
                    <input
                      className="field"
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder="Ran the postmortem for the checkout outage"
                      maxLength={500}
                    />
                  </label>
                  <div className="mt-4 grid grid-cols-[9.5rem_minmax(0,1fr)] gap-4">
                    <label className="block">
                      <span className="label opacity-60">When</span>
                      <input className="field" type="date" max={today()} value={happenedOn} onChange={(e) => setHappenedOn(e.target.value)} required />
                    </label>
                    <label className="block">
                      <span className="label opacity-60">Link (optional)</span>
                      <input className="field" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" maxLength={500} />
                    </label>
                  </div>
                  <div className="mt-6 flex flex-wrap gap-2">
                    <button type="submit" className="btn btn--ink" disabled={busy || body.trim().length < 3}>
                      {busy ? "Saving" : "Add to journal"}
                    </button>
                    <button type="button" className="btn btn--line" onClick={reprint} disabled={reprinting || review.notes.length === 0}>
                      {reprinting ? "Starting" : "Reprint with journal"}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <>
                <hr className="rule-dashed my-6" />
                <p className="text-sm leading-relaxed opacity-60">
                  Only the browser that printed this review can write in its journal.
                </p>
                <button type="button" className="btn btn--ink mt-5" onClick={() => navigate("/")}>
                  Print your own <span aria-hidden="true">→</span>
                </button>
              </>
            )}
            <p role="alert" className="mt-3 min-h-5 font-mono text-xs text-stamp">
              {error}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
