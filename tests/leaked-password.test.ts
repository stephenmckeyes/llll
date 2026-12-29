// Leaked passwords are refused (lib/auth/leaked-password.ts), without sending the password.
import { afterEach, expect, it, vi } from "vitest";

import { isLeakedPassword } from "@/lib/auth/leaked-password";

// SHA-1 of "password" is 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8.
const answer = (body: string, ok = true) => {
  const f = vi.fn(async (...args: unknown[]) => (void args, { ok, text: async () => body }));
  vi.stubGlobal("fetch", f);
  return f;
};
afterEach(() => vi.unstubAllGlobals());

it("spots a leaked one and sends only 5 characters of its hash", async () => {
  const f = answer("0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:900");
  expect(await isLeakedPassword("password")).toBe(true);
  expect(f.mock.calls[0][0]).toBe("https://api.pwnedpasswords.com/range/5BAA6");
});
it("lets others through, and everyone when the list is down", async () => {
  answer("0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:0");
  expect(await isLeakedPassword("password")).toBe(false);
  answer("", false);
  expect(await isLeakedPassword("password")).toBe(false);
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
  expect(await isLeakedPassword("password")).toBe(false);
});
