import type { Config, Context } from "@netlify/functions";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "../../db/index.ts";
import { fail, json, sha256 } from "../lib/util.ts";

const { reviews, notes } = schema;
const MAX_NOTES = 200;

/** The journal: small dated notes saved next to a review, so next year's review starts with receipts. */
export default async (req: Request, context: Context) => {
  const id = String(context.params.id ?? "");
  const [row] = await db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
  if (!row) return fail(404, "No review with that number.");
  if (sha256(req.headers.get("x-owner-key") ?? "") !== row.ownerHash) {
    return fail(403, "Only the browser that printed this review can write in its journal.");
  }

  if (req.method === "DELETE") {
    const noteId = Number(context.params.noteId);
    if (!Number.isInteger(noteId)) return fail(400, "Which note?");
    await db.delete(notes).where(and(eq(notes.id, noteId), eq(notes.reviewId, id)));
    return json({ ok: true });
  }

  const body = (await req.json().catch(() => null)) as { body?: string; link?: string; happenedOn?: string } | null;
  const text = String(body?.body ?? "").trim();
  const link = String(body?.link ?? "").trim();
  const happenedOn = String(body?.happenedOn ?? "");
  if (text.length < 3 || text.length > 500) return fail(400, "Write one line, up to 500 characters.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(happenedOn)) return fail(400, "Pick the day it happened.");
  if (link && !/^https?:\/\/\S+$/.test(link)) return fail(400, "The link must start with http:// or https://.");
  if (link.length > 500) return fail(400, "That link is too long.");

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notes)
    .where(eq(notes.reviewId, id));
  if (count >= MAX_NOTES) return fail(400, "This journal is full.");

  const [note] = await db.insert(notes).values({ reviewId: id, body: text, link, happenedOn }).returning();
  return json(
    { id: note.id, body: note.body, link: note.link, happenedOn: note.happenedOn, createdAt: note.createdAt.toISOString() },
    201,
  );
};

export const config: Config = {
  path: ["/api/reviews/:id/notes", "/api/reviews/:id/notes/:noteId"],
  method: ["POST", "DELETE"],
};
