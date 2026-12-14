// Applies netlify/database/migrations to the local dev database (.netlify/db).
// Hosted databases are migrated by Netlify on deploy; this is only for `pnpm dev`.
import path from "node:path";
import { NetlifyDB } from "@netlify/database-dev";

const root = process.cwd();
const db = new NetlifyDB({ directory: path.join(root, ".netlify", "db") });
await db.start();
const applied = await db.applyMigrations(path.join(root, "netlify", "database", "migrations"));
console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Local database is up to date.");
await db.stop();
