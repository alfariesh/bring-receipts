import type { CreateReviewRequest, CreateReviewResponse, Note, ReviewPayload } from "../../shared/types.ts";

const ownerStorageKey = (id: string) => `receipts:owner:${id}`;
const MINE_KEY = "receipts:mine";

export type MinePrint = { id: string; username: string; at: string };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const ownerKeyOf = (id: string): string => {
  try {
    return localStorage.getItem(ownerStorageKey(id)) ?? "";
  } catch {
    return "";
  }
};

export const myPrints = (): MinePrint[] => read<MinePrint[]>(MINE_KEY, []);

function remember(id: string, ownerKey: string, username: string) {
  try {
    localStorage.setItem(ownerStorageKey(id), ownerKey);
    const mine = [{ id, username, at: new Date().toISOString() }, ...myPrints().filter((p) => p.id !== id)];
    localStorage.setItem(MINE_KEY, JSON.stringify(mine.slice(0, 12)));
  } catch {
    // Private mode: the review still works, it just cannot be edited later.
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error("Could not reach the server. Check your connection.");
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) {
    throw new ApiError(
      body?.error ?? (res.status === 429 ? "Too many print jobs at once. Give it a minute." : `Request failed (${res.status}).`),
      res.status,
    );
  }
  return body as T;
}

/** Creates a review and, unless a copy from today could be reused, starts the background job. */
export async function printReview(input: CreateReviewRequest): Promise<string> {
  const created = await request<CreateReviewResponse>("/api/reviews", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(input.fromId ? { "x-owner-key": ownerKeyOf(input.fromId) } : {}),
    },
    body: JSON.stringify(input),
  });
  remember(created.id, created.ownerKey, input.username);
  if (!created.ready) await startReview(created.id);
  return created.id;
}

/**
 * Starts the background function, which answers 202 at once and keeps working.
 * Safe to call again: only one invocation can claim a queued job.
 */
export async function startReview(id: string): Promise<void> {
  try {
    await fetch("/api/run-review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    });
  } catch {
    // The review page notices a job that never left the queue and starts it again.
  }
}

/** The finished review the site shows off, when one is configured. */
export const getExampleId = (): Promise<string | null> =>
  request<{ id: string | null }>("/api/example")
    .then((r) => r.id)
    .catch(() => null);

const DRAFT_KEY = "receipts:draft";
export type Draft = { username: string; rubric: string; extra: string };

/** The last order form that was sent, so a failed print does not mean pasting the rubric again. */
export const lastDraft = (): Draft | null => read<Draft | null>(DRAFT_KEY, null);

export function saveDraft(draft: Draft) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Private mode: nothing to remember.
  }
}

export const getReview = (id: string, signal?: AbortSignal): Promise<ReviewPayload> =>
  request<ReviewPayload>(`/api/reviews/${encodeURIComponent(id)}`, {
    headers: { "x-owner-key": ownerKeyOf(id) },
    signal,
  });

export const addNote = (id: string, note: { body: string; link: string; happenedOn: string }): Promise<Note> =>
  request<Note>(`/api/reviews/${encodeURIComponent(id)}/notes`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-owner-key": ownerKeyOf(id) },
    body: JSON.stringify(note),
  });

export const deleteNote = (id: string, noteId: number): Promise<{ ok: true }> =>
  request<{ ok: true }>(`/api/reviews/${encodeURIComponent(id)}/notes/${noteId}`, {
    method: "DELETE",
    headers: { "x-owner-key": ownerKeyOf(id) },
  });
