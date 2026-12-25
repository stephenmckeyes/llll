// ---------------------------------------------------------------------------
// One-time setup for push notifications (migration 0102): creates the VAPID key
// pair + the secret the database uses to call /api/push, and stores them in
// push_private.config. Nothing is printed or written to disk.
//
//   node scripts/setup-push.mjs https://your-site.vercel.app
//
// Safe to run again: keys are kept and only the site URL is updated. (New keys
// would silently disconnect every device that has notifications on.)
// ---------------------------------------------------------------------------

import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import postgres from "postgres";
import { generateVAPIDKeys } from "web-push";

const site = process.argv[2]?.replace(/\/$/, "");
if (!site || !/^https:\/\/[a-z0-9.-]+$/.test(site)) {
  console.error("Usage: node scripts/setup-push.mjs https://your-site.vercel.app");
  process.exit(1);
}

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^([A-Z_]+)=(.*)$/.exec(line);
    if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
  }
}

const sql = postgres(process.env.DATABASE_URL, {
  prepare: false,
  max: 1,
  ...(process.env.DATABASE_PASSWORD ? { password: process.env.DATABASE_PASSWORD } : {}),
});
try {
  const keys = generateVAPIDKeys();
  await sql`
    INSERT INTO push_private.config (site_url, vapid_public, vapid_private, secret)
    VALUES (${site}, ${keys.publicKey}, ${keys.privateKey}, ${randomBytes(32).toString("hex")})
    ON CONFLICT (id) DO UPDATE SET site_url = EXCLUDED.site_url`;
  console.log(`Push is set up for ${site}`);
} finally {
  await sql.end();
}
