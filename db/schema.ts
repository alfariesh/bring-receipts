import { index, integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import type { Evidence, Profile, ReviewResult, Stats } from "../shared/types.ts";

export const reviews = pgTable(
  "reviews",
  {
    id: text("id").primaryKey(),
    username: text("username").notNull(),
    year: integer("year").notNull(),
    rubric: text("rubric").notNull(),
    extra: text("extra").notNull().default(""),
    cacheKey: text("cache_key").notNull(),
    status: text("status").notNull().default("queued"),
    stage: text("stage").notNull().default("queued"),
    log: jsonb("log").$type<string[]>().notNull().default([]),
    profile: jsonb("profile").$type<Profile>(),
    stats: jsonb("stats").$type<Stats>(),
    evidence: jsonb("evidence").$type<Evidence[]>(),
    result: jsonb("result").$type<ReviewResult>(),
    error: text("error"),
    model: text("model"),
    ownerHash: text("owner_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("reviews_cache_idx").on(t.cacheKey, t.status),
    index("reviews_created_idx").on(t.createdAt),
  ],
);

export const notes = pgTable(
  "notes",
  {
    id: serial("id").primaryKey(),
    reviewId: text("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    link: text("link").notNull().default(""),
    happenedOn: text("happened_on").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notes_review_idx").on(t.reviewId)],
);
