import { createHash, randomBytes } from "node:crypto";
import type { Note, ReviewPayload, ReviewStatus } from "../../shared/types.ts";
import type { schema } from "../../db/index.ts";

export const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function newId(length = 10): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

export const newOwnerKey = (): string => randomBytes(24).toString("hex");

export const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export const fail = (status: number, error: string): Response => json({ error }, status);

type ReviewRow = typeof schema.reviews.$inferSelect;
type NoteRow = typeof schema.notes.$inferSelect;

// A background run that has not written anything for this long is considered lost.
const STALE_MS = 4 * 60 * 1000;

export function toPayload(row: ReviewRow, noteRows: NoteRow[], canEdit: boolean): ReviewPayload {
  let status = row.status as ReviewStatus;
  let error = row.error;
  if ((status === "queued" || status === "running") && Date.now() - row.updatedAt.getTime() > STALE_MS) {
    status = "error";
    error = "This print job stalled. Start a new one.";
  }
  const notes: Note[] = noteRows.map((n) => ({
    id: n.id,
    body: n.body,
    link: n.link,
    happenedOn: n.happenedOn,
    createdAt: n.createdAt.toISOString(),
  }));
  return {
    id: row.id,
    status,
    stage: row.stage,
    log: row.log,
    username: row.username,
    year: row.year,
    // A rubric can be an internal company document: only the person who pasted it gets it back.
    rubric: canEdit ? row.rubric : "",
    profile: row.profile ?? null,
    stats: row.stats ?? null,
    // Snippets are only needed by the model; keep the client payload light.
    evidence: (row.evidence ?? []).map(({ snippet: _snippet, ...rest }) => rest),
    result: row.result ?? null,
    error,
    model: row.model,
    notes,
    canEdit,
    createdAt: row.createdAt.toISOString(),
  };
}
