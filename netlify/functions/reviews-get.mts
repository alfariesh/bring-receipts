import type { Config, Context } from "@netlify/functions";
import { eq } from "drizzle-orm";
import { db, schema } from "../../db/index.ts";
import { fail, json, sha256, toPayload } from "../lib/util.ts";

const { reviews, notes } = schema;

export default async (req: Request, context: Context) => {
  const id = String(context.params.id ?? "");
  const [row] = await db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
  if (!row) return fail(404, "No review with that number.");
  const noteRows = await db.select().from(notes).where(eq(notes.reviewId, id)).orderBy(notes.happenedOn, notes.id);
  const ownerKey = req.headers.get("x-owner-key");
  return json(toPayload(row, noteRows, Boolean(ownerKey) && sha256(ownerKey!) === row.ownerHash));
};

export const config: Config = { path: "/api/reviews/:id", method: "GET" };
