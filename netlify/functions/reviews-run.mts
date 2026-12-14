import type { Config } from "@netlify/functions";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "../../db/index.ts";
import { AiError, DEFAULT_MODEL, writeReview } from "../lib/ai.ts";
import { fetchYear, GitHubError, parseExtraReceipts } from "../lib/github.ts";

const { reviews } = schema;

/**
 * Background function: the browser gets a 202 at once and polls the database for progress.
 * Every step writes a line to reviews.log, which the client prints like a receipt.
 */
export default async (req: Request) => {
  const body = (await req.json().catch(() => null)) as { id?: string } | null;
  const id = String(body?.id ?? "");
  if (!id) return;

  // Claim the job. Only one invocation can move it out of "queued".
  const [job] = await db
    .update(reviews)
    .set({ status: "running", stage: "github", updatedAt: new Date() })
    .where(and(eq(reviews.id, id), eq(reviews.status, "queued")))
    .returning();
  if (!job) return;

  const say = (line: string, stage?: string) =>
    db
      .update(reviews)
      .set({
        log: sql`${reviews.log} || ${JSON.stringify([line])}::jsonb`,
        updatedAt: new Date(),
        ...(stage ? { stage } : {}),
      })
      .where(eq(reviews.id, id));

  try {
    await say(`PULLING @${job.username.toUpperCase()} · ${job.year}`);
    const year = await fetchYear(job.username, job.year, Netlify.env.get("GITHUB_TOKEN") || undefined);
    const pasted = parseExtraReceipts(job.extra, job.year, year.evidence.length);
    const evidence = [...year.evidence, ...pasted];

    const count = (kind: string) => evidence.filter((e) => e.kind === kind).length;
    await db
      .update(reviews)
      .set({ profile: year.profile, stats: year.stats, evidence, stage: "rubric", updatedAt: new Date() })
      .where(eq(reviews.id, id));
    await say(`${year.stats.contributions} CONTRIBUTIONS ON RECORD`);
    await say(
      `${evidence.length} RECEIPTS: ${count("pr")} PRS · ${count("review")} REVIEWS · ${count("commit")} COMMITS${pasted.length ? ` · ${pasted.length} PASTED` : ""}`,
    );
    if (year.stats.privateContributions > 0) {
      await say(`${year.stats.privateContributions} PRIVATE CONTRIBUTIONS NOT READABLE`);
    }

    const model = Netlify.env.get("RECEIPTS_MODEL") || DEFAULT_MODEL;
    await say("READING YOUR RUBRIC", "writing");
    await say("MATCHING CLAIMS TO RECEIPTS VIA AI GATEWAY");
    const result = await writeReview({
      profile: year.profile,
      year: job.year,
      rubric: job.rubric,
      stats: year.stats,
      evidence,
      model,
    });

    const claims = result.criteria.reduce((n, c) => n + c.claims.length, 0);
    const gaps = result.criteria.filter((c) => c.status === "gap").length;
    if (claims === 0) throw new AiError("None of the receipts could be tied to this rubric. Try a rubric closer to engineering work.");

    await say(`${claims} CLAIMS KEPT · ${result.shredded} SHREDDED (NO RECEIPT)`);
    await say(`${gaps} RUBRIC ITEM${gaps === 1 ? "" : "S"} WITHOUT PROOF`);
    await db
      .update(reviews)
      .set({
        result,
        model,
        status: "done",
        stage: "done",
        log: sql`${reviews.log} || ${JSON.stringify(["SAVED TO NETLIFY DATABASE", "THANK YOU. KEEP YOUR RECEIPTS."])}::jsonb`,
        updatedAt: new Date(),
      })
      .where(eq(reviews.id, id));
  } catch (err) {
    const known = err instanceof GitHubError || err instanceof AiError;
    if (!known) console.error("review run failed", id, err);
    await db
      .update(reviews)
      .set({
        status: "error",
        stage: "error",
        error: known ? (err as Error).message : "Something broke while printing. Try again.",
        updatedAt: new Date(),
      })
      .where(eq(reviews.id, id));
  }
};

export const config: Config = { path: "/api/run-review", method: "POST", background: true };
