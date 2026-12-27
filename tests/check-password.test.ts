import { beforeEach, expect, test, vi } from "vitest";

const auth = vi.hoisted(() => ({ signInWithPassword: vi.fn(), signOut: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth }) }));

import { checkPassword } from "@/lib/supabase/check-password";

beforeEach(() => {
  auth.signInWithPassword.mockReset();
  auth.signOut.mockReset();
});

test("the right password passes and ends only the extra session", async () => {
  auth.signInWithPassword.mockResolvedValue({ error: null });
  expect(await checkPassword("a@example.com", "x")).toBeNull();
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});

test("a wrong password, too many tries and an outage are all refused", async () => {
  for (const [error, says] of [
    [{ code: "invalid_credentials", status: 400 }, /isn't your current/],
    [{ code: "over_request_rate_limit", status: 429 }, /Too many tries/],
    [{ status: 500 }, /Couldn't check/],
  ] as const) {
    auth.signInWithPassword.mockResolvedValue({ error });
    expect(await checkPassword("a@example.com", "x")).toMatch(says);
  }
  expect(auth.signOut).not.toHaveBeenCalled();
});

test("an empty box never reaches the server", async () => {
  expect(await checkPassword("a@example.com", "")).toMatch(/Enter your current/);
  expect(auth.signInWithPassword).not.toHaveBeenCalled();
});
