import { useEffect, useRef, useState } from "react";
import type { ReviewPayload } from "../../shared/types.ts";
import Journey from "../components/Journey.tsx";
import Printing from "../components/Printing.tsx";
import { ApiError, getReview, startReview } from "../lib/api.ts";

const isWorking = (r: ReviewPayload | null) => r?.status === "queued" || r?.status === "running";

export default function Review({ id, onReading }: { id: string; onReading: (reading: boolean) => void }) {
  const [review, setReview] = useState<ReviewPayload | null>(null);
  const [fetchError, setFetchError] = useState("");
  const [torn, setTorn] = useState(false);
  const watched = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer = 0;
    let failures = 0;
    let stopped = false;
    let restarted = false;

    const tick = async () => {
      try {
        const next = await getReview(id, controller.signal);
        if (stopped) return;
        failures = 0;
        setReview(next);
        if (isWorking(next)) {
          watched.current = true;
          // The request that starts the job can get lost (a dropped connection, a closed tab).
          if (next.status === "queued" && !restarted && Date.now() - new Date(next.createdAt).getTime() > 6000) {
            restarted = true;
            void startReview(id);
          }
          timer = window.setTimeout(tick, 1200);
        }
      } catch (err) {
        if (stopped) return;
        failures += 1;
        if (failures >= 3 || (err instanceof ApiError && err.status === 404)) setFetchError(err instanceof Error ? err.message : "Could not load this review.");
        else timer = window.setTimeout(tick, 1500);
      }
    };
    void tick();

    return () => {
      stopped = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [id]);

  const done = review?.status === "done" && Boolean(review.result && review.stats);

  // If the visitor watched it print, hold the finished receipt for a beat before tearing it off.
  useEffect(() => {
    if (!done) return;
    if (!watched.current) {
      setTorn(true);
      return;
    }
    const timer = window.setTimeout(() => setTorn(true), 1300);
    return () => window.clearTimeout(timer);
  }, [done]);

  useEffect(() => {
    onReading(done && torn);
    if (done && torn) window.scrollTo(0, 0);
  }, [done, torn, onReading]);

  useEffect(() => {
    if (review?.username) document.title = `@${review.username} · ${review.year} · Receipts`;
    return () => {
      document.title = "Receipts — walk into your review with proof";
    };
  }, [review?.username, review?.year]);

  if (done && torn && review) return <Journey review={review} onChange={setReview} />;
  return <Printing review={review} fetchError={fetchError} />;
}
