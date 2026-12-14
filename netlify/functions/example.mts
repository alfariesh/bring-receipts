import type { Config } from "@netlify/functions";
import { eq } from "drizzle-orm";
import { db, schema } from "../../db/index.ts";
import { json } from "../lib/util.ts";

const { reviews } = schema;

/**
 * Points the landing page at one finished review to show off, so a visitor can see the
 * result before printing their own. Set RECEIPTS_EXAMPLE_ID to the id of a review; without
 * it (or if that review is gone) the landing page simply shows no example link.
 */
export default async () => {
  const id = (Netlify.env.get("RECEIPTS_EXAMPLE_ID") ?? "").trim();
  if (!id) return json({ id: null });
  const [row] = await db
    .select({ id: reviews.id, status: reviews.status })
    .from(reviews)
    .where(eq(reviews.id, id))
    .limit(1);
  return json({ id: row?.status === "done" ? row.id : null });
};

export const config: Config = { path: "/api/example", method: "GET" };
