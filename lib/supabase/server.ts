// ---------------------------------------------------------------------------
// Supabase client for the *server* side of Next.js
// (Server Components, Server Actions, Route Handlers).
//
// IMPORTANT — Next.js 16:
//   - `cookies()` is async and MUST be awaited.
//   - Cookie .set() can throw if called during Server Component rendering;
//     middleware.ts is responsible for actually persisting refreshed
//     tokens to the response, so we swallow the error here.
//
// Always create a NEW client per request — never reuse across requests.
// ---------------------------------------------------------------------------

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";

// One client per page render, and one answer to "who is signed in?". A page
// calls a dozen or more data functions, and each one asks; without this every
// ask was its own trip to the auth server. Server actions and route handlers run
// outside a render, where cache() does nothing, so each call still gets its own.
export const createClient = cache(async () => {
  const cookieStore = await cookies();

  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component — safe to ignore.
            // Middleware will refresh the token and set the cookie.
          }
        },
      },
    }
  );

  const askServer = client.auth.getUser.bind(client.auth);
  let answer: ReturnType<typeof askServer> | undefined;
  client.auth.getUser = (jwt) => (jwt ? askServer(jwt) : (answer ??= askServer()));

  return client;
});
