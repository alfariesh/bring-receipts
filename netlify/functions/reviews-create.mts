import type { Config } from "@netlify/functions";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "../../db/index.ts";
import { isValidUsername } from "../lib/github.ts";
import { fail, json, newId, newOwnerKey, sha256 } from "../lib/util.ts";
import { REVIEW_YEAR, type CreateReviewRequest, type CreateReviewResponse } from "../../shared/types.ts";

const { reviews, notes } = schema;

// A hard stop on what one day of visitors can spend through the AI gateway.
const DAILY_CAP = 300;
const REUSE_WINDOW_MS = 24 * 60 * 60 * 1000;
// Separates the receipts a visitor pasted from the journal lines folded in by a reprint.
// The receipt parser drops this line, so it never becomes evidence.
const JOURNAL_MARK = "\n- - - -\n";

export default async (req: Request) => {
  const body = (await req.json().catch(() => null)) as CreateReviewRequest | null;
  if (!body) return fail(400, "Send JSON.");

  const username = String(body.username ?? "").trim().replace(/^@/, "");
  const rubric = String(body.rubric ?? "").trim();
  let extra = String(body.extra ?? "").trim();
  let journal: (typeof notes.$inferSelect)[] = [];

  if (!isValidUsername(username)) return fail(400, "That is not a valid GitHub username.");
  if (rubric.length < 20) return fail(400, "Paste the rubric you are graded against (at least a sentence).");
  if (rubric.length > 6000) return fail(400, "That rubric is over 6,000 characters. Paste the part that applies to your level.");
  if (extra.length > 4000) return fail(400, "Keep pasted receipts under 4,000 characters.");

  // Reprinting an earlier review folds its journal into the evidence.
  if (body.fromId) {
    const ownerKey = req.headers.get("x-owner-key") ?? "";
    const [parent] = await db.select().from(reviews).where(eq(reviews.id, String(body.fromId))).limit(1);
    if (!parent || parent.ownerHash !== sha256(ownerKey)) return fail(403, "Only the person who printed that review can reprint it.");
    journal = await db.select().from(notes).where(eq(notes.reviewId, parent.id)).orderBy(notes.happenedOn, notes.id);
    const lines = journal.map((n) => `${n.happenedOn} ${n.body}${n.link ? ` ${n.link}` : ""}`);
    // Only what was pasted by hand carries over; the journal is rebuilt from its rows each time,
    // so an entry that was voided does not come back and none is counted twice.
    const pasted = parent.extra.split(JOURNAL_MARK)[0];
    extra = (lines.length ? `${pasted}${JOURNAL_MARK}${lines.join("\n")}` : pasted).slice(0, 6000);
  }

  // The journal moves to the new print, so it is still there to add to.
  const carryJournal = async (reviewId: string) => {
    if (journal.length === 0) return;
    await db
      .insert(notes)
      .values(journal.map((n) => ({ reviewId, body: n.body, link: n.link, happenedOn: n.happenedOn })));
  };

  const cacheKey = sha256([username.toLowerCase(), REVIEW_YEAR, rubric.replace(/\s+/g, " "), extra].join("\u0000"));
  const id = newId();
  const ownerKey = newOwnerKey();

  // Same person, same rubric, same day: hand back a private copy instead of paying for it twice.
  const [existing] = await db
    .select()
    .from(reviews)
    .where(
      and(
        eq(reviews.cacheKey, cacheKey),
        eq(reviews.status, "done"),
        gt(reviews.createdAt, new Date(Date.now() - REUSE_WINDOW_MS)),
      ),
    )
    .orderBy(desc(reviews.createdAt))
    .limit(1);

  if (existing) {
    await db.insert(reviews).values({
      ...existing,
      id,
      ownerHash: sha256(ownerKey),
      log: [...existing.log, "REPRINT FROM TODAY'S COPY"],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await carryJournal(id);
    return json({ id, ownerKey, ready: true } satisfies CreateReviewResponse, 201);
  }

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(reviews)
    .where(gt(reviews.createdAt, new Date(Date.now() - REUSE_WINDOW_MS)));
  if (count >= DAILY_CAP) return fail(429, "The printer is out of paper for today. Come back tomorrow.");

  await db.insert(reviews).values({
    id,
    username,
    year: REVIEW_YEAR,
    rubric,
    extra,
    cacheKey,
    ownerHash: sha256(ownerKey),
    log: [`JOB ${id.toUpperCase()} QUEUED`],
  });
  await carryJournal(id);

  return json({ id, ownerKey, ready: false } satisfies CreateReviewResponse, 201);
};

export const config: Config = {
  path: "/api/reviews",
  method: "POST",
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 6 },
};
